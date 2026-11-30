package com.bullrun.gui.client;

import com.bullrun.gui.model.SecurityEventItem;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Asynchronous HTTP client connecting the JavaFX desktop GUI client
 * to the BullRun Java Security &amp; Analytics microservice.
 */
public class ApiClient {

    public record CsvExportResult(String csvContent, String sha256Checksum, String rowCount) {}

    private volatile String baseUrl;
    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;

    public ApiClient(String baseUrl) {
        this.baseUrl = normalizeUrl(baseUrl);
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .build();
        this.objectMapper = new ObjectMapper();
        this.objectMapper.registerModule(new JavaTimeModule());
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    public void setBaseUrl(String baseUrl) {
        this.baseUrl = normalizeUrl(baseUrl);
    }

    private String normalizeUrl(String url) {
        if (url == null || url.isBlank()) {
            return "http://localhost:8081";
        }
        String clean = url.trim();
        while (clean.endsWith("/")) {
            clean = clean.substring(0, clean.length() - 1);
        }
        return clean.isEmpty() ? "http://localhost:8081" : clean;
    }

    public CompletableFuture<Boolean> pingHealthAsync() {
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(baseUrl + "/api/java/health"))
            .timeout(Duration.ofSeconds(3))
            .GET()
            .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
            .thenApply(resp -> resp.statusCode() == 200)
            .exceptionally(ex -> false);
    }

    public CompletableFuture<JsonNode> fetchPerformanceAnalyticsAsync() {
        return fetchJsonAsync("/api/java/demo/analytics/execute/PERFORMANCE");
    }

    public CompletableFuture<JsonNode> fetchRiskMetricsAsync() {
        return fetchJsonAsync("/api/java/demo/analytics/execute/RISK");
    }

    public CompletableFuture<JsonNode> fetchDiversificationAsync() {
        return fetchJsonAsync("/api/java/demo/analytics/execute/DIVERSIFICATION");
    }

    private CompletableFuture<JsonNode> fetchJsonAsync(String path) {
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(baseUrl + path))
            .timeout(Duration.ofSeconds(5))
            .GET()
            .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
            .thenApply(resp -> {
                if (resp.statusCode() != 200) {
                    throw new RuntimeException("API error " + resp.statusCode() + ": " + resp.body());
                }
                try {
                    return objectMapper.readTree(resp.body());
                } catch (IOException e) {
                    throw new RuntimeException("JSON parsing failure", e);
                }
            });
    }

    public CompletableFuture<List<SecurityEventItem>> fetchAuditEventsAsync(int limit) {
        int safeLimit = Math.max(1, Math.min(100, limit));
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(baseUrl + "/api/java/demo/jdbc/events?limit=" + safeLimit))
            .timeout(Duration.ofSeconds(5))
            .GET()
            .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
            .thenApply(resp -> {
                if (resp.statusCode() != 200) {
                    throw new RuntimeException("JDBC query error " + resp.statusCode() + ": " + resp.body());
                }
                try {
                    JsonNode root = objectMapper.readTree(resp.body());
                    JsonNode data = root.path("data");
                    List<SecurityEventItem> items = new ArrayList<>();
                    if (data.isArray()) {
                        for (JsonNode n : data) {
                            items.add(new SecurityEventItem(
                                n.path("id").asText(""),
                                n.path("timestamp").asText(""),
                                n.path("eventType").asText(""),
                                n.path("endpoint").asText(""),
                                n.path("httpMethod").asText(""),
                                n.path("status").asText(""),
                                n.path("severity").asText(""),
                                n.path("ipAddress").asText(""),
                                n.path("reason").asText("")
                            ));
                        }
                    }
                    return items;
                } catch (IOException e) {
                    throw new RuntimeException("Failed to parse JDBC audit events", e);
                }
            });
    }

    /**
     * Downloads security audit CSV report along with SHA-256 verification digest header.
     */
    public CompletableFuture<CsvExportResult> exportAuditEventsCsvAsync(int limit) {
        int safeLimit = Math.max(1, Math.min(100, limit));
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(baseUrl + "/api/java/demo/jdbc/events/export?limit=" + safeLimit))
            .timeout(Duration.ofSeconds(5))
            .GET()
            .build();

        return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
            .thenApply(resp -> {
                if (resp.statusCode() != 200) {
                    throw new RuntimeException("CSV export failed with HTTP " + resp.statusCode());
                }
                String sha256 = resp.headers().firstValue("X-Audit-Integrity-SHA256").orElse("N/A");
                String rowCount = resp.headers().firstValue("X-Export-Row-Count").orElse("0");
                return new CsvExportResult(resp.body(), sha256, rowCount);
            });
    }

    public CompletableFuture<Boolean> triggerTestAuditEventAsync(String reason) {
        Map<String, Object> payload = Map.of(
            "userId", "desktop-gui-operator",
            "eventType", "SUSPICIOUS_REQUEST",
            "endpoint", "/desktop-terminal/audit",
            "httpMethod", "POST",
            "status", "RECORDED_FROM_GUI",
            "severity", "MEDIUM",
            "reason", reason != null ? reason : "Triggered from JavaFX desktop client GUI",
            "ipAddress", "127.0.0.1",
            "userAgent", "BullRun-JavaFX-Client/1.0"
        );

        try {
            String jsonBody = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/java/demo/jdbc/events"))
                .timeout(Duration.ofSeconds(5))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                .build();

            return httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenApply(resp -> resp.statusCode() == 201 || resp.statusCode() == 200);
        } catch (Exception e) {
            CompletableFuture<Boolean> failed = new CompletableFuture<>();
            failed.completeExceptionally(e);
            return failed;
        }
    }
}
