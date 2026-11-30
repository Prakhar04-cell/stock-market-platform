from decimal import Decimal
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.market import Stock
from app.models.system import Notification
from app.models.trading import Holding
from app.models.user import User
from app.models.wallet import Wallet
from app.services.market_data.normalizer import normalize_upstox_quote
from app.services.market_data.quote_service import quote_service


@pytest.mark.asyncio
async def test_profile_update_change_password_and_mpin_flow(
    client: AsyncClient,
    test_trader: User,
    trader_auth_headers: dict,
):
    # 1. Update profile & preferences via PUT /api/v1/auth/me
    upd_res = await client.put(
        "/api/v1/auth/me",
        json={
            "first_name": "Arjun",
            "last_name": "Mehta",
            "phone": "+919876543210",
            "two_factor_enabled": True,
            "notification_preferences": {"order_execution": False, "security_alerts": True},
            "trading_preferences": {"default_product": "MIS"},
        },
        headers=trader_auth_headers,
    )
    assert upd_res.status_code == 200
    profile = upd_res.json()["profile"]
    assert profile["first_name"] == "Arjun"
    assert profile["last_name"] == "Mehta"
    assert profile["phone"] == "+919876543210"
    assert profile["two_factor_enabled"] is True
    assert profile["notification_preferences"]["order_execution"] is False
    assert profile["trading_preferences"]["default_product"] == "MIS"

    # 2. Configure 6-digit MPIN and sign in with it
    mpin_setup_res = await client.post(
        "/api/v1/auth/mpin/setup",
        json={"mpin": "482913"},
        headers=trader_auth_headers,
    )
    assert mpin_setup_res.status_code == 200
    assert mpin_setup_res.json()["success"] is True

    me_res = await client.get("/api/v1/auth/me", headers=trader_auth_headers)
    assert me_res.status_code == 200
    assert me_res.json()["profile"]["mpin_configured"] is True

    mpin_login_res = await client.post(
        "/api/v1/auth/mpin/login",
        json={"email": test_trader.email, "mpin": "482913"},
    )
    assert mpin_login_res.status_code == 200
    assert "access_token" in mpin_login_res.json()

    wrong_mpin_res = await client.post(
        "/api/v1/auth/mpin/login",
        json={"email": test_trader.email, "mpin": "000000"},
    )
    assert wrong_mpin_res.status_code == 401

    # 3. Change password and verify new credentials work
    chg_res = await client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "TraderPass123!", "new_password": "NewTraderPass456!"},
        headers=trader_auth_headers,
    )
    assert chg_res.status_code == 200

    relogin_res = await client.post(
        "/api/v1/auth/login",
        json={"email": test_trader.email, "password": "NewTraderPass456!"},
    )
    assert relogin_res.status_code == 200


@pytest.mark.asyncio
async def test_wallet_add_funds_order_modify_and_square_off_all(
    client: AsyncClient,
    db_session: AsyncSession,
    test_trader: User,
    trader_auth_headers: dict,
):
    raw_quote = {
        "last_price": 2500.0,
        "ohlc": {"open": 2480.0, "high": 2520.0, "low": 2470.0, "close": 2490.0},
        "cp": 2450.0,
        "volume": 125000,
    }
    q = normalize_upstox_quote("NSE_EQ|INE002A01018", raw_quote, symbol_override="RELIANCE")
    await quote_service.cache_quote(q)

    # 1. Add virtual funds
    funds_res = await client.post(
        "/api/v1/wallet/add-funds",
        json={"amount": 25000},
        headers=trader_auth_headers,
    )
    assert funds_res.status_code == 200
    assert Decimal(str(funds_res.json()["balance"])) == Decimal("125000.0000")

    # 2. Place OPEN limit order away from LTP and modify it via PATCH /api/v1/orders/{id}
    stock = (await db_session.execute(select(Stock).where(Stock.symbol == "RELIANCE"))).scalar_one()
    limit_res = await client.post(
        "/api/v1/orders",
        json={
            "stock_id": stock.id,
            "order_type": "LIMIT",
            "side": "BUY",
            "quantity": 2,
            "price": 2000.0,
        },
        headers=trader_auth_headers,
    )
    assert limit_res.status_code == 201
    limit_order = limit_res.json()
    assert limit_order["status"] == "OPEN"

    patch_res = await client.patch(
        f"/api/v1/orders/{limit_order['id']}",
        json={"quantity": 3, "price": 2100.0},
        headers=trader_auth_headers,
    )
    assert patch_res.status_code == 200
    patched = patch_res.json()
    assert Decimal(str(patched["quantity"])) == Decimal("3.0000")
    assert Decimal(str(patched["price"])) == Decimal("2100.0000")

    # Cancel remaining open order to release locked funds cleanly
    cancel_res = await client.delete(f"/api/v1/orders/{limit_order['id']}", headers=trader_auth_headers)
    assert cancel_res.status_code == 200

    # 3. Buy 2 shares at market, then square off all positions
    buy_res = await client.post(
        "/api/v1/orders",
        json={"stock_id": "RELIANCE", "order_type": "MARKET", "side": "BUY", "quantity": 2},
        headers=trader_auth_headers,
    )
    assert buy_res.status_code == 201

    sq_res = await client.post("/api/v1/positions/square-off-all", headers=trader_auth_headers)
    assert sq_res.status_code == 200
    sq_data = sq_res.json()
    assert sq_data["success"] is True
    assert len(sq_data["squared_off"]) == 1
    assert sq_data["squared_off"][0]["symbol"] == "RELIANCE"
    assert sq_data["squared_off"][0]["quantity"] == 2.0

    holding = (
        await db_session.execute(
            select(Holding).where(Holding.user_id == test_trader.id, Holding.stock_id == stock.id)
        )
    ).scalar_one_or_none()
    assert holding is None or holding.quantity == Decimal("0.0000")


