import logging
from decimal import Decimal
from typing import Any, Dict, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.trading import Holding, Order, OrderExecution
from app.models.wallet import Wallet
from app.services.market_data.quote_service import quote_service
from app.services.market_data.upstox_provider import upstox_provider

logger = logging.getLogger("tradex.portfolio")


class PortfolioService:
    """
    Authoritative real-time portfolio, positions, and P&L calculation service.
    Uses Python Decimal throughout to guarantee financial rounding precision.
    """

    async def get_portfolio_summary(self, user_id: str, db: AsyncSession) -> Dict[str, Any]:
        """
        Calculates user portfolio values with live quotes:
        - Available Cash
        - Invested Value
        - Current Portfolio Value
        - Unrealized P&L
        - Realized P&L
        - Total P&L
        - Itemized Holdings / Positions
        """
        # 1. Fetch virtual wallet
        w_stmt = select(Wallet).where(Wallet.user_id == user_id)
        wallet = (await db.execute(w_stmt)).scalar_one_or_none()
        cash_balance = (wallet.balance - wallet.locked_balance) if wallet else Decimal("0.0000")
        total_balance = wallet.balance if wallet else Decimal("0.0000")

        # 2. Fetch user active holdings
        h_stmt = (
            select(Holding)
            .where(Holding.user_id == user_id, Holding.quantity > Decimal("0"))
            .options(selectinload(Holding.stock))
        )
        holdings = (await db.execute(h_stmt)).scalars().all()

        symbols = [h.stock.symbol for h in holdings if h.stock]
        quotes_map = await quote_service.get_quotes(symbols) if symbols else {}

        total_invested = Decimal("0.0000")
        invested_for_quoted = Decimal("0.0000")
        total_current_value = Decimal("0.0000")
        holdings_list: List[Dict[str, Any]] = []

        for h in holdings:
            symbol = h.stock.symbol if h.stock else "UNKNOWN"
            stock_name = h.stock.name if h.stock else symbol
            sector = h.stock.sector if h.stock else None
            qty = h.quantity
            avg_price = h.average_buy_price
            invested = qty * avg_price
            total_invested += invested

            quote = quotes_map.get(symbol) or quotes_map.get(symbol.upper())
            current_price: Optional[Decimal] = quote.ltp if quote and quote.ltp > Decimal("0") else None

            if current_price is not None:
                current_val = qty * current_price
                unrealized_pnl = current_val - invested
                pnl_pct = (unrealized_pnl / invested * Decimal("100")) if invested > 0 else Decimal("0.0000")
                total_current_value += current_val
                invested_for_quoted += invested
                status = quote.status if quote else "LIVE"
            else:
                current_val = None
                unrealized_pnl = None
                pnl_pct = None
                status = "UNAVAILABLE"

            holdings_list.append({
                "id": h.id,
                "stock_id": h.stock_id,
                "symbol": symbol,
                "name": stock_name,
                "sector": sector,
                "quantity": qty,
                "average_buy_price": avg_price,
                "invested_value": invested,
                "current_price": current_price,
                "current_value": current_val,
                "unrealized_pnl": unrealized_pnl,
                "pnl_percent": round(pnl_pct, 2) if pnl_pct is not None else None,
                "day_change": quote.change if quote else None,
                "day_change_percent": quote.change_percent if quote else None,
                "status": status,
            })

        # Calculate realized P&L accurately using weighted-average cost basis across FILLED orders
        filled_orders_stmt = (
            select(Order)
            .where(Order.user_id == user_id, Order.status == "FILLED")
            .options(selectinload(Order.executions))
            .order_by(Order.created_at.asc())
        )
        filled_orders = (await db.execute(filled_orders_stmt)).scalars().all()
        realized_pnl = Decimal("0.0000")
        cost_tracker: Dict[str, Dict[str, Decimal]] = {}
        for ord_obj in filled_orders:
            tracker = cost_tracker.setdefault(
                ord_obj.stock_id,
                {"qty": Decimal("0.0000"), "avg_cost": Decimal("0.0000")},
            )
            for ex in sorted(ord_obj.executions, key=lambda x: x.executed_at):
                if ord_obj.side == "BUY":
                    total_cost = (tracker["qty"] * tracker["avg_cost"]) + (ex.executed_quantity * ex.execution_price)
                    tracker["qty"] += ex.executed_quantity
                    if tracker["qty"] > Decimal("0"):
                        tracker["avg_cost"] = total_cost / tracker["qty"]
                elif ord_obj.side == "SELL":
                    realized_pnl += ((ex.execution_price - tracker["avg_cost"]) * ex.executed_quantity) - ex.trade_charges
                    tracker["qty"] = max(Decimal("0.0000"), tracker["qty"] - ex.executed_quantity)

        unrealized_total = (total_current_value - invested_for_quoted) if invested_for_quoted > 0 else Decimal("0.0000")
        total_pnl = unrealized_total + realized_pnl
        portfolio_total_value = total_balance + total_current_value

        return {
            "portfolio_value": portfolio_total_value,
            "available_cash": cash_balance,
            "invested_value": total_invested,
            "current_market_value": total_current_value,
            "unrealized_pnl": unrealized_total,
            "realized_pnl": realized_pnl,
            "total_pnl": total_pnl,
            "provider_status": "healthy" if upstox_provider.is_token_valid else ("authentication_required" if upstox_provider.is_configured else "not_configured"),
            "holdings": holdings_list,
        }


portfolio_service = PortfolioService()
