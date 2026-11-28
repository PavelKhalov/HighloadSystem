package ru.khalov.analyticsservice.dto;

import java.math.BigDecimal;

public record ReportAgg(
        Long orderCount,
        Long itemCount,
        BigDecimal totalRevenue
) {}
