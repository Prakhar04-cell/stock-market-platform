package com.bullrun.security.service;

import com.bullrun.security.dto.SecurityEventRequest;
import com.bullrun.security.dto.SecurityEventResponse;
import com.bullrun.security.exception.ResourceNotFoundException;
import com.bullrun.security.model.EventSeverity;
import com.bullrun.security.model.SecurityEvent;
import com.bullrun.security.model.SecurityEventType;
import com.bullrun.security.repository.jdbc.SecurityEventJdbcDao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("JDBC Service Layer Unit Tests")
class SecurityEventJdbcServiceTest {

    @Mock
    private SecurityEventJdbcDao jdbcDao;

    private SecurityEventJdbcService service;

    @BeforeEach
    void setUp() {
        service = new SecurityEventJdbcService(jdbcDao);
    }

    @Test
    @DisplayName("createEvent applies sensible defaults and returns DTO")
    void testCreateEventDefaults() {
        SecurityEventRequest req = new SecurityEventRequest();
        req.setEventType(SecurityEventType.LOGIN_FAILED);
        req.setEndpoint("/api/v1/auth/login");
        req.setHttpMethod("POST");
        req.setStatus("DENIED");

        when(jdbcDao.save(any(SecurityEvent.class))).thenAnswer(inv -> inv.getArgument(0));

        SecurityEventResponse resp = service.createEvent(req);
        assertNotNull(resp);
        assertEquals(SecurityEventType.LOGIN_FAILED, resp.getEventType());
        assertEquals(EventSeverity.LOW, resp.getSeverity());
        assertEquals("/api/v1/auth/login", resp.getEndpoint());
        verify(jdbcDao).save(any(SecurityEvent.class));
    }

    @Test
    @DisplayName("get, update, and delete throw ResourceNotFoundException when event ID is missing")
    void testMissingIdThrowsNotFound() {
        when(jdbcDao.findById("missing-id")).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.getEventById("missing-id"));
        assertThrows(
            ResourceNotFoundException.class,
            () -> service.updateEventStatus("missing-id", "RESOLVED", "reason")
        );
        assertThrows(ResourceNotFoundException.class, () -> service.deleteEvent("missing-id"));

        verify(jdbcDao, never()).updateStatus(any(), any(), any());
        verify(jdbcDao, never()).deleteById(any());
    }

    @Test
    @DisplayName("listEvents routes filtered vs unfiltered queries cleanly")
    void testListEventsRouting() {
        SecurityEvent ev = new SecurityEvent();
        ev.setId("e1");
        ev.setEventType(SecurityEventType.ADMIN_ACCESS);

        when(jdbcDao.findAll(10, 0)).thenReturn(List.of(ev));
        when(jdbcDao.findByEventType(SecurityEventType.ADMIN_ACCESS, 5)).thenReturn(List.of(ev));

        assertEquals(1, service.listEvents(10, 0, null).size());
        assertEquals(1, service.listEvents(5, 0, SecurityEventType.ADMIN_ACCESS).size());
        verify(jdbcDao).findAll(10, 0);
        verify(jdbcDao).findByEventType(SecurityEventType.ADMIN_ACCESS, 5);
    }

    @Test
    @DisplayName("getJdbcStatistics returns breakdown map across severity levels")
    void testGetJdbcStatistics() {
        when(jdbcDao.countEvents()).thenReturn(15L);
        when(jdbcDao.countBySeverity(EventSeverity.CRITICAL)).thenReturn(2L);
        when(jdbcDao.countBySeverity(EventSeverity.HIGH)).thenReturn(3L);
        when(jdbcDao.countBySeverity(EventSeverity.MEDIUM)).thenReturn(4L);
        when(jdbcDao.countBySeverity(EventSeverity.LOW)).thenReturn(6L);

        Map<String, Object> stats = service.getJdbcStatistics();
        assertEquals(15L, stats.get("totalRecordedEvents"));
        assertEquals(2L, stats.get("criticalEvents"));
        assertEquals(3L, stats.get("highEvents"));
        assertEquals(4L, stats.get("mediumEvents"));
        assertEquals(6L, stats.get("lowEvents"));
    }
}
