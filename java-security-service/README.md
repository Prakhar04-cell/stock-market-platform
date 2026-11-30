# BullRun Java Security & Analytics Service

A Java 21 / Spring Boot 3.3.4 microservice and direct-JDBC audit engine dedicated to:
- **API Security**: HMAC-SHA256 JWT validation (minimum 256-bit secret enforcement), signature verification, token-type checks, and expiration validation
- **RBAC**: Multi-role authorization (`ADMIN`, `TRADER`) with strict owner/admin segregation across portfolio and audit APIs
- **Rate Limiting**: Thread-safe sliding-window rate limiter with stale-bucket eviction (`RateLimiterService`) returning `HTTP 429` + `Retry-After`
- **Direct JDBC & Jakarta HttpServlet**: Parameterized `PreparedStatement` DAO (`SecurityEventJdbcDaoImpl`) with try-with-resources cleanup and session-aware `BullrunDemoServlet`
- **Tamper-Evident CSV Exports & MDC Tracing**: RFC-4180 CSV export with formula-injection neutralization, `X-Audit-Integrity-SHA256` / `X-Portfolio-Integrity-SHA256` digests, and SLF4J `X-Request-Id` correlation logging
- **Trading Analytics**: Polymorphic strategy execution (`Risk`, `Performance`, `Diversification`) and parallel `CompletableFuture` portfolio valuation, P&L (`BigDecimal`), and risk metrics

## Prerequisites

- **Java 21 (JDK 21)**
- **Apache Maven 3.9+**
- **PostgreSQL 15+** (H2 PostgreSQL-compatibility mode is used automatically for unit/integration tests under the `test` profile)

## Configuration & Database Schema

1. Configure environment variables or local properties (never commit `.env` or `db.properties`):
```bash
cp .env.example .env
# Or create db.properties from db.properties.example
```
Required properties:
- `SPRING_DATASOURCE_URL` (e.g., `jdbc:postgresql://localhost:5432/bullrun`)
- `SPRING_DATASOURCE_USERNAME`
- `SPRING_DATASOURCE_PASSWORD`
- `JWT_SECRET` (minimum 32 UTF-8 bytes / 256 bits)

2. Import the PostgreSQL audit table DDL (optional if using JPA `ddl-auto: update`):
```bash
psql -U <username> -d <database> -f ../database/security_events_postgresql.sql
```

## Module Structure

- `config/` — `SecurityConfig`, `WebMvcConfig`, `ServletRegistrationConfig`, `AsyncConfig`
- `controller/` — `SecurityController`, `PortfolioAnalyticsController`, `TradingStatisticsController`, `JdbcDemoController`, `AnalyticsDemoController`, `HealthController`
- `servlet/` — `BullrunDemoServlet` (`/demo/servlet/*`, `/api/java/demo/servlet/*`) with `HttpSession` tracking
- `security/` — `JwtTokenValidator`, `JwtAuthenticationFilter`, `RateLimiterService`, `RateLimitingFilter`, `RequestCorrelationFilter`
- `service/` & `service/analytics/` — `SecurityAuditService`, `AuditReportExportService`, `SecurityEventJdbcService`, `PortfolioAnalyticsService`, `PnLCalculator`, `RiskAnalyzer`, `TradingStatisticsService`, Strategy pattern analyzers
- `repository/` & `repository/jdbc/` — Spring Data JPA repositories + direct JDBC `SecurityEventJdbcDaoImpl`
- `exception/` — Custom exceptions + sanitized `GlobalExceptionHandler`

## API Endpoints

### Security & Governance (Admin Only)
- `GET /api/java/security/events` — Paginated security audit event stream
- `GET /api/java/security/events/export` — Download CSV audit report with `X-Audit-Integrity-SHA256` digest
- `GET /api/java/security/alerts` — Active high/critical security alerts
- `GET /api/java/security/summary` — Platform security KPI summary & dynamic risk score
- `POST /api/java/security/events` — Record authenticated security events

### Trading Analytics (Owner / Admin)
- `GET /api/java/portfolio/{userId}` (`/{userId}/analytics`) — Portfolio valuation, asset allocation & concentration
- `GET /api/java/portfolio/{userId}/export` — Download CSV portfolio report with `X-Portfolio-Integrity-SHA256` digest
- `GET /api/java/portfolio/{userId}/pnl` — Realized, unrealized, and intraday P&L attribution
- `GET /api/java/orders/{userId}/statistics` — Order win rate, average profit/loss, largest trades
- `GET /api/java/portfolio/{userId}/risk` — Exposure, concentration, VaR loss estimate, risk score

### Health, Servlet & Demo Endpoints
- `GET /api/java/health`, `GET /health`, `GET /actuator/health`
- `GET`/`POST /demo/servlet/health` (`BullrunDemoServlet`)
- `GET`/`POST /api/java/demo/jdbc/events`, `GET /api/java/demo/jdbc/events/export`, `GET /api/java/demo/jdbc/stats`
- `GET /api/java/demo/analytics/strategies`, `/execute/{strategyName}`, `/concurrent`

## Build, Test & Run

```bash
# Clean compile (with -Xlint:all), run all 65 JUnit 5 tests, and build JAR
mvn -B clean test package

# Run service locally on port 8081 (after configuring .env / env vars)
mvn spring-boot:run
```
