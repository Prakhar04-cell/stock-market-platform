package com.bullrun.security.controller;

import com.bullrun.security.dto.PnLReportDto;
import com.bullrun.security.dto.PortfolioSummaryDto;
import com.bullrun.security.dto.RiskMetricsDto;
import com.bullrun.security.exception.AccessDeniedException;
import com.bullrun.security.security.UserPrincipal;
import com.bullrun.security.service.AuditReportExportService;
import com.bullrun.security.service.PnLCalculator;
import com.bullrun.security.service.PortfolioAnalyticsService;
import com.bullrun.security.service.RiskAnalyzer;
import com.bullrun.security.service.analytics.AnalyticsExecutionService;
import com.bullrun.security.service.analytics.AnalyticsResult;
import com.bullrun.security.service.analytics.PortfolioAnalysisContext;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Set;

/**
 * REST controller providing RBAC-protected portfolio valuation, P&amp;L attribution,
 * risk analysis, polymorphic strategy execution, and verified CSV export endpoints.
 */
@RestController
@RequestMapping("/api/java/portfolio")
public class PortfolioAnalyticsController {

    private final PortfolioAnalyticsService portfolioAnalyticsService;
    private final PnLCalculator pnLCalculator;
    private final RiskAnalyzer riskAnalyzer;
    private final AnalyticsExecutionService analyticsExecutionService;
    private final AuditReportExportService auditReportExportService;

    public PortfolioAnalyticsController(
        PortfolioAnalyticsService portfolioAnalyticsService,
        PnLCalculator pnLCalculator,
        RiskAnalyzer riskAnalyzer,
        AnalyticsExecutionService analyticsExecutionService,
        AuditReportExportService auditReportExportService
    ) {
        this.portfolioAnalyticsService = portfolioAnalyticsService;
        this.pnLCalculator = pnLCalculator;
        this.riskAnalyzer = riskAnalyzer;
        this.analyticsExecutionService = analyticsExecutionService;
        this.auditReportExportService = auditReportExportService;
    }

    @GetMapping("/{userId}")
    public ResponseEntity<PortfolioSummaryDto> getPortfolio(
        @PathVariable String userId,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        String effectiveUserId = resolveAndAuthorizeUserId(userId, principal);
        PortfolioSummaryDto summary = portfolioAnalyticsService.getPortfolioAnalytics(effectiveUserId);
        return ResponseEntity.ok(summary);
    }

    @GetMapping("/{userId}/analytics")
    public ResponseEntity<PortfolioSummaryDto> getPortfolioAnalytics(
        @PathVariable String userId,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        return getPortfolio(userId, principal);
    }

    /**
     * Exports authorized user's portfolio holdings attribution as CSV with SHA-256 verification digest.
     */
    @GetMapping("/{userId}/export")
    public ResponseEntity<String> exportPortfolioCsv(
        @PathVariable String userId,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        String effectiveUserId = resolveAndAuthorizeUserId(userId, principal);
        PortfolioSummaryDto summary = portfolioAnalyticsService.getPortfolioAnalytics(effectiveUserId);
        AuditReportExportService.CsvExportReport report = auditReportExportService.exportPortfolioCsv(summary);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv;charset=UTF-8"));
        headers.set(
            HttpHeaders.CONTENT_DISPOSITION,
            "attachment; filename=\"bullrun-portfolio-" + effectiveUserId.replaceAll("[^a-zA-Z0-9_-]", "_") + ".csv\""
        );
        headers.set("X-Portfolio-Integrity-SHA256", report.sha256Checksum());
        headers.set("X-Export-Row-Count", String.valueOf(report.rowCount()));

        return ResponseEntity.ok().headers(headers).body(report.csvContent());
    }

    @GetMapping("/{userId}/pnl")
    public ResponseEntity<PnLReportDto> getPnL(
        @PathVariable String userId,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        String effectiveUserId = resolveAndAuthorizeUserId(userId, principal);
        PnLReportDto pnl = pnLCalculator.calculatePnL(effectiveUserId);
        return ResponseEntity.ok(pnl);
    }

    @GetMapping("/{userId}/risk")
    public ResponseEntity<RiskMetricsDto> getRisk(
        @PathVariable String userId,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        String effectiveUserId = resolveAndAuthorizeUserId(userId, principal);
        RiskMetricsDto risk = riskAnalyzer.analyzeRisk(effectiveUserId);
        return ResponseEntity.ok(risk);
    }

    @GetMapping("/{userId}/strategy/{strategyName}")
    public ResponseEntity<AnalyticsResult> getStrategyResult(
        @PathVariable String userId,
        @PathVariable String strategyName,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        String effectiveUserId = resolveAndAuthorizeUserId(userId, principal);
        PortfolioAnalysisContext context = analyticsExecutionService.buildContextForUser(effectiveUserId);
        AnalyticsResult result = analyticsExecutionService.executeStrategy(strategyName, context);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/{userId}/strategies/all-concurrent")
    public ResponseEntity<Map<String, AnalyticsResult>> getAllStrategiesConcurrent(
        @PathVariable String userId,
        @AuthenticationPrincipal UserPrincipal principal
    ) {
        String effectiveUserId = resolveAndAuthorizeUserId(userId, principal);
        PortfolioAnalysisContext context = analyticsExecutionService.buildContextForUser(effectiveUserId);
        Map<String, AnalyticsResult> results = analyticsExecutionService.executeAllStrategiesConcurrently(context);
        return ResponseEntity.ok(results);
    }

    @GetMapping("/strategies")
    public ResponseEntity<Set<String>> getRegisteredStrategies() {
        return ResponseEntity.ok(analyticsExecutionService.getAvailableStrategies());
    }

    @GetMapping("/tracker")
    public ResponseEntity<Map<String, Object>> getTrackerStats() {
        return ResponseEntity.ok(analyticsExecutionService.getTracker().getSnapshotStatistics());
    }

    private String resolveAndAuthorizeUserId(String targetUserId, UserPrincipal principal) {
        if (principal == null) {
            throw new AccessDeniedException("Authentication required.");
        }

        if ("me".equalsIgnoreCase(targetUserId)) {
            return principal.getId();
        }

        if (!principal.isAdmin() && !principal.getId().equals(targetUserId)) {
            throw new AccessDeniedException("You are not authorized to view another user's portfolio analytics.");
        }

        return targetUserId;
    }
}
