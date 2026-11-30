package com.bullrun.security.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Validated request payload for updating the resolution status of a security audit event.
 */
public class UpdateEventStatusRequest {

    @NotBlank(message = "status is required")
    @Size(max = 30, message = "status must not exceed 30 characters")
    private String status;

    @Size(max = 500, message = "reason must not exceed 500 characters")
    private String reason;

    public UpdateEventStatusRequest() {}

    public UpdateEventStatusRequest(String status, String reason) {
        this.status = status;
        this.reason = reason;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }
}
