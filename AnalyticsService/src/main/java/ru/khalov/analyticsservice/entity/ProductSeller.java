package ru.khalov.analyticsservice.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;

/**
 * Локальная копия «товар -> продавец» (+ цена), которую аналитика строит из событий каталога.
 * В заказе есть только productId, поэтому без неё нельзя понять, чей это товар.
 */
@Entity
@Table(name = "product_seller")
@Getter
@Setter
public class ProductSeller {

    @Id
    @Column(name = "product_id")
    private Long productId;

    @Column(name = "seller_id", nullable = false)
    private Long sellerId;

    @Column(name = "price_one_product")
    private BigDecimal priceOneProduct;

    public ProductSeller() {}

    public ProductSeller(Long productId, Long sellerId, BigDecimal priceOneProduct) {
        this.productId = productId;
        this.sellerId = sellerId;
        this.priceOneProduct = priceOneProduct;
    }
}