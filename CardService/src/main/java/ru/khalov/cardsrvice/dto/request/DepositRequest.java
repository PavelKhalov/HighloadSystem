package ru.khalov.cardsrvice.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record DepositRequest(
        @NotNull(message = "Amount is required" )
        @Digits(integer = 9, fraction = 2, message = "The minimum deposit amount is 0.01.")
        @DecimalMin(value = "0.01", message = "The minimum deposit amount is 0.01.")
        BigDecimal amount
){
}
