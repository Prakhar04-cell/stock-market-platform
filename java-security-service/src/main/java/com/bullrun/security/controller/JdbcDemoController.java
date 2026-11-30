package com.bullrun.security.controller;

import com.bullrun.security.dto.ApiResponse;
import com.bullrun.security.dto.SecurityEventRequest;
import com.bullrun.security.dto.SecurityEventResponse;
import com.bullrun.security.dto.UpdateEventStatusRequest;
import com.bullrun.security.model.SecurityEventType;
import com.bullrun.security.service.AuditReportExportService;
import com.bullrun.security.service.SecurityEventJdbcService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Controller explicitly exposing direct JDBC {@code PreparedStatement} connectivity,
 * bounded pagination queries, validated CRUD operations, and SHA-256 verified CSV exports.
 */
@RestController
@Validated
@RequestMapping("/api/java/demo/jdbc")
public class JdbcDemoController {

    private final SecurityEventJdbcService jdbcService;
    private final AuditReportExportService auditReportExportService;

    public JdbcDemoController(
        SecurityEventJdbcService jdbcService,
        AuditReportExportService auditReportExportService
    ) {
        this.jdbcService = jdbcService;
        this.auditReportExportService = auditReportExportService;
    }

    @PostMapping("/events")
    public ResponseEntity<ApiResponse<SecurityEventResponse>> createEventJdbc(
        @Valid @RequestBody SecurityEventRequest request
    ) {
        SecurityEventResponse response = jdbcService.createEvent(request);
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(ApiResponse.success("Event created successfully via JDBC PreparedStatement", response));
    }

    @GetMapping("/events/{id}")
    public ResponseEntity<ApiResponse<SecurityEventResponse>> getEventJdbc(
        @PathVariable @NotBlank String id
    ) {
        SecurityEventResponse response = jdbcService.getEventById(id);
        return ResponseEntity.ok(ApiResponse.success("Event retrieved via JDBC PreparedStatement", response));
    }

    @GetMapping("/events")
    public ResponseEntity<ApiResponse<List<SecurityEventResponse>>> listEventsJdbc(
        @RequestParam(defaultValue = "10") @Min(1) @Max(100) int limit,
        @RequestParam(defaultValue = "0") @Min(0) int offset,
        @RequestParam(required = false) SecurityEventType type
    ) {
        List<SecurityEventResponse> list = jdbcService.listEvents(limit, offset, type);
        return ResponseEntity.ok(ApiResponse.success("Events queried via JDBC PreparedStatement", list));
    }

    @GetMapping("/events/export")
    public ResponseEntity<String> exportEventsCsvJdbc(
        @RequestParam(defaultValue = "50") @Min(1) @Max(100) int limit,
        @RequestParam(required = false) SecurityEventType type
    ) {
        List<SecurityEventResponse> list = jdbcService.listEvents(limit, 0, type);
        AuditReportExportService.CsvExportReport report = auditReportExportService.exportSecurityEventsCsv(list);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv;charset=UTF-8"));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"bullrun-jdbc-security-events.csv\"");
        headers.set("X-Audit-Integrity-SHA256", report.sha256Checksum());
        headers.set("X-Export-Row-Count", String.valueOf(report.rowCount()));

        return ResponseEntity.ok().headers(headers).body(report.csvContent());
    }

    @PutMapping("/events/{id}/status")
    public ResponseEntity<ApiResponse<Map<String, Object>>> updateStatusJdbc(
        @PathVariable @NotBlank String id,
        @Valid @RequestBody UpdateEventStatusRequest request
    ) {
        String newStatus = request.getStatus().trim();
        String reason = request.getReason() != null && !request.getReason().isBlank()
            ? request.getReason().trim()
            : "Updated via JDBC endpoint";
        boolean updated = jdbcService.updateEventStatus(id, newStatus, reason);
        return ResponseEntity.ok(ApiResponse.success("Event updated via JDBC", Map.of(
            "id", id,
            "status", newStatus,
            "updated", updated
        )));
    }

    @DeleteMapping("/events/{id}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteEventJdbc(
        @PathVariable @NotBlank String id
    ) {
        boolean deleted = jdbcService.deleteEvent(id);
        return ResponseEntity.ok(ApiResponse.success("Event deleted via JDBC PreparedStatement", Map.of(
            "id", id,
            "deleted", deleted
        )));
    }

    @GetMapping("/stats")
    public ResponseEntity<ApiResponse<Map<String, Object>>> getJdbcStats() {
        Map<String, Object> stats = jdbcService.getJdbcStatistics();
        return ResponseEntity.ok(ApiResponse.success("JDBC aggregate statistics queried", stats));
    }
}
