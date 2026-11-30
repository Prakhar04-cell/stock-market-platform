"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest, clearAuthTokens } from "@/lib/api-client";
import { MobileProfileView } from "@/components/mobile";
import { clearPositionsCache } from "@/lib/positions-service";

interface BackendUserMe {
  id: string;
  email: string;
  roles?: string[];
  is_active?: boolean;
  is_verified?: boolean;
  profile?: {
    user_id?: string;
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    avatar_url?: string | null;
    mpin_configured?: boolean;
    two_factor_enabled?: boolean;
    notification_preferences?: Record<string, any>;
    trading_preferences?: Record<string, any>;
  } | null;
}

interface BankAccountItem {
  id: string;
  bankName: string;
  last4: string;
  isPrimary: boolean;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: string;
  is_verified: boolean;
  kyc_status: string;
  pan_number?: string;
  city: string;
  mpin_configured: boolean;
  two_factor_enabled: boolean;
  notification_preferences: Record<string, any>;
  trading_preferences: Record<string, any>;
}

const DEFAULT_BANKS: BankAccountItem[] = [
  { id: "bank-hdfc", bankName: "HDFC Bank", last4: "4821", isPrimary: true },
  { id: "bank-icici", bankName: "ICICI Bank", last4: "9012", isPrimary: false },
];

