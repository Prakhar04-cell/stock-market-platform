import uuid
from datetime import timedelta
from typing import Any, Optional
from urllib.parse import urlencode
from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.exceptions import AuthenticationError, ResourceNotFoundError, TradeXException
from app.core.limiter import auth_rate_limiter, login_rate_limiter
from app.core.redis import get_redis
from app.core.security import create_access_token, create_refresh_token, decode_token, get_password_hash, verify_password
from app.core.database import get_db
from app.models.user import Profile, User
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    GoogleAuthRequest,
    GoogleAuthUrlResponse,
    MpinLoginRequest,
    MpinSetupRequest,
    ProfileResponse,
    ProfileUpdateRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
    Token,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.services.audit_service import record_audit_log
from app.services.auth_service import authenticate_user, register_user
from app.services.google_oauth_service import (
    authenticate_or_register_google_user,
    exchange_google_code,
    get_google_auth_url,
    verify_google_identity,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

# In-memory fallback set for single-use reset token nonces if Redis is unavailable
_consumed_reset_jtis: set[str] = set()


def _get_primary_role(user: User) -> str:
    role_names = [r.name for r in (user.roles or [])]
    if "ADMIN" in role_names:
        return "ADMIN"
    return role_names[0] if role_names else "TRADER"


def _build_user_response(user: User) -> UserResponse:
    profile_resp: Optional[ProfileResponse] = None
    if user.profile:
        prefs = dict(user.profile.preferences or {})
        profile_resp = ProfileResponse(
            user_id=user.profile.user_id,
            first_name=user.profile.first_name,
            last_name=user.profile.last_name,
            phone=user.profile.phone,
            avatar_url=user.profile.avatar_url,
            mpin_configured=bool(prefs.get("mpin_hash")),
            two_factor_enabled=bool(prefs.get("two_factor_enabled", False)),
            notification_preferences=dict(prefs.get("notification_preferences") or {}),
            trading_preferences=dict(prefs.get("trading_preferences") or {}),
        )
    return UserResponse(
        id=user.id,
        email=user.email,
        is_active=user.is_active,
        is_verified=user.is_verified,
        roles=[r.name for r in user.roles],
        profile=profile_resp,
        created_at=user.created_at,
    )


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED, summary="Register new user")
async def register(
    request: Request,
    user_in: UserRegister,
    db: AsyncSession = Depends(get_db),
    _limiter: None = Depends(auth_rate_limiter),
):
    """Register a new user, allocate initial paper trading balance, and return JWT tokens."""
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("User-Agent")

    user = await register_user(
        db=db,
        user_in=user_in,
        role_name="TRADER",
        ip_address=client_ip,
        user_agent=user_agent,
    )

    primary_role = _get_primary_role(user)
    access_token = create_access_token(subject=user.id, role=primary_role)
    refresh_token = create_refresh_token(subject=user.id)

    return Token(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=_build_user_response(user),
    )


@router.post("/login", response_model=Token, summary="User login with email and password")
async def login(
    request: Request,
    credentials: UserLogin,
    db: AsyncSession = Depends(get_db),
    _limiter: None = Depends(login_rate_limiter),
):
    """Authenticate user with email/password and issue JWT access and refresh tokens."""
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("User-Agent")

    user = await authenticate_user(
        db=db,
        email=credentials.email,
        password=credentials.password,
        ip_address=client_ip,
        user_agent=user_agent,
    )

    primary_role = _get_primary_role(user)
    access_token = create_access_token(subject=user.id, role=primary_role)
    refresh_token = create_refresh_token(subject=user.id)

    return Token(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=_build_user_response(user),
    )


@router.post("/refresh", response_model=Token, summary="Refresh access token")
async def refresh_token(
    payload_in: RefreshTokenRequest,
    db: AsyncSession = Depends(get_db),
):
    """Generate a new access token using a valid refresh token."""
    payload = decode_token(payload_in.refresh_token)
    if payload.get("type") != "refresh":
        raise AuthenticationError(message="Invalid token type. Refresh token required.")

    user_id = payload.get("sub")
    from app.services.auth_service import get_user_by_id
    user = await get_user_by_id(db, user_id)

    if not user.is_active:
        raise AuthenticationError(message="User account is deactivated.")

    primary_role = _get_primary_role(user)
    new_access_token = create_access_token(subject=user.id, role=primary_role)
    new_refresh_token = create_refresh_token(subject=user.id)

    return Token(
        access_token=new_access_token,
        refresh_token=new_refresh_token,
        token_type="bearer",
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=_build_user_response(user),
    )


@router.get("/me", response_model=UserResponse, summary="Get current authenticated user")
async def get_me(current_user: User = Depends(get_current_user)):
    """Retrieve details of the currently authenticated user."""
    return _build_user_response(current_user)


