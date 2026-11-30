package com.bullrun.security.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("RateLimiterService Edge Cases & Sliding Window Tests")
class RateLimiterServiceTest {

    private RateLimiterService rateLimiterService;

    @BeforeEach
    void setUp() {
        rateLimiterService = new RateLimiterService(true, 10, 3, 5);
        rateLimiterService.reset();
    }

    @Test
    void testAllowRequestsWithinLimit() {
        String clientIp = "192.168.1.10";

        assertTrue(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));
        assertTrue(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));
        assertTrue(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));
    }

    @Test
    void testBlockRequestsExceedingLimit() {
        String clientIp = "192.168.1.20";

        assertTrue(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));
        assertTrue(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));
        assertTrue(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));

        assertFalse(rateLimiterService.allowRequest(clientIp, RateLimiterService.EndpointCategory.SECURITY));

        long retryAfter = rateLimiterService.getRetryAfterSeconds(clientIp, RateLimiterService.EndpointCategory.SECURITY);
        assertTrue(retryAfter > 0);
    }

    @Test
    void testSeparateClientsHaveIndependentLimits() {
        String client1 = "10.0.0.1";
        String client2 = "10.0.0.2";

        for (int i = 0; i < 3; i++) {
            assertTrue(rateLimiterService.allowRequest(client1, RateLimiterService.EndpointCategory.SECURITY));
        }
        assertFalse(rateLimiterService.allowRequest(client1, RateLimiterService.EndpointCategory.SECURITY));

        assertTrue(rateLimiterService.allowRequest(client2, RateLimiterService.EndpointCategory.SECURITY));
    }

    @Test
    @DisplayName("Disabled rate limiter permits unlimited traffic and null/blank keys degrade gracefully")
    void testDisabledLimiterAndNullEdgeCases() {
        RateLimiterService disabled = new RateLimiterService(false, 1, 1, 1);
        for (int i = 0; i < 10; i++) {
            assertTrue(disabled.allowRequest("10.0.0.5", RateLimiterService.EndpointCategory.SECURITY));
        }

        // Null/blank client key & null category fall back safely without throwing NPE
        assertTrue(rateLimiterService.allowRequest(null, null));
        assertTrue(rateLimiterService.allowRequest("   ", RateLimiterService.EndpointCategory.ANALYTICS));
    }
}
