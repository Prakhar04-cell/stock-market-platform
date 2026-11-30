package com.bullrun.security.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

/**
 * Servlet filter assigning a correlation identifier ({@code X-Request-Id}) to every HTTP
 * request, binding it to SLF4J {@link MDC} for structured logging, and recording execution latency.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestCorrelationFilter extends OncePerRequestFilter {

    public static final String REQUEST_ID_HEADER = "X-Request-Id";
    public static final String MDC_REQUEST_ID_KEY = "requestId";
    public static final String MDC_CLIENT_IP_KEY = "clientIp";

    private static final int MAX_REQUEST_ID_LEN = 64;
    private static final Logger log = LoggerFactory.getLogger(RequestCorrelationFilter.class);

    @Override
    protected void doFilterInternal(
        @NonNull HttpServletRequest request,
        @NonNull HttpServletResponse response,
        @NonNull FilterChain filterChain
    ) throws ServletException, IOException {

        String requestId = resolveRequestId(request.getHeader(REQUEST_ID_HEADER));
        String clientIp = extractClientIp(request);
        long startNanos = System.nanoTime();

        MDC.put(MDC_REQUEST_ID_KEY, requestId);
        MDC.put(MDC_CLIENT_IP_KEY, clientIp);
        response.setHeader(REQUEST_ID_HEADER, requestId);

        try {
            filterChain.doFilter(request, response);
        } finally {
            long durationMs = (System.nanoTime() - startNanos) / 1_000_000L;
            if (!request.getRequestURI().startsWith("/actuator")) {
                log.info(
                    "[requestId={}] {} {} -> status={} ({} ms)",
                    requestId,
                    request.getMethod(),
                    request.getRequestURI(),
                    response.getStatus(),
                    durationMs
                );
            }
            MDC.clear();
        }
    }

    private String resolveRequestId(String incomingHeader) {
        if (incomingHeader == null || incomingHeader.isBlank()) {
            return UUID.randomUUID().toString();
        }
        String sanitized = incomingHeader.trim().replaceAll("[^a-zA-Z0-9._-]", "");
        if (sanitized.isEmpty()) {
            return UUID.randomUUID().toString();
        }
        return sanitized.length() <= MAX_REQUEST_ID_LEN
            ? sanitized
            : sanitized.substring(0, MAX_REQUEST_ID_LEN);
    }

    private String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
