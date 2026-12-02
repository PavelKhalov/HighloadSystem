package ru.khalov.analyticsservice.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Одна строка = часть одного заказа, относящаяся к одному продавцу.
 * Если в заказе товары двух продавцов, будет две строки с одним event_id.
 */
@Entity
@Table(
        name = "statistic",
        indexes = @Index(name = "idx_statistic_seller_created", columnList = "seller_id, created_at"),
        uniqueConstraints = @UniqueConstraint(name = "uk_statistic_event_seller", columnNames = {"event_id", "seller_id"})
)
@Getter
@Setter
public class Statistic {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "event_id", nullable = false)
    private UUID eventId;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Column(name = "buyer_id", nullable = false)
    private Long buyerId;

    @Column(name = "seller_id", nullable = false)
    private Long sellerId;

    /** сколько штук товаров ЭТОГО продавца в заказе */
    @Column(name = "item_count", nullable = false)
    private Integer itemCount;

    /** выручка ЭТОГО продавца по заказу */
    @Column(name = "total_price", nullable = false)
    private BigDecimal totalPrice;

    @Column(name = "status")
    private String status;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public Statistic(){}

    public Statistic(UUID eventId, Long orderId, Long buyerId, Long sellerId,
                     Integer itemCount, BigDecimal totalPrice,
                     String status, Instant createdAt){
        this.eventId = eventId;
        this.orderId = orderId;
        this.buyerId = buyerId;
        this.sellerId = sellerId;
        this.itemCount = itemCount;
        this.totalPrice = totalPrice;
        this.status = status;
        this.createdAt = createdAt;
    }
}