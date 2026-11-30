# BullRun - Modern Indian Stock Market & Paper-Trading Platform

> **Phase 2 Complete:**
> **BullRun features official Upstox Real Market Data integration + Fully Working Virtual Paper Trading Engine.**
>
> ⚠️ **STRICT GUARDRAIL NOTICE:**
> **This platform uses REAL MARKET DATA from Upstox for live quotes, historical candlesticks, and order matching.**
> **This platform DOES NOT execute real-money trades. It DOES NOT send real orders to any broker.**
> **All trading is executed in a virtual paper trading sandbox with initial virtual capital (₹1,00,000) and double-entry ledger audits.**

BullRun is an institutional-grade, original fintech platform inspired by the clean usability and speed of modern trading applications (like Groww, Zerodha Kite, and Upstox) without cloning their proprietary assets, branding, or source code.

---

## 🚀 Key Highlights & Architectural Principles

1. **Real Market Data with Provider Abstraction**:
   - Integrated with official **Upstox API V2/V3** architecture (REST quotes, historical candles, Feed V3 WebSocket streaming).
   - Clean provider abstraction (`MarketDataProvider`, `UpstoxMarketDataProvider`) allowing seamless addition of other exchange providers (e.g. Zerodha Kite, NSE direct).
   - Normalized internal models (`MarketQuote`, `CandleData`, `InstrumentData`) ensuring UI and execution engine are completely decoupled from broker-specific schemas.
2. **Strict Paper Trading Engine (Zero Real-Money Risk)**:
   - **Market Orders**: Immediate simulated execution against real-time Upstox LTP.
   - **Limit Orders**: Margin locking upon placement and automated fill evaluation as live price ticks arrive.
   - **Pre-trade Risk Management**: Parameter validation, virtual margin verification, and holding sufficiency checks before execution.
   - **Simulated Regulatory Charge Engine**: Itemized calculation of Brokerage (₹20 flat or 0.05%), STT (0.1%), Exchange Turnover (0.00345%), Stamp Duty (0.015%), SEBI charges (0.0001%), and GST (18% on Brokerage + Turnover).
3. **Financial Precision Guarantee**:
   - Financial figures (wallet balance, execution price, order values, ledger debits/credits, brokerage taxes) strictly use **PostgreSQL `NUMERIC` / Python `Decimal`**. Floats are strictly prohibited for financial math.
   - **PostgreSQL is the source of truth.** Redis provides sub-millisecond caching and deduplication.
4. **Double-Entry Virtual Paper Ledger**:
   - Every user account receives a paper trading wallet upon registration configured with `INITIAL_PAPER_BALANCE` (Default: `₹100,000.00`).
   - Every trade execution, margin lock, release, or fee deduction writes an immutable `ledger_entries` audit record.
5. **Interactive TradingView Lightweight Charts**:
   - Embedded Lightweight Charts v5 with Candlestick series and Volume histogram.
   - Interactive timeframe switching (1m, 5m, 15m, 1h, 1D, 1W, 1M).
   - Real-time tick bar updates streamed directly over WebSocket.
6. **Backend-Enforced RBAC & User Isolation**:
   - Roles: `TRADER` and `ADMIN`.
   - Role checks and data isolation are enforced directly in FastAPI dependencies—never trusting frontend role assertions.
7. **Deterministic Subsystem Telemetry**:
   - 6 automated FastAPI `/health` endpoints querying database connections, cache pings, runtime uptime, Upstox provider status, and trading engine readiness.

---

## 🛠 Tech Stack

