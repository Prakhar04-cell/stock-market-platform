package com.bullrun.security.service;

import com.bullrun.security.dto.HoldingAnalyticsDto;
import com.bullrun.security.dto.PortfolioSummaryDto;
import com.bullrun.security.dto.SecurityEventResponse;
import com.bullrun.security.model.EventSeverity;
import com.bullrun.security.model.SecurityEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("Innovation Feature: Tamper-Evident SHA-256 CSV Export Tests")
class AuditReportExportServiceTest {

    private AuditReportExportService exportService;

    @BeforeEach
    void setUp() {
        exportService = new AuditReportExportService();
    }

    @Test
    @DisplayName("Security CSV export escapes quotes, neutralizes formula injection, and produces deterministic SHA-256")
    void testSecurityEventsCsvExportAndChecksum() {
        SecurityEventResponse event = new SecurityEventResponse();
        event.setId("evt-001");
        event.setTimestamp(Instant.parse("2026-11-28T10:15:30Z"));
        event.setUserId("usr-42");
        event.setEventType(SecurityEventType.SUSPICIOUS_REQUEST);
        event.setSeverity(EventSeverity.HIGH);
        event.setStatus("BLOCKED");
        event.setHttpMethod("POST");
        event.setEndpoint("/api/v1/orders");
        event.setIpAddress("10.0.0.5");
        event.setReason("=CMD(\"calc\"), \"malicious\" payload");

        AuditReportExportService.CsvExportReport report1 = exportService.exportSecurityEventsCsv(List.of(event));
        AuditReportExportService.CsvExportReport report2 = exportService.exportSecurityEventsCsv(List.of(event));

        assertEquals(1, report1.rowCount());
        assertEquals(64, report1.sha256Checksum().length());
        assertEquals(report1.sha256Checksum(), report2.sha256Checksum());
        assertEquals(exportService.computeSha256Hex(report1.csvContent()), report1.sha256Checksum());

        // Formula injection leading '=' must be neutralized with leading single quote
        assertTrue(report1.csvContent().contains("'=CMD"));
        assertTrue(report1.csvContent().contains("\"\"malicious\"\""));
    }

    @Test
    @DisplayName("Empty security event list still outputs CSV header and valid SHA-256 digest")
    void testEmptySecurityEventsCsvExport() {
        AuditReportExportService.CsvExportReport report = exportService.exportSecurityEventsCsv(Collections.emptyList());

        assertEquals(0, report.rowCount());
        assertTrue(report.csvContent().startsWith("id,timestamp,user_id,event_type"));
        assertEquals(64, report.sha256Checksum().length());
    }

    @Test
    @DisplayName("Portfolio CSV export formats BigDecimal fields and computes verification digest")
    void testPortfolioCsvExport() {
        HoldingAnalyticsDto h = new HoldingAnalyticsDto();
        h.setSymbol("RELIANCE");
        h.setName("Reliance Industries Ltd.");
        h.setSector("Energy");
        h.setQuantity(new BigDecimal("10"));
        h.setAverageBuyPrice(new BigDecimal("2500.00"));
        h.setCurrentPrice(new BigDecimal("2750.00"));
        h.setInvestedValue(new BigDecimal("25000.00"));
        h.setCurrentValue(new BigDecimal("27500.00"));
        h.setUnrealizedPnl(new BigDecimal("2500.00"));
        h.setPnlPercentage(new BigDecimal("10.00"));
        h.setPortfolioWeight(new BigDecimal("100.00"));

        PortfolioSummaryDto summary = new PortfolioSummaryDto();
        summary.setUserId("usr-99");
        summary.setHoldings(List.of(h));

        AuditReportExportService.CsvExportReport report = exportService.exportPortfolioCsv(summary);

        assertEquals(1, report.rowCount());
        assertEquals(64, report.sha256Checksum().length());
        assertTrue(report.csvContent().contains("usr-99,RELIANCE,Reliance Industries Ltd.,Energy,10,2500.00,2750.00"));
    }
}
