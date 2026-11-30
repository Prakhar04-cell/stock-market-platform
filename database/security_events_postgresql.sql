-- ============================================================================
-- BullRun Java Security & Analytics Service — PostgreSQL Schema for Audit Events
-- Matches com.bullrun.security.model.SecurityEvent and SecurityEventJdbcDaoImpl
-- ============================================================================

CREATE TABLE IF NOT EXISTS security_events (
    id          VARCHAR(36)  PRIMARY KEY,
    user_id     VARCHAR(36),
    event_type  VARCHAR(50)  NOT NULL,
    endpoint    VARCHAR(255) NOT NULL,
    http_method VARCHAR(10)  NOT NULL,
    status      VARCHAR(30)  NOT NULL,
    timestamp   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    severity    VARCHAR(20)  NOT NULL,
    reason      VARCHAR(500),
    ip_address  VARCHAR(50),
    user_agent  VARCHAR(255),
    metadata    TEXT
);

CREATE INDEX IF NOT EXISTS ix_security_events_user_id ON security_events (user_id);
CREATE INDEX IF NOT EXISTS ix_security_events_event_type ON security_events (event_type);
CREATE INDEX IF NOT EXISTS ix_security_events_timestamp ON security_events (timestamp DESC);
CREATE INDEX IF NOT EXISTS ix_security_events_severity ON security_events (severity);