@router.put("/me", response_model=UserResponse, summary="Update current authenticated user profile and preferences")
async def update_me(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Persist profile edits and user trading/notification/security preferences."""
    stmt = select(Profile).where(Profile.user_id == current_user.id)
    profile = (await db.execute(stmt)).scalar_one_or_none()
    if not profile:
        profile = Profile(user_id=current_user.id, preferences={})
        db.add(profile)
        await db.flush()

    if payload.first_name is not None:
        profile.first_name = payload.first_name.strip() or None
    if payload.last_name is not None:
        profile.last_name = payload.last_name.strip() or None
    if payload.phone is not None:
        profile.phone = payload.phone.strip() or None

    prefs = dict(profile.preferences or {})
    if payload.two_factor_enabled is not None:
        prefs["two_factor_enabled"] = payload.two_factor_enabled
    if payload.notification_preferences is not None:
        existing_np = dict(prefs.get("notification_preferences") or {})
        existing_np.update(payload.notification_preferences)
        prefs["notification_preferences"] = existing_np
    if payload.trading_preferences is not None:
        existing_tp = dict(prefs.get("trading_preferences") or {})
        existing_tp.update(payload.trading_preferences)
        prefs["trading_preferences"] = existing_tp
    profile.preferences = prefs

    await record_audit_log(
        db=db,
        action="PROFILE_UPDATED",
        entity_type="user",
        user_id=current_user.id,
        entity_id=current_user.id,
    )
    await db.commit()
    from app.services.auth_service import get_user_by_id
    refreshed = await get_user_by_id(db, current_user.id)
    return _build_user_response(refreshed)


@router.post("/change-password", summary="Change password for authenticated user")
async def change_password(
    request: Request,
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Verify current password and update to a new hashed password."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise AuthenticationError(message="Current password is incorrect.")

    current_user.hashed_password = get_password_hash(payload.new_password)
    await record_audit_log(
        db=db,
        action="PASSWORD_CHANGED",
        entity_type="user",
        user_id=current_user.id,
        entity_id=current_user.id,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("User-Agent"),
    )
    await db.commit()
    return {"success": True, "message": "Password updated successfully."}


@router.post("/mpin/setup", summary="Configure 6-digit MPIN for authenticated user")
async def setup_mpin(
    request: Request,
    payload: MpinSetupRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Hash and persist a 6-digit MPIN inside the user's profile preferences."""
    pin = payload.mpin
    if len(set(pin)) == 1 or pin in ("123456", "654321", "012345", "543210"):
        raise TradeXException(
            code="WEAK_MPIN",
            message="Please choose a less predictable 6-digit MPIN.",
            status_code=400,
        )

    stmt = select(Profile).where(Profile.user_id == current_user.id)
    profile = (await db.execute(stmt)).scalar_one_or_none()
    if not profile:
        profile = Profile(user_id=current_user.id, preferences={})
        db.add(profile)
        await db.flush()

    prefs = dict(profile.preferences or {})
    prefs["mpin_hash"] = get_password_hash(pin)
    profile.preferences = prefs

    await record_audit_log(
        db=db,
        action="MPIN_CONFIGURED",
        entity_type="user",
        user_id=current_user.id,
        entity_id=current_user.id,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("User-Agent"),
    )
    await db.commit()
    return {"success": True, "message": "6-digit MPIN configured successfully."}


@router.post("/mpin/login", response_model=Token, summary="Sign in using email and 6-digit MPIN")
async def mpin_login(
    request: Request,
    payload: MpinLoginRequest,
    db: AsyncSession = Depends(get_db),
    _limiter: None = Depends(login_rate_limiter),
):
    """Authenticate an active user with their configured 6-digit MPIN."""
    from sqlalchemy.orm import selectinload

    stmt = (
        select(User)
        .where(func.lower(User.email) == payload.email.strip().lower())
        .options(selectinload(User.roles), selectinload(User.profile))
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if not user or not user.is_active:
        raise AuthenticationError(message="Invalid email or MPIN.")

    prefs = dict(user.profile.preferences or {}) if user.profile else {}
    mpin_hash = prefs.get("mpin_hash")
    if not mpin_hash or not verify_password(payload.mpin, mpin_hash):
        raise AuthenticationError(message="Invalid email or MPIN.")

    await record_audit_log(
        db=db,
        action="MPIN_LOGIN",
        entity_type="user",
        user_id=user.id,
        entity_id=user.id,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("User-Agent"),
    )
    await db.commit()

    primary_role = _get_primary_role(user)
    access_token = create_access_token(subject=user.id, role=primary_role)
    refresh_token = create_refresh_token(subject=user.id)
    return Token(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=_build_user_response(user),
    )


@router.post("/logout", summary="Logout current session")
async def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Record logout audit event."""
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("User-Agent")

    await record_audit_log(
        db=db,
        action="USER_LOGOUT",
        entity_type="user",
        user_id=current_user.id,
        entity_id=current_user.id,
        ip_address=client_ip,
        user_agent=user_agent,
    )
    await db.commit()
    return {"success": True, "message": "Logged out successfully"}


@router.post("/forgot-password", summary="Initiate password recovery")
async def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db),
    _limiter: None = Depends(auth_rate_limiter),
):
    """Initiate password recovery. Generates secure reset token."""
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("User-Agent")

    # Audit the attempt
    await record_audit_log(
        db=db,
        action="PASSWORD_RESET_REQUESTED",
        entity_type="user",
        new_values={"email": payload.email},
        ip_address=client_ip,
        user_agent=user_agent,
    )
    await db.commit()

    jti = str(uuid.uuid4())
    reset_token = create_access_token(
        subject=payload.email,
        role="PASSWORD_RESET",
        expires_delta=timedelta(minutes=15),
        extra_claims={"purpose": "password_reset", "type": "password_reset", "jti": jti},
    )
    response_body: dict[str, Any] = {
        "success": True,
        "message": "Password reset instructions sent to email.",
    }
    if settings.ENVIRONMENT.lower() != "production":
        response_body["reset_token"] = reset_token
    return response_body


@router.post("/reset-password", summary="Reset password using recovery token")
async def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
    _limiter: None = Depends(auth_rate_limiter),
):
    """Reset user password using token."""
    claims = decode_token(payload.token.strip())
    if claims.get("purpose") != "password_reset":
        raise AuthenticationError(message="Invalid token for password reset.")

    jti = claims.get("jti")
    if jti:
        redis = await get_redis()
        already_used = False
        if redis:
            try:
                if await redis.get(f"pwd_reset_used:{jti}"):
                    already_used = True
            except Exception:
                pass
        if jti in _consumed_reset_jtis:
            already_used = True
        if already_used:
            raise AuthenticationError(message="Password reset token has already been used.")

    email = str(claims.get("sub", "")).strip().lower()
    stmt = select(User).where(func.lower(User.email) == email)
    user = (await db.execute(stmt)).scalar_one_or_none()
    if not user:
        raise ResourceNotFoundError(resource="User", identifier=email)
    if not user.is_active:
        raise AuthenticationError(message="User account is deactivated.")

    user.hashed_password = get_password_hash(payload.new_password)
    if jti:
        _consumed_reset_jtis.add(jti)
        redis = await get_redis()
        if redis:
            try:
                await redis.set(f"pwd_reset_used:{jti}", "1", ex=900)
            except Exception:
                pass
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("User-Agent")

    await record_audit_log(
        db=db,
        action="PASSWORD_RESET_COMPLETED",
        entity_type="user",
        user_id=user.id,
        entity_id=user.id,
        ip_address=client_ip,
        user_agent=user_agent,
    )
    await db.commit()
    return {"success": True, "message": "Password has been successfully updated."}


@router.get("/google/url", response_model=GoogleAuthUrlResponse, summary="Get Google OAuth authorization URL")
async def google_auth_url(
    redirect_uri: Optional[str] = None,
    state: Optional[str] = None,
):
    """
    Generate and return a Google OAuth 2.0 authorization URL with anti-CSRF state token.
    Uses standard scopes (openid, email, profile).
    """
    url, generated_state = get_google_auth_url(redirect_uri=redirect_uri, state=state)
    configured = bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)
    return GoogleAuthUrlResponse(url=url, state=generated_state, configured=configured)


@router.post("/google", response_model=Token, summary="Authenticate via Google OAuth")
async def google_auth(
    request: Request,
    payload: GoogleAuthRequest,
    db: AsyncSession = Depends(get_db),
    _limiter: None = Depends(login_rate_limiter),
):
    """
    Authenticate user via Google OAuth 2.0.
    Accepts either an authorization code (exchanged securely on backend) or a direct verified Google ID token.
    Creates new BullRun user with ₹1,00,000 paper trading wallet or safely links to existing account.
    """
    client_ip = request.client.host if request.client else None
    user_agent = request.headers.get("User-Agent")

    if payload.code:
        token_data = await exchange_google_code(code=payload.code, redirect_uri=payload.redirect_uri)
        google_user_info = await verify_google_identity(
            id_token=token_data.get("id_token"),
            access_token=token_data.get("access_token"),
        )
    elif payload.id_token:
        google_user_info = await verify_google_identity(id_token=payload.id_token)
    else:
        raise AuthenticationError(message="Either authorization code or Google ID token is required.")

    user = await authenticate_or_register_google_user(
        db=db,
        google_info=google_user_info,
        ip_address=client_ip,
        user_agent=user_agent,
    )

    primary_role = _get_primary_role(user)
    access_token = create_access_token(subject=user.id, role=primary_role)
    refresh_token = create_refresh_token(subject=user.id)

    return Token(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=_build_user_response(user),
    )


@router.get("/google/callback", summary="Direct browser callback handler for Google OAuth")
async def google_callback(
    request: Request,
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
):
    """
    Handles Google redirect when Google directly calls the backend URL.
    Redirects user to the frontend callback handler.
    """
    frontend_base = settings.FRONTEND_URL.rstrip("/")
    if error:
        return RedirectResponse(url=f"{frontend_base}/login?{urlencode({'oauth_error': error})}")
    if not code:
        return RedirectResponse(url=f"{frontend_base}/login?oauth_error=missing_code")

    params = {"code": code}
    if state:
        params["state"] = state
    return RedirectResponse(url=f"{frontend_base}/auth/callback/google?{urlencode(params)}")

