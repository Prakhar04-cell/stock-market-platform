package com.bullrun.security.controller;

import com.bullrun.security.dto.HoldingAnalyticsDto;
import com.bullrun.security.dto.PortfolioSummaryDto;
import com.bullrun.security.dto.SecurityEventResponse;
import com.bullrun.security.exception.DatabaseOperationException;
import com.bullrun.security.model.EventSeverity;
import com.bullrun.security.model.SecurityEventType;
import com.bullrun.security.security.UserPrincipal;
import com.bullrun.security.service.PortfolioAnalyticsService;
import com.bullrun.security.service.SecurityAuditService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.data.domain.PageImpl;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DisplayName("Controller Validation, Exception Sanitization & CSV Export Integration Tests")
class ControllerIntegrationAndValidationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private SecurityAuditService securityAuditService;

    @MockBean
    private PortfolioAnalyticsService portfolioAnalyticsService;

    @SuppressWarnings("null")
    @NonNull
    private static <T> T nn(T value) {
        return value;
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @WithMockUser(roles = {"TRADER"})
    @DisplayName("Validation: Missing required fields in SecurityEventRequest returns 400 VALIDATION_ERROR")
    void testInvalidSecurityEventPayloadReturns400() throws Exception {
        mockMvc.perform(post("/api/java/security/events")
                .contentType("application/json")
                .content("{\"endpoint\":\"\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"))
            .andExpect(header().exists("X-Request-Id"));
    }

    @Test
    @WithMockUser(roles = {"TRADER"})
    @DisplayName("Malformed JSON payload returns 400 MALFORMED_REQUEST instead of 500")
    void testMalformedJsonReturns400() throws Exception {
        mockMvc.perform(post("/api/java/security/events")
                .contentType("application/json")
                .content("{bad json"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("MALFORMED_REQUEST"));
    }

    @Test
    @DisplayName("Analytics Demo returns 400 INVALID_ANALYTICS_REQUEST for unknown strategy")
    void testUnknownAnalyticsStrategyReturns400() throws Exception {
        mockMvc.perform(get("/api/java/demo/analytics/execute/UNKNOWN_STRAT"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error").value("INVALID_ANALYTICS_REQUEST"));
    }

    @Test
    @DisplayName("JDBC Demo GET nonexistent ID returns 404 NOT_FOUND")
    void testNonexistentJdbcIdReturns404() throws Exception {
        mockMvc.perform(get("/api/java/demo/jdbc/events/does-not-exist-999"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error").value("NOT_FOUND"));
    }

    @Test
    @DisplayName("JDBC DELETE enforces ADMIN RBAC (401 unauthenticated, 403 for TRADER)")
    void testJdbcDeleteRequiresAdmin() throws Exception {
        mockMvc.perform(delete("/api/java/demo/jdbc/events/some-id"))
            .andExpect(status().isUnauthorized());

        UserPrincipal trader = new UserPrincipal("trader-1", "trader@bullrun.in", "TRADER");

        mockMvc.perform(delete("/api/java/demo/jdbc/events/some-id")
                .with(nn(authentication(
                    new UsernamePasswordAuthenticationToken(trader, null, trader.getAuthorities())
                ))))
            .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = {"ADMIN"})
    @DisplayName("Admin Security CSV export returns RFC-4180 CSV and X-Audit-Integrity-SHA256 header")
    void testAdminSecurityCsvExport() throws Exception {
        SecurityEventResponse item = new SecurityEventResponse();
        item.setId("evt-100");
        item.setTimestamp(Instant.parse("2026-11-28T00:00:00Z"));
        item.setEventType(SecurityEventType.ADMIN_ACCESS);
        item.setSeverity(EventSeverity.LOW);
        item.setStatus("AUTHORIZED");
        item.setHttpMethod("GET");
        item.setEndpoint("/api/java/security/summary");

        when(securityAuditService.getEvents(0, 100, null))
            .thenReturn(new PageImpl<>(nn(List.of(item))));

        MvcResult result = mockMvc.perform(get("/api/java/security/events/export"))
            .andExpect(status().isOk())
            .andExpect(header().exists("X-Audit-Integrity-SHA256"))
            .andExpect(header().string("X-Export-Row-Count", "1"))
            .andExpect(content().contentType("text/csv;charset=UTF-8"))
            .andReturn();
        assertTrue(result.getResponse().getContentAsString().contains("evt-100,2026-11-28T00:00:00Z"));
    }

    @Test
    @DisplayName("Authenticated Portfolio CSV export succeeds for owner and sends SHA-256 header")
    void testPortfolioCsvExportForOwner() throws Exception {
        UserPrincipal owner = new UserPrincipal("usr-csv-1", "owner@bullrun.in", "TRADER");

        HoldingAnalyticsDto h = new HoldingAnalyticsDto();
        h.setSymbol("TCS");
        h.setName("TCS Ltd");
        h.setSector("IT");
        h.setQuantity(new BigDecimal("5"));
        h.setAverageBuyPrice(new BigDecimal("3500"));
        h.setCurrentPrice(new BigDecimal("3800"));
        h.setInvestedValue(new BigDecimal("17500"));
        h.setCurrentValue(new BigDecimal("19000"));
        h.setUnrealizedPnl(new BigDecimal("1500"));
        h.setPnlPercentage(new BigDecimal("8.57"));
        h.setPortfolioWeight(new BigDecimal("100.00"));

        PortfolioSummaryDto summary = new PortfolioSummaryDto();
        summary.setUserId("usr-csv-1");
        summary.setHoldings(List.of(h));

        when(portfolioAnalyticsService.getPortfolioAnalytics("usr-csv-1")).thenReturn(summary);

        MvcResult result = mockMvc.perform(get("/api/java/portfolio/me/export")
                .with(nn(authentication(
                    new UsernamePasswordAuthenticationToken(owner, null, owner.getAuthorities())
                ))))
            .andExpect(status().isOk())
            .andExpect(header().exists("X-Portfolio-Integrity-SHA256"))
            .andExpect(header().string("X-Export-Row-Count", "1"))
            .andReturn();
        assertTrue(result.getResponse().getContentAsString().contains("usr-csv-1,TCS,TCS Ltd"));
    }

    @Test
    @WithMockUser(roles = {"ADMIN"})
    @DisplayName("Internal DatabaseOperationException is sanitized so SQL details never leak in HTTP response")
    void testDatabaseErrorSanitizedInHttpResponse() throws Exception {
        when(securityAuditService.getSecuritySummary())
            .thenThrow(new DatabaseOperationException("SELECT * FROM secret_table WHERE token='xyz' failed"));

        MvcResult result = mockMvc.perform(get("/api/java/security/summary"))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.error").value("DATABASE_OPERATION_ERROR"))
            .andReturn();
        assertFalse(result.getResponse().getContentAsString().contains("secret_table"));
    }
}
