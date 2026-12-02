package ru.khalov.analyticsservice.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import ru.khalov.analyticsservice.dto.ReportAgg;
import ru.khalov.analyticsservice.entity.Statistic;

import java.time.Instant;
import java.util.UUID;

@Repository
public interface StatisticRepository extends JpaRepository<Statistic, Long> {

    boolean existsByEventId(UUID eventId);

    @Query("""
    select new ru.khalov.analyticsservice.dto.ReportAgg(
        count(s), sum(s.itemCount), sum(s.totalPrice))
    from Statistic s
    where s.sellerId = :sellerId
      and s.createdAt >= :from and s.createdAt < :to
    """)
    ReportAgg aggregateBySeller(@Param("sellerId") Long sellerId,
                                @Param("from") Instant from,
                                @Param("to") Instant to);
}