package com.bullrun.security.repository.jdbc;

import com.bullrun.security.exception.DatabaseOperationException;
import com.bullrun.security.model.EventSeverity;
import com.bullrun.security.model.SecurityEvent;
import com.bullrun.security.model.SecurityEventType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import javax.sql.DataSource;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
@DisplayName("PART D & E: JDBC Connectivity & Database Operation Classes (CRUD & Edge Cases)")
class SecurityEventJdbcDaoTest {

    @Autowired
    private DataSource dataSource;

    private SecurityEventJdbcDao jdbcDao;

    @BeforeEach
    void setUp() {
        jdbcDao = new SecurityEventJdbcDaoImpl(dataSource);
    }

    @Test
    @DisplayName("JDBC INSERT & SELECT: Parameterized PreparedStatement persists and retrieves an event")
    void testJdbcInsertAndSelectById() {
        String eventId = UUID.randomUUID().toString();
        SecurityEvent event = new SecurityEvent();
        event.setId(eventId);
        event.setUserId("test-user-jdbc");
        event.setEventType(SecurityEventType.ORDER_SECURITY_EVENT);
        event.setEndpoint("/api/v1/orders/paper");
        event.setHttpMethod("POST");
        event.setStatus("AUTHORIZED");
        event.setTimestamp(Instant.now());
        event.setSeverity(EventSeverity.MEDIUM);
        event.setReason("Paper trading order placed via JDBC test");
        event.setIpAddress("192.168.1.100");
        event.setUserAgent("BullrunJdbcTestRunner/1.0");
        event.setMetadata("{\"orderType\":\"MARKET\",\"symbol\":\"TATAMOTORS\"}");

        SecurityEvent saved = jdbcDao.save(event);
        assertNotNull(saved);
        assertEquals(eventId, saved.getId());

        Optional<SecurityEvent> retrievedOpt = jdbcDao.findById(eventId);
        assertTrue(retrievedOpt.isPresent(), "Event must be retrieved via parameterized SELECT query");

        SecurityEvent retrieved = retrievedOpt.get();
        assertEquals(eventId, retrieved.getId());
        assertEquals("test-user-jdbc", retrieved.getUserId());
        assertEquals(SecurityEventType.ORDER_SECURITY_EVENT, retrieved.getEventType());
        assertEquals("/api/v1/orders/paper", retrieved.getEndpoint());
        assertEquals(EventSeverity.MEDIUM, retrieved.getSeverity());
        assertEquals("192.168.1.100", retrieved.getIpAddress());
    }

    @Test
    @DisplayName("JDBC UPDATE: Parameterized PreparedStatement updates status and reason")
    void testJdbcUpdateStatus() {
        String eventId = UUID.randomUUID().toString();
        SecurityEvent event = new SecurityEvent();
        event.setId(eventId);
        event.setUserId("user-update-test");
        event.setEventType(SecurityEventType.RATE_LIMIT_EXCEEDED);
        event.setEndpoint("/api/java/portfolio/me");
        event.setHttpMethod("GET");
        event.setStatus("PENDING_REVIEW");
        event.setTimestamp(Instant.now());
        event.setSeverity(EventSeverity.HIGH);
        event.setReason("Initial rate limit alert");

        jdbcDao.save(event);

        boolean updated = jdbcDao.updateStatus(eventId, "RESOLVED_AUTO", "Rate limit window cleared");
        assertTrue(updated, "PreparedStatement UPDATE must affect at least 1 row");

        Optional<SecurityEvent> reloaded = jdbcDao.findById(eventId);
        assertTrue(reloaded.isPresent());
        assertEquals("RESOLVED_AUTO", reloaded.get().getStatus());
        assertEquals("Rate limit window cleared", reloaded.get().getReason());
    }

    @Test
    @DisplayName("JDBC DELETE: Parameterized PreparedStatement removes row by ID")
    void testJdbcDeleteById() {
        String eventId = UUID.randomUUID().toString();
        SecurityEvent event = new SecurityEvent();
        event.setId(eventId);
        event.setUserId("user-del-test");
        event.setEventType(SecurityEventType.LOGIN_SUCCESS);
        event.setEndpoint("/api/v1/auth/login");
        event.setHttpMethod("POST");
        event.setStatus("PROCESSED");
        event.setTimestamp(Instant.now());
        event.setSeverity(EventSeverity.LOW);

        jdbcDao.save(event);
        assertTrue(jdbcDao.findById(eventId).isPresent());

        boolean deleted = jdbcDao.deleteById(eventId);
        assertTrue(deleted, "PreparedStatement DELETE must succeed");

        Optional<SecurityEvent> afterDelete = jdbcDao.findById(eventId);
        assertTrue(afterDelete.isEmpty(), "Row must no longer exist after JDBC DELETE");
    }

