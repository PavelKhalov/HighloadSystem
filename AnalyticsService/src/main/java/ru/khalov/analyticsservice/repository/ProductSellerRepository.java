package ru.khalov.analyticsservice.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import ru.khalov.analyticsservice.entity.ProductSeller;

@Repository
public interface ProductSellerRepository extends JpaRepository<ProductSeller, Long> {
}
