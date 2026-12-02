package ru.khalov.analyticsservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.khalov.analyticsservice.dto.BasketItems;
import ru.khalov.analyticsservice.dto.ReportAgg;
import ru.khalov.analyticsservice.dto.response.MonthlyReportResponse;
import ru.khalov.analyticsservice.entity.ProductSeller;
import ru.khalov.analyticsservice.entity.Statistic;
import ru.khalov.analyticsservice.event.OrderCreateEvent;
import ru.khalov.analyticsservice.repository.ProductSellerRepository;
import ru.khalov.analyticsservice.repository.StatisticRepository;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AnalyticsService {

    private static final String TOPIC = "order-topic";

    private final StatisticRepository statisticRepository;
    private final ProductSellerRepository productSellerRepository;

    /**
     * Слушаем топик заказов. Товары в корзине раскладываем по продавцам (через локальную
     * таблицу product_seller) и пишем по одной строке статистики на каждого продавца.
     * Идемпотентно по eventId: все строки события пишутся в одной транзакции.
     */
    @KafkaListener(topics = TOPIC, containerFactory = "containerFactory")
    @Transactional
    public void onOrderCreated(OrderCreateEvent event){
        if (event == null || event.getEventId() == null) {
            log.warn("Skip malformed order event: {}", event);
            return;
        }
        if (statisticRepository.existsByEventId(event.getEventId())) {
            log.debug("Event {} already processed, skip", event.getEventId());
            return;
        }
        if (event.getBasket() == null || event.getBasket().isEmpty()) {
            log.warn("Order {} has empty basket, skip", event.getOrderId());
            return;
        }

        Set<Long> productIds = event.getBasket().stream()
                .map(BasketItems::productId)
                .collect(Collectors.toSet());
        Map<Long, ProductSeller> products = productSellerRepository.findAllById(productIds).stream()
                .collect(Collectors.toMap(ProductSeller::getProductId, Function.identity()));

        Map<Long, SellerTotals> bySeller = new HashMap<>();

        for (BasketItems item : event.getBasket()) {
            ProductSeller product = products.get(item.productId());
            if (product == null) {
                // товар ещё не пришёл из каталога или не существует
                log.warn("Order {}: unknown product {}, not counted in seller stats",
                        event.getOrderId(), item.productId());
                continue;
            }
            BigDecimal unitPrice = product.getPriceOneProduct() == null
                    ? BigDecimal.ZERO : product.getPriceOneProduct();
            bySeller.computeIfAbsent(product.getSellerId(), id -> new SellerTotals())
                    .add(item.quantity(), unitPrice.multiply(BigDecimal.valueOf(item.quantity())));
        }

        if (bySeller.isEmpty()) {
            log.warn("Order {}: no known products, nothing recorded", event.getOrderId());
            return;
        }

        List<Statistic> rows = bySeller.entrySet().stream()
                .map(e -> new Statistic(
                        event.getEventId(),
                        event.getOrderId(),
                        event.getUserId(),
                        e.getKey(),
                        e.getValue().items,
                        e.getValue().revenue,
                        event.getStatus(),
                        event.getCreatedAt()))
                .toList();
        statisticRepository.saveAll(rows);
        log.info("Recorded statistic for order {} ({} seller(s))", event.getOrderId(), rows.size());
    }

    /** Отчёт продавца за последние 30 дней. */
    public MonthlyReportResponse getLastMonthReport(Long sellerId){
        Instant to = Instant.now();
        Instant from = to.minus(30, ChronoUnit.DAYS);
        return buildReport(sellerId, from, to);
    }

    private MonthlyReportResponse buildReport(Long sellerId, Instant from, Instant to){
        ReportAgg a = statisticRepository.aggregateBySeller(sellerId, from, to);
        return new MonthlyReportResponse(sellerId, from, to,
                a.orderCount() == null ? 0 : a.orderCount(),
                a.itemCount() == null ? 0 : a.itemCount(),
                a.totalRevenue() == null ? BigDecimal.ZERO : a.totalRevenue());
    }

    private static final class SellerTotals {
        private int items;
        private BigDecimal revenue = BigDecimal.ZERO;

        void add(int quantity, BigDecimal amount) {
            items += quantity;
            revenue = revenue.add(amount);
        }
    }
}