    @Test
    @DisplayName("JDBC Query Pagination & Aggregate COUNT: SELECT with LIMIT/OFFSET and COUNT(*) functions properly")
    void testJdbcPaginationAndCount() {
        long initialCount = jdbcDao.countEvents();

        for (int i = 0; i < 3; i++) {
            SecurityEvent event = new SecurityEvent();
            event.setId(UUID.randomUUID().toString());
            event.setUserId("batch-user-" + i);
            event.setEventType(SecurityEventType.ADMIN_ACCESS);
            event.setEndpoint("/api/java/security/events");
            event.setHttpMethod("GET");
            event.setStatus("AUTHORIZED");
            event.setTimestamp(Instant.now());
            event.setSeverity(EventSeverity.CRITICAL);
            jdbcDao.save(event);
        }

        long countAfter = jdbcDao.countEvents();
        assertEquals(initialCount + 3, countAfter);

        long criticalCount = jdbcDao.countBySeverity(EventSeverity.CRITICAL);
        assertTrue(criticalCount >= 3, "Aggregate COUNT by severity must reflect saved critical events");

        List<SecurityEvent> page = jdbcDao.findAll(2, 0);
        assertEquals(2, page.size(), "LIMIT 2 must return exactly 2 rows");

        List<SecurityEvent> filtered = jdbcDao.findByEventType(SecurityEventType.ADMIN_ACCESS, 10);
        assertFalse(filtered.isEmpty());
        assertTrue(filtered.stream().allMatch(e -> e.getEventType() == SecurityEventType.ADMIN_ACCESS));
    }

    @Test
    @DisplayName("Edge Cases: Null/blank IDs, null event, null filter, and boundary limits handled safely")
    void testJdbcEdgeCasesAndBoundaryValidation() {
        assertThrows(IllegalArgumentException.class, () -> jdbcDao.save(null));
        assertTrue(jdbcDao.findById(null).isEmpty());
        assertTrue(jdbcDao.findById("   ").isEmpty());
        assertTrue(jdbcDao.findById("non-existent-id").isEmpty());

        assertFalse(jdbcDao.updateStatus(null, "RESOLVED", "reason"));
        assertFalse(jdbcDao.updateStatus("  ", "RESOLVED", "reason"));
        assertFalse(jdbcDao.updateStatus("some-id", null, "reason"));
        assertFalse(jdbcDao.updateStatus("some-id", "  ", "reason"));
        assertFalse(jdbcDao.updateStatus("non-existent-id", "RESOLVED", "reason"));

        assertFalse(jdbcDao.deleteById(null));
        assertFalse(jdbcDao.deleteById("  "));
        assertFalse(jdbcDao.deleteById("non-existent-id"));

        // Boundary pagination (negative limit/offset clamped cleanly without SQL syntax failure)
        assertNotNull(jdbcDao.findAll(-5, -10));
        assertNotNull(jdbcDao.findByEventType(null, 5));
        assertEquals(jdbcDao.countEvents(), jdbcDao.countBySeverity(null));
    }

    @Test
    @DisplayName("SQL Failure Recovery: SQLException translates cleanly to DatabaseOperationException")
    void testSqlExceptionRecovery() throws SQLException {
        DataSource failingDs = mock(DataSource.class);
        when(failingDs.getConnection()).thenThrow(new SQLException("Simulated DB outage"));

        SecurityEventJdbcDao failingDao = new SecurityEventJdbcDaoImpl(failingDs);
        SecurityEvent sample = new SecurityEvent();
        sample.setEndpoint("/test");

        assertThrows(DatabaseOperationException.class, () -> failingDao.save(sample));
        assertThrows(DatabaseOperationException.class, () -> failingDao.findById("abc"));
        assertThrows(DatabaseOperationException.class, () -> failingDao.findAll(10, 0));
        assertThrows(DatabaseOperationException.class, () -> failingDao.updateStatus("abc", "OK", "reason"));
        assertThrows(DatabaseOperationException.class, () -> failingDao.deleteById("abc"));
        assertThrows(DatabaseOperationException.class, failingDao::countEvents);
    }
}