### Frontend
- **Framework**: [Next.js](https://nextjs.org/) (App Router 14.2.15, React 18, TypeScript)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) with an original BullRun dark/light fintech design token system
- **Charts**: [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) (v5) & Recharts
- **Icons**: [Lucide React](https://lucide.dev/)
- **Streaming**: Native WebSocket client (`WS /api/v1/ws/market`) with automatic reconnect & exponential backoff
- **Data Management**: React Hook Form, Zod, TanStack React Query

### Backend
- **Framework**: [FastAPI](https://fastapi.tiangolo.com/) (Python 3.11+)
- **Validation**: [Pydantic v2](https://docs.pydantic.dev/) with `ConfigDict` and `pydantic-settings`
- **ORM & Database**: [SQLAlchemy 2.0](https://www.sqlalchemy.org/) (AsyncIO with `asyncpg`), [Alembic](https://alembic.sqlalchemy.org/) migrations
- **Caching & Limiting**: [Redis](https://redis.io/) (via `redis.asyncio` with in-memory resilient fallback)
- **Protobuf**: Google `protobuf>=4.25.0` for Upstox Feed V3 binary frame decoding
- **Authentication**: JWT (Access Token + Refresh Token architecture), [Passlib](https://passlib.readthedocs.io/) & [Bcrypt](https://pypi.org/project/bcrypt/)
- **Testing**: [pytest](https://docs.pytest.org/) (120 passed, 1 skipped integration test), `pytest-asyncio`, `httpx`, `aiosqlite`

---

## 🔑 Upstox Integration Setup & OAuth 2.0 Flow

TradeX / BullRun integrates with Upstox through the official OAuth 2.0 developer flow.

### 1. Create Developer App
1. Log in to the [Upstox Developer Portal](https://developer.upstox.com/).
2. Create a new app:
   - **App Name**: BullRun
   - **Redirect URL**: `http://localhost:8000/api/v1/upstox/auth/callback`
3. Copy your **API Key** (`UPSTOX_API_KEY`) and **API Secret** (`UPSTOX_API_SECRET`).

### 2. Configure Environment Variables
In `.env` (and `.env.example`):
```env
UPSTOX_API_KEY="your_api_key_here"
UPSTOX_API_SECRET="your_api_secret_here"
UPSTOX_REDIRECT_URI="http://localhost:8000/api/v1/upstox/auth/callback"
# Optional: Developer static token override (bypasses OAuth flow if provided)
UPSTOX_ACCESS_TOKEN=""
```

### 3. Daily Authorization Workflow
Upstox access tokens follow Indian market regulations and expire daily (at 03:30 AM IST).
1. Visit `http://localhost:8000/api/v1/upstox/auth/login` (or click **Authorize Upstox** in the UI).
2. Complete Upstox login and 2FA in the browser.
3. Upstox redirects back to `/api/v1/upstox/auth/callback` with an authorization code.
4. BullRun exchanges the code for an access token and automatically stores it in the `provider_credentials` database table.
5. Upstream Market Feed V3 WebSocket connects automatically in the background.

### 4. Re-authentication & Graceful Degradation
- If the token expires or is unconfigured, the UI displays a clear, neutral **"Market Data Unavailable - Connect Provider"** badge with a direct link to re-authenticate.
- Endpoints gracefully return `{ "status": "UNAVAILABLE" }` without breaking layouts or crashing the application.

---

## 📈 Market Data Architecture & Endpoints

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/v1/upstox/auth/login` | `GET` | Initiates OAuth 2.0 authorization redirect |
| `/api/v1/upstox/auth/callback` | `GET` | Handles authorization code and stores token |
| `/api/v1/upstox/auth/status` | `GET` | Returns connection state and token expiry |
| `/api/v1/upstox/auth/disconnect` | `POST` | Invalidates active Upstox session |
| `/api/v1/market/quote/{symbol}` | `GET` | Normalized quote (LTP, OHLC, 52W H/L, volume) |
| `/api/v1/market/quotes` | `GET` | Batch quotes for multiple symbols |
| `/api/v1/market/candles/{symbol}` | `GET` | Historical / intraday candles for TradingView charts |
| `/api/v1/market/instruments/search` | `GET` | Debounced instrument master search |
| `/api/v1/market/ticker` | `GET` | Headline indices (NIFTY 50, SENSEX, BANKNIFTY, etc.) |
| `WS /api/v1/ws/market` | `WebSocket` | Real-time price stream with multiplexed subscriptions |

---

## 💼 Virtual Paper Trading Engine

The paper trading engine operates with strict financial guardrails:

```
[User Action: Place Order]
           │
           ▼
[Pre-Trade Risk Checks]
 ├── Valid Order Type (MARKET / LIMIT / STOP / STOP_LIMIT)
 ├── Parameter Bounds (Quantity >= 1, Price > 0)
 ├── Margin Check (Wallet Balance >= Required Capital + Taxes)
 └── Holdings Check (On SELL: Available Holdings >= Order Quantity)
           │
           ▼
[Execution Routing]
 ├── MARKET Order ──► Immediate Fill at Current Market LTP
 └── LIMIT Order  ──► Margin Locked; Pending in Order Book until Tick Match
           │
           ▼
[Regulatory Charge Engine]
 ├── Brokerage: Min(₹20, 0.05% of turnover)
 ├── STT / CTT: 0.1% for delivery trades
 ├── Exchange Turnover: 0.00345% (NSE)
 ├── Stamp Duty: 0.015% (BUY only)
 ├── SEBI Charges: 0.0001%
 └── GST: 18% on (Brokerage + Turnover)
           │
           ▼
[Post-Trade Settlement]
 ├── Atomic Wallet Balance Debit / Credit (Decimal Precision)
 ├── Immutable Ledger Entry Written (TRADE_BUY, TRADE_SELL, CHARGES)
 ├── Holdings Recalculation (Weighted Average Cost Basis)
 └── WebSocket Notification Dispatched
```

---

## ⚡ Quick Start: Local Setup

### 1. Prerequisites
- **Java 21 (JDK 21)** & **Apache Maven 3.9+** (for `java-security-service` and `java-gui-client`)
- **PostgreSQL 15+** (or Neon PostgreSQL) / **MySQL 8.0** (schema script in `database/`)
- **Python 3.11+**
- **Node.js 18+ & npm**
- **Docker & Docker Compose** (optional, for local PostgreSQL & Redis)

### 2. Configure Environment Variables
Copy `.env.example` into `.env` (and for standalone Java runs, copy `java-security-service/.env.example` to `java-security-service/.env` or `java-security-service/db.properties`):
```bash
cp .env.example .env
cp java-security-service/.env.example java-security-service/.env
```

### 3. Start Database & Import Schema
```bash
# Option A: Start local PostgreSQL & Redis via Docker
docker compose up -d postgres redis

# Option B: Import PostgreSQL security_events schema directly
psql -U <your_db_username> -d <your_db_name> -f database/security_events_postgresql.sql

# Option C: Import standalone MySQL 8.0 reference schema
mysql -u <your_mysql_user> -p < database/bullrun_schema.sql
```

### 4. Run Backend & Migrations
```bash
cd backend

# 1. Activate virtual environment
.\.venv\Scripts\activate   # Windows
# source .venv/bin/activate # Linux/macOS

# 2. Run database migrations
alembic upgrade head

# 3. Start FastAPI development server
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive API documentation will be available at:
- **Swagger UI**: `http://localhost:8000/docs`
- **ReDoc**: `http://localhost:8000/redoc`

### 5. Run Frontend
```bash
cd frontend
npm install
npm run dev
```

The web application will be accessible at:
- **Trading Terminal**: `http://localhost:3000/dashboard`
- **Stock Detail & Live Chart**: `http://localhost:3000/stocks/RELIANCE`
- **Portfolio & Holdings**: `http://localhost:3000/portfolio`
- **Order Book**: `http://localhost:3000/orders`
- **Watchlists**: `http://localhost:3000/watchlist`
- **Subsystem Monitoring**: `http://localhost:3000/admin/monitoring`

---

## 🧪 Automated Testing

BullRun includes an automated test suite verifying Upstox integration, normalized market data, quote caching, candlestick parsing, paper trading orders (market buy/sell, limit margin locks, cancellations), wallet ledger audits, financial decimal precision, RBAC, and health check endpoints.

```bash
cd backend
.\.venv\Scripts\pytest -v
# Result: 120 passed, 1 skipped in backend test suite
```

Frontend Verification:
```bash
cd frontend
npm run typecheck && npm run build
# Result: 25/25 routes compiled with 0 TypeScript errors.
```

Java Microservice & Desktop GUI Verification:
```bash
# Run Java Security & Analytics Service tests (65 JUnit 5 tests)
cd java-security-service
mvn -B clean test

# Run JavaFX Desktop Client tests (4 JUnit 5 tests)
cd ../java-gui-client
mvn -B clean test
```

---

## 🏥 Health & Monitoring Endpoints

BullRun exposes standardized health endpoints for automated telemetry:

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/health` | `GET` | Aggregates DB, Redis, and subsystem states |
| `/health/database` | `GET` | Probes PostgreSQL connectivity (`SELECT 1`) |
| `/health/redis` | `GET` | Pings Redis cache and rate limiter |
| `/health/system` | `GET` | Runtime uptime, memory, and Python telemetry |
| `/health/market-data` | `GET` | Upstox provider configuration & token health |
| `/health/trading-engine` | `GET` | Paper execution engine readiness & risk check health |
| `/api/v1/admin/monitoring` | `GET` | Full telemetry probe for Admin dashboard |

---

## ☕ Java Microservice & Desktop GUI Terminal (Rubric Implementation)

BullRun integrates a dedicated high-performance **Java 21 Microservice** (`java-security-service`) and a standalone **JavaFX Desktop Trading Terminal** (`java-gui-client`), satisfying all requirements of the Java GUI and Java Web Evaluation Rubrics:

### 1. Architectural Highlights
- **Core OOP & Polymorphism**: Abstract base class [`AbstractPortfolioAnalyzer`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/analytics/AbstractPortfolioAnalyzer.java) utilizing Template Method pattern; runtime polymorphic strategies ([`RiskAnalyticsStrategy`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/analytics/RiskAnalyticsStrategy.java), [`PerformanceAnalyticsStrategy`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/analytics/PerformanceAnalyticsStrategy.java), [`DiversificationAnalyticsStrategy`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/analytics/DiversificationAnalyticsStrategy.java)) dispatched dynamically via [`AnalyticsExecutionService`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/analytics/AnalyticsExecutionService.java).
- **Collections & Generics**: Streams, `Collectors.groupingBy`, `BigDecimal` arithmetic with `RoundingMode.HALF_UP`, and generic response wrapper [`ApiResponse<T>`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/dto/ApiResponse.java).
- **Multithreading & Synchronization**: Bounded `ThreadPoolTaskExecutor` (core: 4, max: 16, queue: 100) running concurrent computations with `CompletableFuture.allOf()`; thread-safe metrics tracking via `ConcurrentHashMap` and `AtomicLong` in [`ConcurrentAnalyticsTracker`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/analytics/ConcurrentAnalyticsTracker.java).
- **Direct JDBC with PreparedStatement**: PostgreSQL JDBC driver, `try-with-resources`, parameterized SQL operations, and transaction integrity via [`SecurityEventJdbcDaoImpl`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/repository/jdbc/SecurityEventJdbcDaoImpl.java) and [`JdbcDemoController`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/controller/JdbcDemoController.java).
- **Jakarta HttpServlet Integration**: Dedicated servlet [`BullrunDemoServlet`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/servlet/BullrunDemoServlet.java) registered at `/demo/servlet/*` with embedded Tomcat container routing.
- **JavaFX Native Desktop Terminal**: Standalone desktop application [`BullrunGuiApp`](file:///a:/stock%20market%20platform/java-gui-client/src/main/java/com/bullrun/gui/BullrunGuiApp.java) with multi-tab dashboard, real-time analytics views, risk meters, direct JDBC test triggers, and SHA-256 verified CSV audit export.
- **Innovation Features (Tamper-Evident Export & Structured Tracing)**:
  - **SHA-256 Verified CSV Audit & Portfolio Exports**: [`AuditReportExportService`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/service/AuditReportExportService.java) exports RFC-4180 CSV reports with spreadsheet formula-injection sanitization (`=`, `+`, `-`, `@`) and cryptographic `X-Audit-Integrity-SHA256` / `X-Portfolio-Integrity-SHA256` verification headers.
  - **Request Correlation & SLF4J MDC Logging**: [`RequestCorrelationFilter`](file:///a:/stock%20market%20platform/java-security-service/src/main/java/com/bullrun/security/security/RequestCorrelationFilter.java) attaches `X-Request-Id` to every response and populates SLF4J `MDC` context with request latency metrics.

### 2. Environment Variables
Configure in `java-security-service/.env` or `java-security-service/db.properties` (see `.env.example` / `db.properties.example`):
```env
SERVER_PORT=8081
SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/bullrun
SPRING_DATASOURCE_USERNAME=your_db_username
SPRING_DATASOURCE_PASSWORD=your_db_password
JWT_SECRET=replace_with_a_strong_256_bit_random_secret_at_least_32_characters
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost:8000
```

### 3. Quick Run Commands

#### A. Run Java Security & Analytics Backend (Port 8081)
```bash
cd java-security-service
mvn spring-boot:run
```

#### B. Run Automated Java Test Suites
```bash
# Test java-security-service (65 tests: Security, RBAC, Validation, JDBC DAO, Servlet, OOP, Concurrency, CSV Export)
cd java-security-service
mvn -B clean test

# Test java-gui-client (4 tests: JavaFX Client, Async HTTP, CSV Export, Error Recovery)
cd ../java-gui-client
mvn -B clean test
```

#### C. Package & Launch JavaFX Desktop Client
```bash
cd java-gui-client
mvn -B clean package
mvn javafx:run
```

#### D. Verify Direct JDBC & Innovation CSV Export
```bash
# Create Security Event via direct JDBC PreparedStatement
curl -X POST http://localhost:8081/api/java/demo/jdbc/events \
  -H "Content-Type: application/json" \
  -d '{"eventType":"LOGIN_SUCCESS","endpoint":"/api/v1/auth/login","status":"SUCCESS","severity":"INFO"}'

# Query all Security Events via direct JDBC
curl http://localhost:8081/api/java/demo/jdbc/events

# Export SHA-256 verified CSV audit report (inspect X-Audit-Integrity-SHA256 header)
curl -i http://localhost:8081/api/java/demo/jdbc/events/export
```

#### E. Verify Jakarta HttpServlet (with HttpSession & X-Request-Id)
```bash
# Query BullrunDemoServlet health check (keep cookies to verify HttpSession visitCount increments)
curl -i -c cookies.txt -b cookies.txt http://localhost:8081/demo/servlet/health
```

### 4. Detailed Evaluation Documentation
- **Architecture & System Design**: [`docs/JAVA_RUBRIC_SYSTEM_DESIGN.md`](file:///a:/stock%20market%20platform/docs/JAVA_RUBRIC_SYSTEM_DESIGN.md) (Contains 4 Mermaid architecture and flow diagrams, database mapping, and security model).
- **Core Java Viva Guide**: [`docs/JAVA_VIVA_GUIDE.md`](file:///a:/stock%20market%20platform/docs/JAVA_VIVA_GUIDE.md) (Contains concept-to-file mapping, code proofs, and high-frequency viva Q&A).

---

## 🛡️ License

This project is proprietary and confidential. Developed for the BullRun institutional fintech platform.
