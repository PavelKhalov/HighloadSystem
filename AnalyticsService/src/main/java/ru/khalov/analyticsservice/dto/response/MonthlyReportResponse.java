package ru.khalov.analyticsservice.dto.response;

import java.math.BigDecimal;
import java.time.Instant;


public record MonthlyReportResponse(
        Long sellerId,
        Instant from,
        Instant to,
        long orderCount,
        long itemCount,
        BigDecimal totalRevenue
) {
}