@pytest.mark.asyncio
async def test_notifications_mark_all_and_delete(
    client: AsyncClient,
    db_session: AsyncSession,
    test_trader: User,
    trader_auth_headers: dict,
):
    n1 = Notification(user_id=test_trader.id, title="Order Executed", message="Bought 1 RELIANCE", notification_type="SUCCESS")
    n2 = Notification(user_id=test_trader.id, title="Price Alert", message="TCS above 3900", notification_type="INFO")
    db_session.add_all([n1, n2])
    await db_session.commit()
    await db_session.refresh(n1)

    list_res = await client.get("/api/v1/notifications", headers=trader_auth_headers)
    assert list_res.status_code == 200
    assert list_res.json()["unread_count"] == 2

    mark_res = await client.post("/api/v1/notifications/mark-all-read", headers=trader_auth_headers)
    assert mark_res.status_code == 200

    del_res = await client.delete(f"/api/v1/notifications/{n1.id}", headers=trader_auth_headers)
    assert del_res.status_code == 200
    assert del_res.json()["success"] is True

    after_res = await client.get("/api/v1/notifications", headers=trader_auth_headers)
    assert after_res.status_code == 200
    assert len(after_res.json()["notifications"]) == 1
    assert after_res.json()["unread_count"] == 0


@pytest.mark.asyncio
async def test_watchlist_quote_enrichment_and_item_delete_by_stock_id(
    client: AsyncClient,
    db_session: AsyncSession,
    trader_auth_headers: dict,
):
    q = normalize_upstox_quote(
        "NSE_EQ|INE002A01018",
        {"last_price": 2550.0, "cp": 2500.0, "volume": 90000},
        symbol_override="RELIANCE",
    )
    await quote_service.cache_quote(q)

    stock = (await db_session.execute(select(Stock).where(Stock.symbol == "RELIANCE"))).scalar_one()

    wl_res = await client.post("/api/v1/watchlists", json={"name": "Tech & Energy"}, headers=trader_auth_headers)
    assert wl_res.status_code == 201
    wl_id = wl_res.json()["id"]

    add_res = await client.post(
        f"/api/v1/watchlists/{wl_id}/items",
        json={"stock_id": stock.id},
        headers=trader_auth_headers,
    )
    assert add_res.status_code == 200

    get_res = await client.get("/api/v1/watchlists", headers=trader_auth_headers)
    assert get_res.status_code == 200
    wls = get_res.json()
    target = next(w for w in wls if w["id"] == wl_id)
    assert len(target["items"]) == 1
    assert float(target["items"][0]["stock"]["ltp"]) == 2550.0

    del_res = await client.delete(
        f"/api/v1/watchlists/{wl_id}/items/{stock.id}",
        headers=trader_auth_headers,
    )
    assert del_res.status_code == 200
