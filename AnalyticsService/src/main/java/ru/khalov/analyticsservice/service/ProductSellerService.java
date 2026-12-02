package ru.khalov.analyticsservice.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.khalov.analyticsservice.entity.ProductSeller;
import ru.khalov.analyticsservice.event.ProductEvent;
import ru.khalov.analyticsservice.repository.ProductSellerRepository;

/**
 * Поддерживает локальную таблицу «товар -> продавец» по событиям каталога.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProductSellerService {

    private final ProductSellerRepository productSellerRepository;

    @KafkaListener(topics = "catalog-topic", containerFactory = "catalogContainerFactory")
    @Transactional
    public void onProductEvent(ProductEvent event) {
        if (event == null || event.productId() == null || event.sellerId() == null) {
            log.warn("Skip malformed product event: {}", event);
            return;
        }
        Long productId = event.productId().longValue();

        ProductSeller product = productSellerRepository.findById(productId)
                .orElseGet(() -> new ProductSeller(productId, event.sellerId(), null));
        product.setSellerId(event.sellerId());
        if (event.priceOneProduct() != null) {          // у Delete цены нет, старую оставляем
            product.setPriceOneProduct(event.priceOneProduct());
        }
        productSellerRepository.save(product);
    }
}