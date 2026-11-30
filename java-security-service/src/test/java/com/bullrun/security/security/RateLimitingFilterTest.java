package com.bullrun.security.security;

import com.bullrun.security.model.SecurityEvent;
import com.bullrun.security.repository.SecurityEventRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.lang.NonNull;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@DisplayName("RateLimitingFilter & RequestCorrelationFilter Tests")
class RateLimitingFilterTest {

    @SuppressWarnings("null")
    @NonNull
    private static SecurityEvent anySecurityEvent() {
        return any(SecurityEvent.class);
    }

    @Test
    @DisplayName("Exceeding rate limit returns 429 JSON with Retry-After and survives repository logging errors")
    void testRateLimitingFilterReturns429AndHandlesRepoFailure() throws Exception {
        RateLimiterService limiterService = new RateLimiterService(true, 10, 1, 5);
        SecurityEventRepository eventRepo = mock(SecurityEventRepository.class);
        when(eventRepo.save(anySecurityEvent())).thenThrow(new RuntimeException("Simulated DB down"));

        ObjectMapper mapper = new ObjectMapper();
        mapper.registerModule(new JavaTimeModule());

        RateLimitingFilter filter = new RateLimitingFilter(limiterService, eventRepo, mapper);
        FilterChain chain = mock(FilterChain.class);

        MockHttpServletRequest req1 = new MockHttpServletRequest("GET", "/api/java/security/summary");
        req1.setRemoteAddr("203.0.113.10");
        MockHttpServletResponse resp1 = new MockHttpServletResponse();
        filter.doFilter(req1, resp1, chain);

        verify(chain, times(1)).doFilter(req1, resp1);

        // Second request must trigger 429 even though repo save throws
        MockHttpServletRequest req2 = new MockHttpServletRequest("GET", "/api/java/security/summary");
        req2.setRemoteAddr("203.0.113.10");
        MockHttpServletResponse resp2 = new MockHttpServletResponse();
        filter.doFilter(req2, resp2, chain);

        assertEquals(429, resp2.getStatus());
        assertNotNull(resp2.getHeader("Retry-After"));
        assertTrue(resp2.getContentAsString().contains("\"error\":\"TOO_MANY_REQUESTS\""));
        verify(chain, times(1)).doFilter(any(), any());
    }

    @Test
    @DisplayName("RequestCorrelationFilter assigns X-Request-Id header and clears SLF4J MDC after completion")
    void testRequestCorrelationFilterSetsAndClearsMdc() throws Exception {
        RequestCorrelationFilter correlationFilter = new RequestCorrelationFilter();
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/java/health");
        MockHttpServletResponse resp = new MockHttpServletResponse();

        FilterChain verifyingChain = (request, response) -> {
            assertNotNull(MDC.get(RequestCorrelationFilter.MDC_REQUEST_ID_KEY));
            assertFalse(MDC.get(RequestCorrelationFilter.MDC_REQUEST_ID_KEY).isBlank());
        };

        correlationFilter.doFilter(req, resp, verifyingChain);

        assertNotNull(resp.getHeader(RequestCorrelationFilter.REQUEST_ID_HEADER));
        assertNull(MDC.get(RequestCorrelationFilter.MDC_REQUEST_ID_KEY), "MDC must be cleared to prevent thread leaks");
    }
}
