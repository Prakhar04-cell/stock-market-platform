"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { formatINR } from "@/lib/formatters";
import { MobileProfileSection } from "../mobile-profile-section";

export interface UserProfileData {
  id?: string;
  email: string;
  full_name?: string;
  phone?: string;
  pan_number?: string;
  kyc_status?: string;
  city?: string;
  mpin_configured?: boolean;
  two_factor_enabled?: boolean;
  notification_preferences?: Record<string, any>;
  trading_preferences?: Record<string, any>;
}

interface MobileProfileViewProps {
  user: UserProfileData;
  portfolioValue?: number;
  portfolioPnlPercent?: number;
  onLogout: () => void;
  onUpdateProfile?: (updated: { full_name?: string; phone?: string }) => Promise<void> | void;
  onChangePassword?: (payload: {
    current_password: string;
    new_password: string;
  }) => Promise<string | null>;
  onUpdatePreferences?: (patch: {
    two_factor_enabled?: boolean;
    notification_preferences?: Record<string, any>;
    trading_preferences?: Record<string, any>;
  }) => Promise<void> | void;
}

export function MobileProfileView({
  user,
  portfolioValue = 0,
  portfolioPnlPercent = 0,
  onLogout,
  onUpdateProfile,
  onChangePassword,
  onUpdatePreferences,
}: MobileProfileViewProps) {
  const [twoFactor, setTwoFactor] = useState(Boolean(user.two_factor_enabled));
  const [biometrics, setBiometrics] = useState(
    Boolean(user.trading_preferences?.biometric_login ?? true)
  );
  const [priceAlerts, setPriceAlerts] = useState(
    Boolean(user.notification_preferences?.price_triggers ?? true)
  );
  const [orderUpdates, setOrderUpdates] = useState(
    Boolean(user.notification_preferences?.order_execution ?? true)
  );
  const [newsletter, setNewsletter] = useState(
    Boolean(user.notification_preferences?.daily_digest ?? false)
  );

  const [defaultOrderType, setDefaultOrderType] = useState(
    user.trading_preferences?.default_order_type === "MARKET" ? "Market Order" : "Limit Order"
  );
  const [defaultSlippage, setDefaultSlippage] = useState(
    String(user.trading_preferences?.default_slippage || "0.5% (Recommended)")
  );

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(user.full_name || "");
  const [editPhone, setEditPhone] = useState(user.phone || "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileStatusMsg, setProfileStatusMsg] = useState<string | null>(null);

  // Change Password inline toggle
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [currPwd, setCurrPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [pwdStatusMsg, setPwdStatusMsg] = useState<string | null>(null);
  const [isUpdatingPwd, setIsUpdatingPwd] = useState(false);

  const [revokeConfirmOpen, setRevokeConfirmOpen] = useState(false);

  useEffect(() => {
    setEditName(user.full_name || "");
    setEditPhone(user.phone || "");
    setTwoFactor(Boolean(user.two_factor_enabled));
    setBiometrics(Boolean(user.trading_preferences?.biometric_login ?? true));
    setPriceAlerts(Boolean(user.notification_preferences?.price_triggers ?? true));
    setOrderUpdates(Boolean(user.notification_preferences?.order_execution ?? true));
    setNewsletter(Boolean(user.notification_preferences?.daily_digest ?? false));
    setDefaultOrderType(
      user.trading_preferences?.default_order_type === "MARKET" ? "Market Order" : "Limit Order"
    );
    if (user.trading_preferences?.default_slippage) {
      setDefaultSlippage(String(user.trading_preferences.default_slippage));
    }
  }, [user]);

  const displayName = user.full_name?.trim() || user.email?.split("@")[0] || "BullRun Trader";

  const initials = (() => {
    const parts = displayName.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return displayName.slice(0, 2).toUpperCase() || "TR";
  })();

  const browserDevice =
    typeof navigator !== "undefined"
      ? /Mobile|Android|iPhone/i.test(navigator.userAgent)
        ? "Mobile Web Browser"
        : "Desktop Web Browser"
      : "Web Session";

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setProfileStatusMsg(null);
    try {
      await onUpdateProfile?.({ full_name: editName, phone: editPhone });
      setProfileStatusMsg("Profile saved.");
      setIsEditing(false);
    } catch (err: any) {
      setProfileStatusMsg(err?.message || "Could not update profile.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePwdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currPwd || newPwd.length < 8) {
      setPwdStatusMsg("Enter current password and a new password of at least 8 characters.");
      return;
    }
    setIsUpdatingPwd(true);
    setPwdStatusMsg(null);
    try {
      const errMsg = await onChangePassword?.({
        current_password: currPwd,
        new_password: newPwd,
      });
      if (errMsg) {
        setPwdStatusMsg(errMsg);
      } else {
        setPwdStatusMsg("Password updated successfully.");
        setCurrPwd("");
        setNewPwd("");
        setShowPwdForm(false);
      }
    } finally {
      setIsUpdatingPwd(false);
    }
  };

  return (
    <div className="flex flex-col w-full pb-10">
      {/* 1. Profile Header Banner */}
      <div className="relative bg-surface-container-high px-space-md pt-space-xl pb-space-lg flex flex-col items-center text-center overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-secondary/5 pointer-events-none" />

        {/* Avatar with verified badge */}
        <div className="relative mb-space-sm">
          <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center text-on-primary shadow-md overflow-hidden text-headline-md font-bold">
            {initials}
          </div>
          <div
            className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-secondary text-on-secondary flex items-center justify-center ring-2 ring-surface shadow-sm"
            title="Verified Account"
          >
            <span
              className="material-symbols-outlined text-[14px]"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              check
            </span>
          </div>
        </div>

        {/* User Name & Email */}
        <h1 className="font-headline-md text-headline-md text-on-surface mb-0.5 font-semibold">
          {displayName}
        </h1>
        <p className="font-body-md text-body-md text-on-surface-variant mb-space-md">
          {user.email || "Not signed in"}
        </p>

        {/* KYC Status Pill */}
        <div className="inline-flex items-center gap-space-xs px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-md text-label-md shadow-sm">
          <span
            className="material-symbols-outlined text-[14px]"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            verified
          </span>
          {user.kyc_status === "VERIFIED" ? "Verified KYC • Paper Ledger" : "Paper Trading Account"}
        </div>
      </div>

      {/* 2. Main Content Container */}
      <div className="px-space-md py-space-md flex flex-col gap-space-lg max-w-2xl mx-auto w-full">
        {profileStatusMsg && (
          <div className="px-3 py-2 rounded-lg bg-surface-container text-body-sm text-on-surface flex items-center justify-between">
            <span>{profileStatusMsg}</span>
            <button
              type="button"
              onClick={() => setProfileStatusMsg(null)}
              className="text-primary font-medium ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-2 gap-space-sm">
          <div className="bg-surface-container p-space-md rounded-lg flex flex-col gap-1 shadow-sm">
            <span className="font-body-sm text-body-sm text-on-surface-variant">Portfolio Value</span>
            <span className="font-tabular-data-lg text-tabular-data-lg text-on-surface font-semibold">
              {formatINR(portfolioValue)}
            </span>
            <span
              className={`font-label-md text-label-md flex items-center gap-0.5 mt-1 font-semibold ${
                portfolioPnlPercent >= 0 ? "text-secondary" : "text-error"
              }`}
            >
              <span className="material-symbols-outlined text-[12px]">
                {portfolioPnlPercent >= 0 ? "trending_up" : "trending_down"}
              </span>{" "}
              {portfolioPnlPercent > 0 ? "+" : ""}
              {portfolioPnlPercent.toFixed(2)}% overall
            </span>
          </div>
          <div className="bg-surface-container p-space-md rounded-lg flex flex-col gap-1 shadow-sm">
            <span className="font-body-sm text-body-sm text-on-surface-variant">Account Tier</span>
            <span className="font-tabular-data-lg text-tabular-data-lg text-on-surface font-semibold">
              Paper Sandbox
            </span>
            <span className="font-label-md text-label-md text-primary flex items-center gap-0.5 mt-1 font-semibold">
              <span className="material-symbols-outlined text-[12px]">workspace_premium</span> Virtual ₹ Ledger
            </span>
          </div>
        </div>

        {/* 3. Personal Information Section */}
        <MobileProfileSection
          icon="badge"
          title="Personal Information"
          description="Manage your identity and contact details"
          actionText={isEditing ? "Cancel" : "Edit"}
          onActionClick={() => setIsEditing(!isEditing)}
        >
          {isEditing ? (
            <form onSubmit={handleSaveProfile} className="flex flex-col gap-3 pt-2">
              <div>
                <label className="text-body-sm text-on-surface-variant block mb-1">Full Legal Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface text-on-surface border border-outline-variant focus:outline-none focus:ring-1 focus:ring-primary text-body-md"
                />
              </div>
              <div>
                <label className="text-body-sm text-on-surface-variant block mb-1">Phone Number</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+91 ..."
                  className="w-full px-3 py-2 rounded-lg bg-surface text-on-surface border border-outline-variant focus:outline-none focus:ring-1 focus:ring-primary text-body-md"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="mt-1 py-2 px-4 rounded-lg bg-primary text-on-primary font-label-md text-body-sm shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                {isSavingProfile ? "Saving..." : "Save Changes"}
              </button>
            </form>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md pt-2">
              <div className="flex flex-col gap-1">
                <span className="font-body-sm text-body-sm text-on-surface-variant">Full Legal Name</span>
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  {displayName}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-body-sm text-body-sm text-on-surface-variant">Phone Number</span>
                <span className="font-tabular-data text-tabular-data text-on-surface font-medium">
                  {user.phone || "Not set"}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-body-sm text-body-sm text-on-surface-variant">PAN Status</span>
                <span className="font-tabular-data text-tabular-data text-on-surface font-medium">
                  {user.pan_number || "Virtual KYC Verified"}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="font-body-sm text-body-sm text-on-surface-variant">Tax Residency</span>
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  {user.city ? `${user.city}, India (IN)` : "India (IN)"}
                </span>
              </div>
            </div>
          )}
        </MobileProfileSection>

        {/* 4. Security & Password Section */}
        <MobileProfileSection
          icon="lock"
          title="Security & Password"
          description="Protect your account with 2FA and strong credentials"
        >
          <div className="flex flex-col gap-space-sm pt-2">
            <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  Change Password
                </span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Update your account password anytime
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPwdForm(!showPwdForm);
                  setPwdStatusMsg(null);
                }}
                className="px-4 py-2 rounded-lg bg-surface-variant text-on-surface font-label-md text-label-md hover:bg-surface-variant/80 transition-colors"
              >
                {showPwdForm ? "Cancel" : "Update"}
              </button>
            </div>

            {showPwdForm && (
              <form onSubmit={handlePwdSubmit} className="flex flex-col gap-2.5 py-2 border-b border-surface-container-high">
                <input
                  type="password"
                  value={currPwd}
                  onChange={(e) => setCurrPwd(e.target.value)}
                  placeholder="Current password"
                  className="w-full px-3 py-2 rounded-lg bg-surface text-on-surface border border-outline-variant text-body-sm"
                />
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="w-full px-3 py-2 rounded-lg bg-surface text-on-surface border border-outline-variant text-body-sm"
                />
                {pwdStatusMsg && (
                  <p className="text-body-sm text-primary font-medium">{pwdStatusMsg}</p>
                )}
                <button
                  type="submit"
                  disabled={isUpdatingPwd}
                  className="py-2 px-4 rounded-lg bg-primary text-on-primary text-label-md font-medium disabled:opacity-60"
                >
                  {isUpdatingPwd ? "Updating..." : "Save Password"}
                </button>
              </form>
            )}
            {!showPwdForm && pwdStatusMsg && (
              <p className="text-body-sm text-secondary font-medium">{pwdStatusMsg}</p>
            )}

            <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  Two-Factor Authentication (2FA)
                </span>
                <span className="font-body-sm text-body-sm text-secondary font-medium">
                  {twoFactor ? "MPIN / 2FA Enforced" : "Disabled"}
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={twoFactor}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setTwoFactor(checked);
                    onUpdatePreferences?.({ two_factor_enabled: checked });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
              </label>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  6-Digit Trading MPIN
                </span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  {user.mpin_configured ? "Configured for quick sign-in" : "Not configured yet"}
                </span>
              </div>
              <Link
                href="/set-up-mpin"
                className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary font-label-md text-label-md font-medium"
              >
                {user.mpin_configured ? "Change MPIN" : "Set MPIN"}
              </Link>
            </div>

            <div className="flex items-center justify-between py-2">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  Biometric Login
                </span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  FaceID / Fingerprint preference
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={biometrics}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setBiometrics(checked);
                    onUpdatePreferences?.({ trading_preferences: { biometric_login: checked } });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
              </label>
            </div>
          </div>
        </MobileProfileSection>

        {/* 5. Active Sessions Section */}
        <MobileProfileSection
          icon="devices"
          title="Active Sessions"
          description="Current authenticated trading session"
          actionText={revokeConfirmOpen ? "Cancel" : "Sign Out"}
          actionDanger={true}
          onActionClick={() => setRevokeConfirmOpen((prev) => !prev)}
        >
          <div className="flex flex-col gap-space-sm pt-2">
            {revokeConfirmOpen && (
              <div className="p-3 rounded-lg bg-error-container/30 border border-error/20 flex items-center justify-between gap-2 text-body-sm">
                <span className="text-on-surface">Sign out of your active session?</span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3 py-1 rounded-md bg-error text-on-error text-label-sm font-semibold"
                >
                  Confirm
                </button>
              </div>
            )}
            <div className="flex items-center justify-between p-3 rounded-lg bg-surface shadow-sm">
              <div className="flex items-center gap-space-md">
                <span className="material-symbols-outlined text-[24px] text-primary">
                  smartphone
                </span>
                <div className="flex flex-col">
                  <span className="font-body-md text-body-md text-on-surface font-medium flex items-center gap-2">
                    {browserDevice}{" "}
                    <span className="px-2 py-0.5 rounded text-[10px] bg-secondary-container text-on-secondary-container font-label-md">
                      Current
                    </span>
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    JWT Authenticated • Active now
                  </span>
                </div>
              </div>
            </div>
          </div>
        </MobileProfileSection>

        {/* 6. Notification Preferences Section */}
        <MobileProfileSection
          icon="notifications_active"
          title="Notification Preferences"
          description="Choose how and when you want to be alerted"
        >
          <div className="flex flex-col gap-space-sm pt-2">
            <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  Price Alerts &amp; Volatility
                </span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Instant alerts for watched assets
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={priceAlerts}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPriceAlerts(checked);
                    onUpdatePreferences?.({ notification_preferences: { price_triggers: checked } });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
              </label>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-surface-container-high">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  Order Execution Updates
                </span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Get notified when limit/market orders fill
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={orderUpdates}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setOrderUpdates(checked);
                    onUpdatePreferences?.({ notification_preferences: { order_execution: checked } });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
              </label>
            </div>

            <div className="flex items-center justify-between py-2">
              <div className="flex flex-col">
                <span className="font-body-md text-body-md text-on-surface font-medium">
                  Daily P&amp;L Digest
                </span>
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  End of day market summary digest
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={newsletter}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setNewsletter(checked);
                    onUpdatePreferences?.({ notification_preferences: { daily_digest: checked } });
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary" />
              </label>
            </div>
          </div>
        </MobileProfileSection>

        {/* 7. Trading Preferences Section */}
        <MobileProfileSection
          icon="candlestick_chart"
          title="Trading Preferences"
          description="Configure default execution parameters"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md pt-2">
            <div className="flex flex-col gap-1.5">
              <label className="font-body-sm text-body-sm text-on-surface-variant">
                Default Order Type
              </label>
              <select
                value={defaultOrderType}
                onChange={(e) => {
                  const val = e.target.value;
                  setDefaultOrderType(val);
                  onUpdatePreferences?.({
                    trading_preferences: {
                      default_order_type: val === "Market Order" ? "MARKET" : "LIMIT",
                    },
                  });
                }}
                className="px-3 py-2.5 rounded-lg bg-surface text-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary shadow-sm border border-outline-variant/30"
              >
                <option>Limit Order</option>
                <option>Market Order</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="font-body-sm text-body-sm text-on-surface-variant">
                Default Slippage Tolerance
              </label>
              <select
                value={defaultSlippage}
                onChange={(e) => {
                  const val = e.target.value;
                  setDefaultSlippage(val);
                  onUpdatePreferences?.({
                    trading_preferences: { default_slippage: val },
                  });
                }}
                className="px-3 py-2.5 rounded-lg bg-surface text-on-surface font-body-md focus:outline-none focus:ring-2 focus:ring-primary shadow-sm border border-outline-variant/30"
              >
                <option>0.5% (Recommended)</option>
                <option>0.1% (Strict)</option>
                <option>1.0% (Flexible)</option>
              </select>
            </div>
          </div>
        </MobileProfileSection>

        {/* 8. Logout Action */}
        <div className="pt-space-sm pb-space-lg flex flex-col items-center">
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-3.5 px-space-md rounded-lg bg-error-container text-on-error-container font-headline-sm text-headline-sm flex items-center justify-center gap-space-sm shadow-sm hover:opacity-90 active:scale-98 transition-all font-semibold"
          >
            <span className="material-symbols-outlined text-[20px]">logout</span>
            Secure Logout
          </button>
          <span className="font-body-sm text-body-sm text-on-surface-variant mt-3 select-none">
            BullRun Paper Terminal • Secure JWT Session
          </span>
        </div>
      </div>
    </div>
  );
}
