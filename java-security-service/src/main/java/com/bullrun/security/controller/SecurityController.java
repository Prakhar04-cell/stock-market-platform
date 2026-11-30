package com.bullrun.security.controller;

import com.bullrun.security.dto.SecurityAlertResponse;
import com.bullrun.security.dto.SecurityEventRequest;
import com.bullrun.security.dto.SecurityEventResponse;
import com.bullrun.security.dto.SecuritySummaryResponse;
import com.bullrun.security.model.SecurityEventType;
import com.bullrun.security.service.AuditReportExportService;
import com.bullrun.security.service.SecurityAuditService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * REST controller exposing security audit events, alerts, summary risk scoring,
 * and SHA-256 verified CSV audit report exports.
 */
@RestController
@Validated
@RequestMapping("/api/java/security")
public class SecurityController {

    private final SecurityAuditService securityAuditService;
    private final AuditReportExportService auditReportExportService;

    public SecurityController(
        SecurityAuditService securityAuditService,
        AuditReportExportService auditReportExportService
    ) {
        this.securityAuditService = securityAuditService;
        this.auditReportExportService = auditReportExportService;
    }

    /**
     * Admin-only: Retrieve paginated audit event stream.
     */
    @GetMapping("/events")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Page<SecurityEventResponse>> getEvents(
        @RequestParam(defaultValue = "0") @Min(0) int page,
        @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size,
        @RequestParam(required = false) SecurityEventType eventType
    ) {
        Page<SecurityEventResponse> events = securityAuditService.getEvents(page, size, eventType);
        return ResponseEntity.ok(events);
    }

    /**
     * Admin-only: Export security audit events as RFC-4180 CSV with SHA-256 integrity checksum header.
     */
    @GetMapping("/events/export")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<String> exportEventsCsv(
        @RequestParam(defaultValue = "0") @Min(0) int page,
        @RequestParam(defaultValue = "100") @Min(1) @Max(500) int size,
        @RequestParam(required = false) SecurityEventType eventType
    ) {
        Page<SecurityEventResponse> events = securityAuditService.getEvents(page, Math.min(100, size), eventType);
        AuditReportExportService.CsvExportReport report =
            auditReportExportService.exportSecurityEventsCsv(events.getContent());

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv;charset=UTF-8"));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"bullrun-security-audit.csv\"");
        headers.set("X-Audit-Integrity-SHA256", report.sha256Checksum());
        headers.set("X-Export-Row-Count", String.valueOf(report.rowCount()));

        return ResponseEntity.ok().headers(headers).body(report.csvContent());
    }

    /**
     * Admin-only: Retrieve active high/critical security alerts.
     */
    @GetMapping("/alerts")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<SecurityAlertResponse>> getAlerts() {
        List<SecurityAlertResponse> alerts = securityAuditService.getActiveAlerts();
        return ResponseEntity.ok(alerts);
    }

    /**
     * Admin-only: Retrieve comprehensive security summary and dynamic risk assessment.
     */
    @GetMapping("/summary")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<SecuritySummaryResponse> getSummary() {
        SecuritySummaryResponse summary = securityAuditService.getSecuritySummary();
        return ResponseEntity.ok(summary);
    }

    /**
     * Record security events from authenticated gateway or internal services.
     */
    @PostMapping("/events")
    public ResponseEntity<SecurityEventResponse> recordEvent(@Valid @RequestBody SecurityEventRequest request) {
        SecurityEventResponse response = securityAuditService.recordEvent(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }
}
