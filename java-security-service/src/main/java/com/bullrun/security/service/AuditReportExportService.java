package com.bullrun.security.service;

import com.bullrun.security.dto.HoldingAnalyticsDto;
import com.bullrun.security.dto.PortfolioSummaryDto;
import com.bullrun.security.dto.SecurityEventResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

/**
 * Generates tamper-evident RFC-4180 CSV compliance and portfolio attribution reports
 * paired with a cryptographic SHA-256 digest and formula-injection sanitization.
 */
@Service
public class AuditReportExportService {

    private static final Logger log = LoggerFactory.getLogger(AuditReportExportService.class);

    public record CsvExportReport(String csvContent, String sha256Checksum, int rowCount) {}

    /**
     * Exports security audit events to CSV with a deterministic SHA-256 verification digest.
     *
     * @param events Ordered list of security audit events
     * @return Export payload containing CSV text, hex SHA-256 hash, and exported row count
     */
    public CsvExportReport exportSecurityEventsCsv(List<SecurityEventResponse> events) {
        StringBuilder sb = new StringBuilder();
        sb.append("id,timestamp,user_id,event_type,severity,status,http_method,endpoint,ip_address,reason\n");

        int count = 0;
        if (events != null) {
            for (SecurityEventResponse e : events) {
                if (e == null) {
                    continue;
                }
                sb.append(csvCell(e.getId())).append(',')
                  .append(csvCell(e.getTimestamp() != null ? e.getTimestamp().toString() : "")).append(',')
                  .append(csvCell(e.getUserId())).append(',')
                  .append(csvCell(e.getEventType() != null ? e.getEventType().name() : "")).append(',')
                  .append(csvCell(e.getSeverity() != null ? e.getSeverity().name() : "")).append(',')
                  .append(csvCell(e.getStatus())).append(',')
                  .append(csvCell(e.getHttpMethod())).append(',')
                  .append(csvCell(e.getEndpoint())).append(',')
                  .append(csvCell(e.getIpAddress())).append(',')
                  .append(csvCell(e.getReason())).append('\n');
                count++;
            }
        }

        String csv = sb.toString();
        String digest = computeSha256Hex(csv);
        log.info("Exported {} security audit events to CSV (SHA-256={})", count, digest);
        return new CsvExportReport(csv, digest, count);
    }

    /**
     * Exports portfolio holdings attribution analytics to CSV with a SHA-256 digest.
     *
     * @param summary Computed portfolio summary containing positions
     * @return Export payload containing CSV text, hex SHA-256 hash, and holding count
     */
    public CsvExportReport exportPortfolioCsv(PortfolioSummaryDto summary) {
        StringBuilder sb = new StringBuilder();
        sb.append("user_id,symbol,name,sector,quantity,avg_buy_price,current_price,invested_value,current_value,unrealized_pnl,pnl_percent,portfolio_weight\n");

        int count = 0;
        if (summary != null && summary.getHoldings() != null) {
            for (HoldingAnalyticsDto h : summary.getHoldings()) {
                if (h == null) {
                    continue;
                }
                sb.append(csvCell(summary.getUserId())).append(',')
                  .append(csvCell(h.getSymbol())).append(',')
                  .append(csvCell(h.getName())).append(',')
                  .append(csvCell(h.getSector())).append(',')
                  .append(decimalCell(h.getQuantity())).append(',')
                  .append(decimalCell(h.getAverageBuyPrice())).append(',')
                  .append(decimalCell(h.getCurrentPrice())).append(',')
                  .append(decimalCell(h.getInvestedValue())).append(',')
                  .append(decimalCell(h.getCurrentValue())).append(',')
                  .append(decimalCell(h.getUnrealizedPnl())).append(',')
                  .append(decimalCell(h.getPnlPercentage())).append(',')
                  .append(decimalCell(h.getPortfolioWeight())).append('\n');
                count++;
            }
        }

        String csv = sb.toString();
        String digest = computeSha256Hex(csv);
        log.info("Exported {} portfolio holdings to CSV (SHA-256={})", count, digest);
        return new CsvExportReport(csv, digest, count);
    }

    /**
     * Computes lowercase hexadecimal SHA-256 checksum for any UTF-8 content.
     */
    public String computeSha256Hex(String content) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest((content != null ? content : "").getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable in JVM runtime", e);
        }
    }

    /**
     * Escapes quotes/newlines per RFC-4180 and neutralizes spreadsheet formula injection prefixes.
     */
    String csvCell(String rawValue) {
        if (rawValue == null) {
            return "";
        }
        String sanitized = rawValue;
        if (!sanitized.isEmpty()) {
            char first = sanitized.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
                sanitized = "'" + sanitized;
            }
        }
        boolean needsQuotes = sanitized.contains(",")
            || sanitized.contains("\"")
            || sanitized.contains("\n")
            || sanitized.contains("\r");
        if (!needsQuotes) {
            return sanitized;
        }
        return "\"" + sanitized.replace("\"", "\"\"") + "\"";
    }

    private String decimalCell(BigDecimal value) {
        return value != null ? value.toPlainString() : "0";
    }
}
