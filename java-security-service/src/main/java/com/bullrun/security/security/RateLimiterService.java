package com.bullrun.security.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Thread-safe sliding-window rate limiter protecting API categories
 * with automatic stale-entry cleanup to prevent unbounded heap growth.
 */
@Service
public class RateLimiterService {

    private static final long WINDOW_MILLIS = 60_000L;
    private static final int MAX_TRACKED_KEYS = 5_000;

    private final boolean enabled;
    private final int generalLimit;
    private final int securityLimit;
    private final int analyticsLimit;

    private final Map<String, ConcurrentLinkedQueue<Long>> requestWindows = new ConcurrentHashMap<>();

    public RateLimiterService(
        @Value("${bullrun.security.rate-limit.enabled:true}") boolean enabled,
        @Value("${bullrun.security.rate-limit.general-requests-per-minute:120}") int generalLimit,
        @Value("${bullrun.security.rate-limit.security-requests-per-minute:30}") int securityLimit,
        @Value("${bullrun.security.rate-limit.analytics-requests-per-minute:60}") int analyticsLimit
    ) {
        this.enabled = enabled;
        this.generalLimit = Math.max(1, generalLimit);
        this.securityLimit = Math.max(1, securityLimit);
        this.analyticsLimit = Math.max(1, analyticsLimit);
    }

    /**
     * Checks rate limit for a client key and endpoint category.
     *
     * @param clientKey Client identifier (e.g., IP address)
     * @param category Endpoint category
     * @return {@code true} if allowed, {@code false} if rate limit exceeded
     */
    public boolean allowRequest(String clientKey, EndpointCategory category) {
        if (!enabled) {
            return true;
        }

        EndpointCategory safeCategory = category != null ? category : EndpointCategory.GENERAL;
        String safeClient = (clientKey == null || clientKey.isBlank()) ? "unknown" : clientKey.trim();

        int maxAllowed = switch (safeCategory) {
            case SECURITY -> securityLimit;
            case ANALYTICS -> analyticsLimit;
            case GENERAL -> generalLimit;
        };

        long now = System.currentTimeMillis();
        long windowStart = now - WINDOW_MILLIS;

        if (requestWindows.size() > MAX_TRACKED_KEYS) {
            evictExpiredWindows(windowStart);
        }

        String compositeKey = safeCategory.name() + ":" + safeClient;
        ConcurrentLinkedQueue<Long> timestamps = requestWindows.computeIfAbsent(
            compositeKey,
            k -> new ConcurrentLinkedQueue<>()
        );

        evictQueueBefore(timestamps, windowStart);

        if (timestamps.size() >= maxAllowed) {
            return false;
        }

        timestamps.offer(now);
        return true;
    }

    public long getRetryAfterSeconds(String clientKey, EndpointCategory category) {
        EndpointCategory safeCategory = category != null ? category : EndpointCategory.GENERAL;
        String safeClient = (clientKey == null || clientKey.isBlank()) ? "unknown" : clientKey.trim();
        String compositeKey = safeCategory.name() + ":" + safeClient;

        ConcurrentLinkedQueue<Long> timestamps = requestWindows.get(compositeKey);
        if (timestamps == null || timestamps.isEmpty()) {
            return 1;
        }
        Long oldest = timestamps.peek();
        if (oldest == null) {
            return 1;
        }
        long waitMillis = Math.max(0, (oldest + WINDOW_MILLIS) - System.currentTimeMillis());
        return Math.max(1, waitMillis / 1000L);
    }

    public int getTrackedKeyCount() {
        return requestWindows.size();
    }

    public void reset() {
        requestWindows.clear();
    }

    private void evictQueueBefore(ConcurrentLinkedQueue<Long> timestamps, long windowStart) {
        while (!timestamps.isEmpty()) {
            Long head = timestamps.peek();
            if (head != null && head < windowStart) {
                timestamps.poll();
            } else {
                break;
            }
        }
    }

    private void evictExpiredWindows(long windowStart) {
        requestWindows.entrySet().removeIf(entry -> {
            evictQueueBefore(entry.getValue(), windowStart);
            return entry.getValue().isEmpty();
        });
    }

    public enum EndpointCategory {
        SECURITY,
        ANALYTICS,
        GENERAL
    }
}
