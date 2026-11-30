from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.system import Notification
from app.models.user import User
from app.models.wallet import LedgerEntry, Wallet
from app.schemas.wallet import AddFundsRequest, LedgerEntryResponse, WalletResponse, WalletSummaryResponse
from app.services.audit_service import record_audit_log
from app.services.wallet_service import create_user_wallet, get_wallet_summary

router = APIRouter(prefix="/wallet", tags=["Wallet & Ledger"])


@router.get("", response_model=WalletResponse, summary="Get trader virtual paper wallet")
async def get_my_wallet(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve the paper-trading wallet for the authenticated trader."""
    summary = await get_wallet_summary(db, current_user.id)
    return WalletResponse(**summary)


@router.post("/add-funds", response_model=WalletResponse, summary="Add virtual paper funds")
async def add_virtual_funds(
    payload: AddFundsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Credits virtual paper trading funds to the trader's sandbox wallet with immutable ledger audit."""
    w_stmt = select(Wallet).where(Wallet.user_id == current_user.id)
    wallet = (await db.execute(w_stmt)).scalar_one_or_none()
    if not wallet:
        wallet = await create_user_wallet(db, current_user.id)

    wallet.balance += payload.amount
    db.add(
        LedgerEntry(
            wallet_id=wallet.id,
            transaction_type="DEPOSIT",
            amount=payload.amount,
            balance_after=wallet.balance,
            reference_id="VIRTUAL_TOPUP",
            description=f"Virtual paper capital top-up (+{wallet.currency} {payload.amount:,.2f})",
        )
    )
    db.add(
        Notification(
            user_id=current_user.id,
            title="Virtual Funds Credited",
            message=f"Added {wallet.currency} {payload.amount:,.2f} virtual capital to your paper wallet.",
            notification_type="SUCCESS",
        )
    )
    await record_audit_log(
        db=db,
        action="VIRTUAL_FUNDS_ADDED",
        entity_type="wallet",
        user_id=current_user.id,
        entity_id=wallet.id,
        new_values={"amount": str(payload.amount)},
    )
    await db.commit()
    summary = await get_wallet_summary(db, current_user.id)
    return WalletResponse(**summary)


@router.get("/summary", response_model=WalletSummaryResponse, summary="Get wallet summary with recent ledger")
async def get_my_wallet_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve wallet overview and recent ledger transactions."""
    summary = await get_wallet_summary(db, current_user.id)
    wallet_resp = WalletResponse(**summary)

    # Fetch recent ledger entries
    stmt = (
        select(LedgerEntry)
        .where(LedgerEntry.wallet_id == wallet_resp.id)
        .order_by(desc(LedgerEntry.created_at))
        .limit(20)
    )
    res = await db.execute(stmt)
    entries = res.scalars().all()

    return WalletSummaryResponse(
        wallet=wallet_resp,
        recent_ledger=[LedgerEntryResponse.model_validate(e) for e in entries],
    )


@router.get("/ledger", response_model=List[LedgerEntryResponse], summary="Get full audit ledger entries")
async def get_my_ledger(
    limit: int = 50,
    offset: int = 0,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve paginated ledger transaction history for user's wallet."""
    # Find wallet
    w_stmt = select(Wallet).where(Wallet.user_id == current_user.id)
    wallet = (await db.execute(w_stmt)).scalar_one_or_none()
    if not wallet:
        return []

    stmt = (
        select(LedgerEntry)
        .where(LedgerEntry.wallet_id == wallet.id)
        .order_by(desc(LedgerEntry.created_at))
        .offset(offset)
        .limit(limit)
    )
    res = await db.execute(stmt)
    entries = res.scalars().all()
    return [LedgerEntryResponse.model_validate(e) for e in entries]
