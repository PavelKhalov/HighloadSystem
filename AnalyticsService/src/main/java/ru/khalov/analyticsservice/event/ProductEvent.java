package ru.khalov.analyticsservice.event;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * Для аналитики важны только productId, sellerId и (если есть) priceOneProduct,
 * остальные поля при Update/Delete приходят null.
 */
public record ProductEvent(
        UUID id,
        Integer productId,
        String title,
        Long sellerId,
        Integer quantity,
        BigDecimal priceOneProduct
) {
}