export default function ProfilePage() {
  const router = useRouter();

  const [user, setUser] = useState<UserProfile>({
    id: "",
    email: "",
    full_name: "Trader",
    phone: "",
    role: "TRADER",
    is_verified: true,
    kyc_status: "VERIFIED",
    pan_number: "",
    city: "India",
    mpin_configured: false,
    two_factor_enabled: false,
    notification_preferences: {},
    trading_preferences: {},
  });
  const [portfolioValue, setPortfolioValue] = useState<number>(0);
  const [portfolioPnlPercent, setPortfolioPnlPercent] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    "personal" | "account" | "security" | "notifications" | "trading"
  >("personal");

  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Add Bank & Address Modals
  const [addBankOpen, setAddBankOpen] = useState(false);
  const [newBankName, setNewBankName] = useState("");
  const [newBankLast4, setNewBankLast4] = useState("");
  const [bankAccounts, setBankAccounts] = useState<BankAccountItem[]>(DEFAULT_BANKS);

  const [editAddressOpen, setEditAddressOpen] = useState(false);
  const [addressLine, setAddressLine] = useState(
    "Flat 402, Sterling Towers, Linking Road, Bandra West"
  );
  const [cityStatePin, setCityStatePin] = useState("Mumbai, Maharashtra - 400050, India");

  // Password update form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Notification channel preferences
  const [notifPrefs, setNotifPrefs] = useState({
    email_reports: true,
    sms_margin_alerts: true,
    execution_popups: true,
    price_triggers: true,
    order_execution: true,
    daily_digest: false,
  });

  // Trading & security preferences state
  const [defaultProduct, setDefaultProduct] = useState<"CNC" | "MIS">("CNC");
  const [defaultOrder, setDefaultOrder] = useState<"MARKET" | "LIMIT">("LIMIT");
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);

  const applyBackendUser = useCallback((data: BackendUserMe) => {
    const firstName = data.profile?.first_name?.trim() || "";
    const lastName = data.profile?.last_name?.trim() || "";
    const fullName =
      [firstName, lastName].filter(Boolean).join(" ").trim() ||
      data.email?.split("@")[0] ||
      "Trader";
    const roles = Array.isArray(data.roles) ? data.roles : [];
    const primaryRole = roles.includes("ADMIN") ? "ADMIN" : roles[0] || "TRADER";
    const np = data.profile?.notification_preferences || {};
    const tp = data.profile?.trading_preferences || {};

    setUser({
      id: data.id || "",
      email: data.email || "",
      full_name: fullName,
      phone: data.profile?.phone || "",
      role: primaryRole,
      is_verified: data.is_verified ?? true,
      kyc_status: data.is_verified ? "VERIFIED" : "PENDING",
      pan_number: tp.pan_number ? String(tp.pan_number) : "",
      city: tp.address_city ? String(tp.address_city) : "India",
      mpin_configured: Boolean(data.profile?.mpin_configured),
      two_factor_enabled: Boolean(data.profile?.two_factor_enabled),
      notification_preferences: np,
      trading_preferences: tp,
    });

    setNameInput(fullName);
    setPhoneInput(data.profile?.phone || "");
    setTwoFactorEnabled(Boolean(data.profile?.two_factor_enabled));
    setNotifPrefs({
      email_reports: np.email_reports ?? true,
      sms_margin_alerts: np.sms_margin_alerts ?? true,
      execution_popups: np.execution_popups ?? true,
      price_triggers: np.price_triggers ?? true,
      order_execution: np.order_execution ?? true,
      daily_digest: np.daily_digest ?? false,
    });
    setDefaultProduct(tp.default_product === "MIS" ? "MIS" : "CNC");
    setDefaultOrder(tp.default_order_type === "MARKET" ? "MARKET" : "LIMIT");
    if (Array.isArray(tp.bank_accounts) && tp.bank_accounts.length > 0) {
      setBankAccounts(tp.bank_accounts);
    }
    if (tp.address_line1) {
      setAddressLine(String(tp.address_line1));
    }
    if (tp.address_city_pin) {
      setCityStatePin(String(tp.address_city_pin));
    }
  }, []);

  // Load user profile
  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    try {
      const [meRes, portRes] = await Promise.allSettled([
        apiRequest<BackendUserMe>("/api/v1/auth/me"),
        apiRequest<{
          current_portfolio_value?: number | string;
          total_invested_value?: number | string;
          total_unrealized_pnl?: number | string;
        }>("/api/v1/portfolio"),
      ]);

      if (meRes.status === "fulfilled" && meRes.value) {
        applyBackendUser(meRes.value);
      }
      if (portRes.status === "fulfilled" && portRes.value) {
        const val = Number(portRes.value.current_portfolio_value || 0);
        const inv = Number(portRes.value.total_invested_value || 0);
        const pnl = Number(portRes.value.total_unrealized_pnl || 0);
        setPortfolioValue(val);
        setPortfolioPnlPercent(inv > 0 ? (pnl / inv) * 100 : 0);
      }
    } catch {
      // Unauthenticated or network error handled by apiRequest / layout
    } finally {
      setIsLoading(false);
    }
  }, [applyBackendUser]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const splitFullName = (rawName: string) => {
    const parts = rawName.trim().split(/\s+/).filter(Boolean);
    const first_name = parts[0] || "";
    const last_name = parts.slice(1).join(" ");
    return { first_name, last_name };
  };

  const persistProfileFields = async (payload: {
    full_name?: string;
    phone?: string;
    two_factor_enabled?: boolean;
    notification_preferences?: Record<string, any>;
    trading_preferences?: Record<string, any>;
  }) => {
    const body: Record<string, any> = {};
    if (payload.full_name !== undefined) {
      const { first_name, last_name } = splitFullName(payload.full_name);
      body.first_name = first_name;
      body.last_name = last_name;
    }
    if (payload.phone !== undefined) {
      body.phone = payload.phone;
    }
    if (payload.two_factor_enabled !== undefined) {
      body.two_factor_enabled = payload.two_factor_enabled;
    }
    if (payload.notification_preferences !== undefined) {
      body.notification_preferences = payload.notification_preferences;
    }
    if (payload.trading_preferences !== undefined) {
      body.trading_preferences = payload.trading_preferences;
    }

    const updated = await apiRequest<BackendUserMe>("/api/v1/auth/me", {
      method: "PUT",
      body,
    });
    if (updated) {
      applyBackendUser(updated);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    setStatusFeedback(null);
    try {
      await persistProfileFields({ full_name: nameInput, phone: phoneInput });
      setEditProfileOpen(false);
      setStatusFeedback("Profile details updated.");
    } catch (err: any) {
      setStatusFeedback(err?.message || "Failed to update profile.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (payload: {
    current_password: string;
    new_password: string;
  }): Promise<string | null> => {
    setIsUpdatingPassword(true);
    try {
      await apiRequest("/api/v1/auth/change-password", {
        method: "POST",
        body: payload,
      });
      return null;
    } catch (err: any) {
      return err?.message || "Failed to update password.";
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      setPasswordMsg("Please enter your current password.");
      return;
    }
    if (!newPassword || newPassword.length < 8) {
      setPasswordMsg("New password must be at least 8 characters.");
      return;
    }
    const errMsg = await handlePasswordSubmit({
      current_password: currentPassword,
      new_password: newPassword,
    });
    if (errMsg) {
      setPasswordMsg(errMsg);
    } else {
      setPasswordMsg("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
    }
  };

  const handleAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newBankName.trim();
    const cleanedLast4 = newBankLast4.replace(/\D/g, "").slice(-4);
    if (!cleanedName || cleanedLast4.length !== 4) {
      setStatusFeedback("Enter a valid bank name and 4-digit account suffix.");
      return;
    }
    const updatedBanks = [
      ...bankAccounts,
      {
        id: `bank-${Date.now()}`,
        bankName: cleanedName,
        last4: cleanedLast4,
        isPrimary: bankAccounts.length === 0,
      },
    ];
    setBankAccounts(updatedBanks);
    setAddBankOpen(false);
    setNewBankName("");
    setNewBankLast4("");
    try {
      await persistProfileFields({ trading_preferences: { bank_accounts: updatedBanks } });
      setStatusFeedback("Bank account added.");
    } catch (err: any) {
      setStatusFeedback(err?.message || "Could not persist bank account.");
    }
  };

  const handleMakePrimaryBank = async (bankId: string) => {
    const updatedBanks = bankAccounts.map((b) => ({ ...b, isPrimary: b.id === bankId }));
    setBankAccounts(updatedBanks);
    try {
      await persistProfileFields({ trading_preferences: { bank_accounts: updatedBanks } });
      setStatusFeedback("Primary settlement bank updated.");
    } catch (err: any) {
      setStatusFeedback(err?.message || "Could not update primary bank.");
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditAddressOpen(false);
    try {
      await persistProfileFields({
        trading_preferences: {
          address_line1: addressLine.trim(),
          address_city_pin: cityStatePin.trim(),
          address_city: cityStatePin.split(",")[0]?.trim() || "India",
        },
      });
      setStatusFeedback("Registered address updated.");
    } catch (err: any) {
      setStatusFeedback(err?.message || "Could not update address.");
    }
  };

  const handleLogout = async () => {
    await apiRequest("/api/v1/auth/logout", { method: "POST" }).catch(() => null);
    if (typeof window !== "undefined") {
      clearAuthTokens();
      clearPositionsCache();
    }
    router.push("/login");
  };

  const initials = (user.full_name || user.email || "Trader")
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const currentDeviceLabel =
    typeof navigator !== "undefined"
      ? `${/Edg\//i.test(navigator.userAgent) ? "Edge" : /Chrome/i.test(navigator.userAgent) ? "Chrome" : /Firefox/i.test(navigator.userAgent) ? "Firefox" : "Browser"} (${/Windows/i.test(navigator.userAgent) ? "Windows" : /Mac/i.test(navigator.userAgent) ? "macOS" : "Web"} — Current Session)`
      : "Current Web Session";

  return (
    <>
      {/* Desktop View (Preserved 100% on md+) */}
      <div className="hidden md:flex flex-col w-full bg-surface pb-24">
        <div className="flex flex-col w-full max-w-7xl mx-auto px-space-lg lg:px-space-xl py-space-xl gap-space-xl">
          {statusFeedback && (
            <div className="px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 text-sm text-on-surface flex items-center justify-between shadow-sm">
              <span>{statusFeedback}</span>
              <button
                type="button"
                onClick={() => setStatusFeedback(null)}
                className="text-primary text-xs font-semibold hover:underline ml-3"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 1. Header / Banner */}
          <div className="relative bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-space-lg overflow-hidden border border-outline-variant/20">
            <div className="absolute -right-20 -top-20 w-80 h-80 bg-primary/5 rounded-full blur-3xl pointer-events-none"></div>

            <div className="flex items-center gap-space-lg relative z-10 flex-wrap">
              <div className="relative">
                <div className="w-24 h-24 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-headline-lg font-bold shadow-inner">
                  {initials}
                </div>
                <span
                  className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-tertiary flex items-center justify-center text-on-tertiary ring-4 ring-surface-container-lowest"
                  title="Verified Account"
                >
                  <span className="material-symbols-outlined text-[16px]">check</span>
                </span>
              </div>

              <div className="flex flex-col gap-space-xs">
                <div className="flex items-center gap-space-md flex-wrap">
                  <h1 className="text-headline-lg text-on-surface font-semibold tracking-tight">
                    {isLoading ? "Loading..." : user.full_name}
                  </h1>
                  <span className="px-space-sm py-0.5 rounded-full bg-tertiary-container/10 text-tertiary text-label-sm font-medium flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
                    {user.kyc_status === "VERIFIED" ? "KYC Verified" : "Paper Account"}
                  </span>
                  {user.id && (
                    <span className="text-outline text-tabular-data font-tabular-data text-xs">
                      #{user.id.slice(0, 8)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-space-md text-body-md text-on-surface-variant flex-wrap">
                  <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">mail</span> {user.email || "—"}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">call</span> {user.phone || "Not set"}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">location_on</span> {user.city}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-space-md relative z-10 w-full md:w-auto justify-end flex-wrap">
              <button
                type="button"
                onClick={() => setEditProfileOpen(true)}
                className="px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface hover:bg-surface-container transition-colors text-label-md font-medium flex items-center gap-2 border border-outline-variant/20 shadow-sm"
              >
                <span className="material-symbols-outlined text-[18px]">edit</span>
                <span>Edit Profile</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-space-md py-space-sm rounded-lg bg-error-container text-on-error-container hover:bg-error-container/80 transition-colors text-label-md font-medium flex items-center gap-2 shadow-sm"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
                <span>Logout</span>
              </button>
            </div>
          </div>

          {/* 2. Tabbed sub-navigation sections */}
          <div className="flex flex-col gap-space-lg">
            {/* Tab Headers */}
            <div className="flex items-center gap-space-sm overflow-x-auto pb-2 border-b border-outline-variant/20 no-scrollbar">
              {(
                [
                  { id: "personal", label: "Personal Information" },
                  { id: "account", label: "Account Information" },
                  { id: "security", label: "Security & Password" },
                  { id: "notifications", label: "Notification Preferences" },
                  { id: "trading", label: "Trading Preferences" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-space-md py-space-sm rounded-lg text-label-md font-medium transition-all whitespace-nowrap ${
                    activeTab === tab.id
                      ? "bg-primary-container text-on-primary-container shadow-sm"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Contents */}
            <div className="w-full">
              {/* PERSONAL INFORMATION */}
              {activeTab === "personal" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20">
                    <div className="flex items-center justify-between">
                      <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary">badge</span>
                        <span>Identity Documents</span>
                      </h3>
                      <span className="text-label-sm text-tertiary bg-tertiary-container/10 px-space-sm py-0.5 rounded-full font-medium">
                        Paper Sandbox Verified
                      </span>
                    </div>
                    <div className="flex flex-col gap-space-md">
                      <div className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg">
                        <div>
                          <p className="text-body-sm text-outline">Account Role</p>
                          <p className="text-body-md font-tabular-data font-medium text-on-surface">
                            {user.role}
                          </p>
                        </div>
                        <span className="flex items-center gap-1 text-tertiary text-label-sm font-medium">
                          <span className="material-symbols-outlined text-[16px]">verified</span>
                          <span>Active</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg">
                        <div>
                          <p className="text-body-sm text-outline">Aadhaar / eKYC Status</p>
                          <p className="text-body-md font-tabular-data font-medium text-on-surface">
                            {user.kyc_status === "VERIFIED" ? "Virtual KYC Linked" : "Pending"}
                          </p>
                        </div>
                        <span className="flex items-center gap-1 text-tertiary text-label-sm font-medium">
                          <span className="material-symbols-outlined text-[16px]">verified</span>
                          <span>Linked</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20">
                    <div className="flex items-center justify-between">
                      <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary">account_balance</span>
                        <span>Bank Accounts</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setAddBankOpen(true)}
                        className="text-primary text-label-sm hover:underline flex items-center gap-1 font-medium"
                      >
                        + Add Bank
                      </button>
                    </div>
                    <div className="flex flex-col gap-space-md">
                      {bankAccounts.map((bank) => (
                        <div
                          key={bank.id}
                          className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg"
                        >
                          <div className="flex items-center gap-space-md">
                            <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold">
                              {bank.bankName[0]?.toUpperCase() || "B"}
                            </div>
                            <div>
                              <p className="text-body-md font-medium text-on-surface">{bank.bankName}</p>
                              <p className="text-body-sm text-outline font-tabular-data">
                                A/C ending {bank.last4}
                              </p>
                            </div>
                          </div>
                          {bank.isPrimary ? (
                            <span className="px-space-sm py-0.5 rounded bg-primary-container text-on-primary-container text-label-sm font-medium">
                              Primary
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleMakePrimaryBank(bank.id)}
                              className="text-outline hover:text-on-surface text-label-sm font-medium"
                            >
                              Make Primary
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg md:col-span-2 border border-outline-variant/20">
                    <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary">home</span>
                      <span>Registered Address</span>
                    </h3>
                    <div className="p-space-md bg-surface-container-low rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-space-md">
                      <div className="flex flex-col gap-1">
                        <p className="text-body-md text-on-surface font-medium">{addressLine}</p>
                        <p className="text-body-sm text-outline">{cityStatePin}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditAddressOpen(true)}
                        className="px-space-md py-space-xs rounded-lg bg-surface-container text-on-surface text-label-sm hover:bg-surface-container-high transition-colors font-medium"
                      >
                        Update Address
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ACCOUNT INFORMATION */}
              {activeTab === "account" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20">
                    <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary">query_stats</span>
                      <span>Segment Activations</span>
                    </h3>
                    <div className="flex flex-col gap-space-md">
                      {[
                        { name: "Equity (Cash & Delivery)", exchange: "NSE / BSE (Paper)" },
                        { name: "Intraday Equities (MIS)", exchange: "NSE / BSE (Paper)" },
                        { name: "Option Chain Simulator", exchange: "NIFTY / BANKNIFTY" },
                      ].map((seg, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg"
                        >
                          <div>
                            <p className="text-body-md font-medium text-on-surface">{seg.name}</p>
                            <p className="text-body-sm text-outline">{seg.exchange}</p>
                          </div>
                          <span className="px-space-sm py-0.5 rounded-full bg-tertiary-container/10 text-tertiary text-label-sm font-medium">
                            Active
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20">
                    <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary">account_tree</span>
                      <span>Virtual Ledger &amp; Depository</span>
                    </h3>
                    <div className="flex flex-col gap-space-md">
                      <div className="p-space-md bg-surface-container-low rounded-lg flex justify-between items-center">
                        <div>
                          <p className="text-body-sm text-outline">Depository Mode</p>
                          <p className="text-body-md font-semibold text-on-surface">
                            BullRun Virtual Depository
                          </p>
                        </div>
                        <span className="material-symbols-outlined text-tertiary">check_circle</span>
                      </div>
                      <div className="p-space-md bg-surface-container-low rounded-lg flex justify-between items-center">
                        <div>
                          <p className="text-body-sm text-outline">Account ID</p>
                          <p className="text-body-md font-tabular-data font-semibold text-on-surface">
                            {user.id || "—"}
                          </p>
                        </div>
                      </div>
                      <div className="p-space-md bg-surface-container-low rounded-lg flex justify-between items-center">
                        <div>
                          <p className="text-body-sm text-outline">Portfolio Valuation</p>
                          <p className="text-body-md font-tabular-data font-semibold text-on-surface">
                            ₹{portfolioValue.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SECURITY & PASSWORD */}
              {activeTab === "security" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-lg">
                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20">
                    <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary">lock</span>
                      <span>Change Password</span>
                    </h3>
                    <form onSubmit={handlePasswordChange} className="flex flex-col gap-space-md">
                      <div>
                        <label className="text-body-sm text-outline font-medium block mb-1">
                          Current Password
                        </label>
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
                          placeholder="••••••••"
                        />
                      </div>
                      <div>
                        <label className="text-body-sm text-outline font-medium block mb-1">
                          New Password (min 8 characters)
                        </label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
                          placeholder="••••••••"
                        />
                      </div>
                      {passwordMsg && (
                        <p className="text-body-sm font-medium text-primary">{passwordMsg}</p>
                      )}
                      <button
                        type="submit"
                        disabled={isUpdatingPassword}
                        className="py-space-sm bg-primary text-on-primary rounded-lg font-label-md font-semibold hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-60"
                      >
                        {isUpdatingPassword ? "Updating..." : "Update Password"}
                      </button>
                    </form>
                  </div>

                  <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20">
                    <h3 className="text-headline-sm text-on-surface font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-primary">security</span>
                      <span>Two-Factor &amp; MPIN Authentication</span>
                    </h3>
                    <div className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg">
                      <div>
                        <p className="text-body-md font-medium text-on-surface">
                          Two-Factor / MPIN Protection
                        </p>
                        <p className="text-body-sm text-outline">
                          Enforce 6-digit MPIN for quick trading authentication
                        </p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={twoFactorEnabled}
                          onChange={async (e) => {
                            const checked = e.target.checked;
                            setTwoFactorEnabled(checked);
                            try {
                              await persistProfileFields({ two_factor_enabled: checked });
                              setStatusFeedback(
                                checked ? "Two-factor protection enabled." : "Two-factor protection disabled."
                              );
                            } catch (err: any) {
                              setStatusFeedback(err?.message || "Could not save 2FA setting.");
                            }
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-surface-container rounded-full peer peer-checked:after:translate-x-full peer-checked:bg-primary after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
                      </label>
                    </div>
                    <div className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg">
                      <div>
                        <p className="text-body-md font-medium text-on-surface">6-Digit MPIN</p>
                        <p className="text-body-sm text-outline">
                          {user.mpin_configured
                            ? "MPIN is configured on your account."
                            : "No MPIN configured yet."}
                        </p>
                      </div>
                      <Link
                        href="/set-up-mpin"
                        className="px-space-md py-space-xs rounded-lg bg-primary text-on-primary text-label-sm font-medium hover:bg-primary/90 transition-colors"
                      >
                        {user.mpin_configured ? "Update MPIN" : "Set Up MPIN"}
                      </Link>
                    </div>
                    <div className="p-space-md bg-surface-container-low rounded-lg">
                      <p className="text-body-md font-medium text-on-surface">Active Session Device</p>
                      <p className="text-body-sm text-outline mt-1">{currentDeviceLabel}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* NOTIFICATION PREFERENCES */}
              {activeTab === "notifications" && (
                <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20 max-w-2xl">
                  <h3 className="text-headline-sm text-on-surface font-semibold">Communication Channels</h3>
                  <div className="space-y-space-md">
                    <label className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg cursor-pointer">
                      <div>
                        <span className="font-medium text-on-surface block">Email Transaction Reports</span>
                        <span className="text-body-sm text-outline">
                          Contract notes and daily activity statements
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={notifPrefs.email_reports}
                        onChange={async (e) => {
                          const next = { ...notifPrefs, email_reports: e.target.checked };
                          setNotifPrefs(next);
                          await persistProfileFields({ notification_preferences: next }).catch(() => null);
                        }}
                        className="w-5 h-5 text-primary rounded"
                      />
                    </label>
                    <label className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg cursor-pointer">
                      <div>
                        <span className="font-medium text-on-surface block">SMS Margin Alerts</span>
                        <span className="text-body-sm text-outline">
                          Critical peak margin shortfall alerts
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={notifPrefs.sms_margin_alerts}
                        onChange={async (e) => {
                          const next = { ...notifPrefs, sms_margin_alerts: e.target.checked };
                          setNotifPrefs(next);
                          await persistProfileFields({ notification_preferences: next }).catch(() => null);
                        }}
                        className="w-5 h-5 text-primary rounded"
                      />
                    </label>
                    <label className="flex items-center justify-between p-space-md bg-surface-container-low rounded-lg cursor-pointer">
                      <div>
                        <span className="font-medium text-on-surface block">
                          In-App Live Execution Popups
                        </span>
                        <span className="text-body-sm text-outline">
                          Instant notifications when orders fill
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={notifPrefs.execution_popups}
                        onChange={async (e) => {
                          const next = { ...notifPrefs, execution_popups: e.target.checked };
                          setNotifPrefs(next);
                          await persistProfileFields({ notification_preferences: next }).catch(() => null);
                        }}
                        className="w-5 h-5 text-primary rounded"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TRADING PREFERENCES */}
              {activeTab === "trading" && (
                <div className="bg-surface-container-lowest rounded-xl p-space-xl shadow-sm flex flex-col gap-space-lg border border-outline-variant/20 max-w-2xl">
                  <h3 className="text-headline-sm text-on-surface font-semibold">Default Trade Parameters</h3>
                  <div className="space-y-space-md">
                    <div>
                      <label className="text-body-sm text-outline font-medium block mb-2">
                        Default Product Type
                      </label>
                      <div className="grid grid-cols-2 gap-space-sm">
                        <button
                          type="button"
                          onClick={async () => {
                            setDefaultProduct("CNC");
                            await persistProfileFields({
                              trading_preferences: { default_product: "CNC" },
                            }).catch(() => null);
                            setStatusFeedback("Default product updated to Delivery (CNC).");
                          }}
                          className={`py-space-sm rounded-lg font-medium text-label-md transition-all ${
                            defaultProduct === "CNC"
                              ? "bg-primary text-on-primary shadow-sm"
                              : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                          }`}
                        >
                          Delivery (CNC)
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setDefaultProduct("MIS");
                            await persistProfileFields({
                              trading_preferences: { default_product: "MIS" },
                            }).catch(() => null);
                            setStatusFeedback("Default product updated to Intraday (MIS).");
                          }}
                          className={`py-space-sm rounded-lg font-medium text-label-md transition-all ${
                            defaultProduct === "MIS"
                              ? "bg-primary text-on-primary shadow-sm"
                              : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                          }`}
                        >
                          Intraday (MIS)
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="text-body-sm text-outline font-medium block mb-2">
                        Default Order Type
                      </label>
                      <div className="grid grid-cols-2 gap-space-sm">
                        <button
                          type="button"
                          onClick={async () => {
                            setDefaultOrder("LIMIT");
                            await persistProfileFields({
                              trading_preferences: { default_order_type: "LIMIT" },
                            }).catch(() => null);
                            setStatusFeedback("Default order type updated to Limit.");
                          }}
                          className={`py-space-sm rounded-lg font-medium text-label-md transition-all ${
                            defaultOrder === "LIMIT"
                              ? "bg-primary text-on-primary shadow-sm"
                              : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                          }`}
                        >
                          Limit Order
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setDefaultOrder("MARKET");
                            await persistProfileFields({
                              trading_preferences: { default_order_type: "MARKET" },
                            }).catch(() => null);
                            setStatusFeedback("Default order type updated to Market.");
                          }}
                          className={`py-space-sm rounded-lg font-medium text-label-md transition-all ${
                            defaultOrder === "MARKET"
                              ? "bg-primary text-on-primary shadow-sm"
                              : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                          }`}
                        >
                          Market Order
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile Modal */}
      {editProfileOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdateProfile}
            className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-md w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md"
          >
            <h3 className="font-headline-md text-on-surface font-semibold">Edit Personal Profile</h3>
            <div>
              <label className="text-body-sm text-outline block mb-1">Full Name</label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                required
                className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
              />
            </div>
            <div>
              <label className="text-body-sm text-outline block mb-1">Phone Number</label>
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
              />
            </div>
            <div className="flex justify-end gap-space-sm mt-space-sm">
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                className="px-space-md py-space-sm text-label-md text-on-surface hover:bg-surface-container rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="px-space-md py-space-sm bg-primary text-on-primary rounded-lg text-label-md font-semibold hover:bg-primary/90 shadow-sm disabled:opacity-60"
              >
                {isSavingProfile ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Bank Modal */}
      {addBankOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddBank}
            className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-md w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md"
          >
            <h3 className="font-headline-md text-on-surface font-semibold">Link Bank Account</h3>
            <div>
              <label className="text-body-sm text-outline block mb-1">Bank Name</label>
              <input
                type="text"
                value={newBankName}
                onChange={(e) => setNewBankName(e.target.value)}
                placeholder="e.g. SBI, Axis Bank"
                required
                className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
              />
            </div>
            <div>
              <label className="text-body-sm text-outline block mb-1">Last 4 Account Digits</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={newBankLast4}
                onChange={(e) => setNewBankLast4(e.target.value.replace(/\D/g, ""))}
                placeholder="e.g. 5421"
                required
                className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
              />
            </div>
            <div className="flex justify-end gap-space-sm mt-space-sm">
              <button
                type="button"
                onClick={() => setAddBankOpen(false)}
                className="px-space-md py-space-sm text-label-md text-on-surface hover:bg-surface-container rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-space-md py-space-sm bg-primary text-on-primary rounded-lg text-label-md font-semibold hover:bg-primary/90 shadow-sm"
              >
                Link Bank
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Update Address Modal */}
      {editAddressOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAddress}
            className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-md w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md"
          >
            <h3 className="font-headline-md text-on-surface font-semibold">Update Registered Address</h3>
            <div>
              <label className="text-body-sm text-outline block mb-1">Street / Apartment</label>
              <input
                type="text"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                required
                className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
              />
            </div>
            <div>
              <label className="text-body-sm text-outline block mb-1">City, State &amp; PIN</label>
              <input
                type="text"
                value={cityStatePin}
                onChange={(e) => setCityStatePin(e.target.value)}
                required
                className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface border border-outline-variant/30"
              />
            </div>
            <div className="flex justify-end gap-space-sm mt-space-sm">
              <button
                type="button"
                onClick={() => setEditAddressOpen(false)}
                className="px-space-md py-space-sm text-label-md text-on-surface hover:bg-surface-container rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-space-md py-space-sm bg-primary text-on-primary rounded-lg text-label-md font-semibold hover:bg-primary/90 shadow-sm"
              >
                Save Address
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Stitch View (<md) */}
      <div className="block md:hidden mobile-stitch">
        <MobileProfileView
          user={user}
          portfolioValue={portfolioValue}
          portfolioPnlPercent={portfolioPnlPercent}
          onLogout={handleLogout}
          onUpdateProfile={async (updated) => {
            await persistProfileFields(updated);
          }}
          onChangePassword={handlePasswordSubmit}
          onUpdatePreferences={async (patch) => {
            await persistProfileFields(patch).catch(() => null);
          }}
        />
      </div>
    </>
  );
}
