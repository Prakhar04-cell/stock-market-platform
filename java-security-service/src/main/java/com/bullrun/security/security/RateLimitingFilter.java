package com.bullrun.security.security;

import com.bullrun.security.dto.ErrorResponseDto;
import com.bullrun.security.model.EventSeverity;
import com.bullrun.security.model.SecurityEvent;
import com.bullrun.security.model.SecurityEventType;
import com.bullrun.security.repository.SecurityEventRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Map;

/**
 * Servlet filter applying sliding-window rate limiting to API endpoints
 * and recording violations into the security audit stream.
 */
@Component
public class RateLimitingFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RateLimitingFilter.class);

    private final RateLimiterService rateLimiterService;
    private final SecurityEventRepository securityEventRepository;
    private final ObjectMapper objectMapper;

    public RateLimitingFilter(
        RateLimiterService rateLimiterService,
        SecurityEventRepository securityEventRepository,
        ObjectMapper objectMapper
    ) {
        this.rateLimiterService = rateLimiterService;
        this.securityEventRepository = securityEventRepository;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(
        @NonNull HttpServletRequest request,
        @NonNull HttpServletResponse response,
        @NonNull FilterChain filterChain
    ) throws ServletException, IOException {

        String path = request.getRequestURI();

        if (!path.startsWith("/api/java") || path.contains("/health") || path.startsWith("/actuator")) {
            filterChain.doFilter(request, response);
            return;
        }

        RateLimiterService.EndpointCategory category = determineCategory(path);
        String clientIp = extractClientIp(request);

        boolean allowed = rateLimiterService.allowRequest(clientIp, category);

        if (!allowed) {
            long retryAfter = rateLimiterService.getRetryAfterSeconds(clientIp, category);

            try {
                String metadataJson = objectMapper.writeValueAsString(Map.of("retryAfterSeconds", retryAfter));
                SecurityEvent event = new SecurityEvent(
                    null,
                    SecurityEventType.RATE_LIMIT_EXCEEDED,
                    path,
                    request.getMethod(),
                    "429",
                    EventSeverity.MEDIUM,
                    "Client IP " + clientIp + " exceeded " + category + " rate limit",
                    clientIp,
                    request.getHeader("User-Agent"),
                    metadataJson
                );
                securityEventRepository.save(event);
            } catch (Exception ex) {
                log.warn("Unable to persist RATE_LIMIT_EXCEEDED event for path {}: {}", path, ex.getMessage());
            }

            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType("application/json;charset=UTF-8");
            response.setHeader("Retry-After", String.valueOf(retryAfter));

            ErrorResponseDto error = new ErrorResponseDto(
                HttpStatus.TOO_MANY_REQUESTS.value(),
                "TOO_MANY_REQUESTS",
                "Rate limit exceeded. Please retry after " + retryAfter + " seconds.",
                path
            );
            response.getWriter().write(objectMapper.writeValueAsString(error));
            return;
        }

        filterChain.doFilter(request, response);
    }

    private RateLimiterService.EndpointCategory determineCategory(String path) {
        if (path.contains("/security") || path.contains("/demo/jdbc")) {
            return RateLimiterService.EndpointCategory.SECURITY;
        } else if (path.contains("/portfolio") || path.contains("/orders")) {
            return RateLimiterService.EndpointCategory.ANALYTICS;
        }
        return RateLimiterService.EndpointCategory.GENERAL;
    }

    private String extractClientIp(HttpServletRequest request) {
        String xForwardedFor = request.getHeader("X-Forwarded-For");
        if (xForwardedFor != null && !xForwardedFor.isBlank()) {
            return xForwardedFor.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }
}
