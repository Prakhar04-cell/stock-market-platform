package com.bullrun.gui.client;

import com.bullrun.gui.model.HoldingItem;
import com.bullrun.gui.model.SecurityEventItem;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CompletionException;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("PART I: JavaFX GUI Client Models & Asynchronous HTTP Client Tests")
class ApiClientTest {

    private HttpServer mockServer;

    @AfterEach
    void tearDown() {
        if (mockServer != null) {
            mockServer.stop(0);
            mockServer = null;
        }
    }

    @Test
    @DisplayName("ApiClient normalizes URLs and handles trailing slashes and blank input")
    void testUrlNormalization() {
        ApiClient client1 = new ApiClient("http://localhost:8081///");
        assertEquals("http://localhost:8081", client1.getBaseUrl());

        ApiClient client2 = new ApiClient("   http://127.0.0.1:8081/   ");
        assertEquals("http://127.0.0.1:8081", client2.getBaseUrl());

        ApiClient client3 = new ApiClient(null);
        assertEquals("http://localhost:8081", client3.getBaseUrl());

        ApiClient client4 = new ApiClient("   ");
        assertEquals("http://localhost:8081", client4.getBaseUrl());
    }

    @Test
    @DisplayName("HoldingItem model correctly holds monetary metrics")
    void testHoldingItemModel() {
        HoldingItem item = new HoldingItem(
            "TCS", "Tata Consultancy Services", "IT",
            new BigDecimal("10"), new BigDecimal("3500.00"), new BigDecimal("3800.00"),
            new BigDecimal("35000.00"), new BigDecimal("38000.00"),
            new BigDecimal("3000.00"), new BigDecimal("8.57"), new BigDecimal("50.00")
        );

        assertEquals("TCS", item.getSymbol());
        assertEquals("IT", item.getSector());
        assertEquals(new BigDecimal("10"), item.getQuantity());
        assertEquals(new BigDecimal("38000.00"), item.getCurrentValue());
        assertEquals(new BigDecimal("3000.00"), item.getUnrealizedPnl());
    }

    @Test
    @DisplayName("SecurityEventItem model correctly holds audit trail attributes")
    void testSecurityEventItemModel() {
        SecurityEventItem item = new SecurityEventItem(
            "evt-123", "2026-10-09T12:00:00Z", "ADMIN_ACCESS",
            "/api/java/security/events", "GET", "AUTHORIZED", "HIGH",
            "10.0.0.1", "Admin access verified"
        );

        assertEquals("evt-123", item.getId());
        assertEquals("ADMIN_ACCESS", item.getEventType());
        assertEquals("HIGH", item.getSeverity());
        assertEquals("10.0.0.1", item.getIpAddress());
    }

    @Test
    @DisplayName("ApiClient fetches JDBC events, exports SHA-256 CSV, and handles HTTP errors asynchronously")
    void testAsyncHttpWorkflowAndErrorHandling() throws IOException {
        mockServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);

        mockServer.createContext("/api/java/health", exchange -> {
            byte[] body = "{\"status\":\"UP\"}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(body);
            }
        });

        mockServer.createContext("/api/java/demo/jdbc/events/export", exchange -> {
            byte[] csv = "id,event_type\nevt-1,LOGIN_SUCCESS\n".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("X-Audit-Integrity-SHA256", "deadbeef123456");
            exchange.getResponseHeaders().add("X-Export-Row-Count", "1");
            exchange.sendResponseHeaders(200, csv.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(csv);
            }
        });

        mockServer.createContext("/api/java/demo/jdbc/events", exchange -> {
            if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                byte[] resp = "{\"success\":true}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(201, resp.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(resp);
                }
            } else {
                byte[] json = (
                    "{\"success\":true,\"data\":[{\"id\":\"evt-1\",\"timestamp\":\"2026-11-28T10:00:00Z\"," +
                    "\"eventType\":\"LOGIN_SUCCESS\",\"endpoint\":\"/login\",\"httpMethod\":\"POST\"," +
                    "\"status\":\"OK\",\"severity\":\"LOW\",\"ipAddress\":\"127.0.0.1\",\"reason\":\"Verified\"}]}"
                ).getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, json.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(json);
                }
            }
        });

        mockServer.createContext("/api/java/demo/analytics/execute/RISK", exchange -> {
            byte[] err = "{\"error\":\"FAIL\"}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(500, err.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(err);
            }
        });

        mockServer.start();
        String url = "http://127.0.0.1:" + mockServer.getAddress().getPort();
        ApiClient client = new ApiClient(url);

        assertTrue(client.pingHealthAsync().join());

        List<SecurityEventItem> events = client.fetchAuditEventsAsync(10).join();
        assertEquals(1, events.size());
        assertEquals("evt-1", events.get(0).getId());

        assertTrue(client.triggerTestAuditEventAsync("Unit test audit").join());

        ApiClient.CsvExportResult csvResult = client.exportAuditEventsCsvAsync(50).join();
        assertEquals("deadbeef123456", csvResult.sha256Checksum());
        assertEquals("1", csvResult.rowCount());
        assertTrue(csvResult.csvContent().contains("evt-1,LOGIN_SUCCESS"));

        assertThrows(CompletionException.class, () -> client.fetchRiskMetricsAsync().join());
    }
}
