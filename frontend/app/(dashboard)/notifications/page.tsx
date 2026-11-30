"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api-client";

interface NotificationItem {
  id: string;
  category: "price" | "order" | "trade" | "portfolio" | "news" | "system";
  title: string;
  symbol?: string;
  timeAgo: string;
  description: string;
  isRead: boolean;
  linkHref?: string;
  linkText?: string;
}

export default function NotificationsPage() {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<
    "all" | "price" | "order" | "trade" | "portfolio" | "news" | "system"
  >("all");
  const [preferencesOpen, setPreferencesOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [prefState, setPrefState] = useState({
    price_triggers: true,
    order_execution: true,
    daily_digest: true,
  });
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  // Load from backend
  useEffect(() => {
    (async () => {
      setIsLoading(true);
      try {
        const [res, meRes] = await Promise.allSettled([
          apiRequest<{ notifications?: any[] } | any[]>("/api/v1/notifications"),
          apiRequest<{ profile?: { notification_preferences?: Record<string, boolean> } }>("/api/v1/auth/me"),
        ]);

        if (res.status === "fulfilled" && res.value) {
          const list = Array.isArray(res.value) ? res.value : res.value.notifications || [];
          const mapped: NotificationItem[] = list.map((n: any) => {
            const titleUpper = String(n.title || "").toUpperCase();
            const inferredCategory: NotificationItem["category"] = n.category
              ? n.category
              : titleUpper.includes("PRICE") || titleUpper.includes("ALERT")
              ? "price"
              : titleUpper.includes("ORDER")
              ? "order"
              : titleUpper.includes("TRADE") || titleUpper.includes("EXECUTED") || n.notification_type === "SUCCESS"
              ? "trade"
              : titleUpper.includes("PORTFOLIO")
              ? "portfolio"
              : "system";
            const createdLabel = n.created_at
              ? new Date(n.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
              : n.time_ago || "Recently";
            return {
              id: n.id,
              category: inferredCategory,
              title: n.title,
              symbol: n.symbol,
              timeAgo: createdLabel,
              description: n.message || n.description || "",
              isRead: Boolean(n.is_read),
              linkHref: n.link_href || (inferredCategory === "order" || inferredCategory === "trade" ? "/orders" : "/dashboard"),
              linkText: n.link_text || (inferredCategory === "order" || inferredCategory === "trade" ? "View Order Book" : "Open Dashboard"),
            };
          });
          setNotifications(mapped);
        } else {
          setNotifications([]);
        }

        if (meRes.status === "fulfilled" && meRes.value?.profile?.notification_preferences) {
          const np = meRes.value.profile.notification_preferences;
          setPrefState({
            price_triggers: np.price_triggers ?? true,
            order_execution: np.order_execution ?? true,
            daily_digest: np.daily_digest ?? true,
          });
        }
      } catch {
        setNotifications([]);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.isRead).length;
  }, [notifications]);

  // Mark single notification read
  const markOneRead = async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (!target || target.isRead) return;
    try {
      await apiRequest(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // Preserve current state on failure
    }
  };

  // Mark all as read
  const markAllRead = async () => {
    try {
      await apiRequest("/api/v1/notifications/mark-all-read", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err: any) {
      setNotifFeedback(err?.message || "Failed to mark all notifications as read.");
    }
  };

  // Dismiss item permanently
  const dismissItem = async (id: string) => {
    try {
      await apiRequest(`/api/v1/notifications/${id}`, { method: "DELETE" });
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } catch (err: any) {
      setNotifFeedback(err?.message || "Failed to delete notification.");
    }
  };

  const handleSavePrefs = async () => {
    setIsSavingPrefs(true);
    setNotifFeedback(null);
    try {
      await apiRequest("/api/v1/auth/me", {
        method: "PUT",
        body: { notification_preferences: prefState },
      });
      setNotifFeedback("Notification preferences saved.");
      setPreferencesOpen(false);
    } catch (err: any) {
      setNotifFeedback(err?.message || "Failed to save notification preferences.");
    } finally {
      setIsSavingPrefs(false);
    }
  };

  // Filtered items
  const filteredNotifications = useMemo(() => {
    if (activeTab === "all") return notifications;
    return notifications.filter((n) => n.category === activeTab);
  }, [notifications, activeTab]);

  return (
    <div className="flex flex-col w-full bg-surface pb-space-xl">
      {/* Top Banner / Header Segment */}
      <div className="px-space-lg lg:px-space-xl pt-space-xl pb-space-lg bg-surface-container-lowest flex flex-col md:flex-row md:items-center justify-between gap-space-lg shadow-sm border-b border-outline-variant/20">
        <div className="flex flex-col gap-space-xs">
          <div className="flex items-center gap-space-sm">
            <span className="px-space-sm py-space-xs bg-primary-container text-on-primary-container rounded-lg text-label-sm font-medium">
              Notifications &amp; Alerts
            </span>
            <span className="text-outline text-label-sm">• Real-time Feed</span>
          </div>
          <h1 className="text-headline-xl text-on-surface font-semibold tracking-tight">Activity Center</h1>
          <p className="text-body-md text-on-surface-variant max-w-2xl">
            Manage your real-time price triggers, order execution logs, and automated portfolio notifications in one unified stream.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-space-md">
          <button
            onClick={markAllRead}
            className="px-space-md py-space-sm bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-label-md rounded-xl transition-colors flex items-center gap-space-xs"
          >
            <span className="material-symbols-outlined text-[18px]">done_all</span>
            <span>Mark all as read</span>
          </button>
          <button
            onClick={() => setPreferencesOpen(true)}
            className="px-space-md py-space-sm bg-primary text-on-primary text-label-md rounded-xl transition-all hover:bg-primary/90 shadow-sm flex items-center gap-space-xs font-medium"
          >
            <span className="material-symbols-outlined text-[18px]">settings</span>
            <span>Preferences</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl w-full mx-auto px-space-lg lg:px-space-xl pt-space-xl flex flex-col gap-space-xl">
        {/* Overview Stats (4 Bento Cards) */}
        {notifFeedback && (
          <div className="px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-medium text-on-surface flex items-center justify-between">
            <span>{notifFeedback}</span>
            <button type="button" onClick={() => setNotifFeedback(null)} className="underline ml-3 text-primary">
              Dismiss
            </button>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col justify-between gap-space-md relative overflow-hidden border border-outline-variant/20">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-outline font-medium uppercase tracking-wider">
                Unread Alerts
              </span>
              <span className="w-8 h-8 rounded-full bg-error-container text-on-error-container flex items-center justify-center text-label-md font-semibold">
                {unreadCount}
              </span>
            </div>
            <div className="flex items-baseline gap-space-sm">
              <span className="text-headline-md text-on-surface font-semibold">{notifications.length} Total</span>
              <span className="text-body-sm text-outline font-medium">Synced</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col justify-between gap-space-md relative overflow-hidden border border-outline-variant/20">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-outline font-medium uppercase tracking-wider">
                Price Alerts
              </span>
              <span className="w-8 h-8 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center text-label-md font-semibold">
                {notifications.filter((n) => n.category === "price").length}
              </span>
            </div>
            <div className="flex items-baseline gap-space-sm">
              <span className="text-headline-md text-on-surface font-semibold">
                {prefState.price_triggers ? "Active" : "Paused"}
              </span>
              <span className="text-body-sm text-on-surface-variant">Real-time watch</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col justify-between gap-space-md relative overflow-hidden border border-outline-variant/20">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-outline font-medium uppercase tracking-wider">
                Trade &amp; Order Alerts
              </span>
              <span className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-label-md font-semibold">
                {notifications.filter((n) => n.category === "order" || n.category === "trade").length}
              </span>
            </div>
            <div className="flex items-baseline gap-space-sm">
              <span className="text-headline-md text-on-surface font-semibold">
                {prefState.order_execution ? "Enabled" : "Muted"}
              </span>
              <span className="text-body-sm text-tertiary font-medium">Paper Engine</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col justify-between gap-space-md relative overflow-hidden border border-outline-variant/20">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-outline font-medium uppercase tracking-wider">
                System Status
              </span>
              <span className="w-2.5 h-2.5 rounded-full bg-tertiary animate-pulse"></span>
            </div>
            <div className="flex items-baseline gap-space-sm">
              <span className="text-headline-md text-on-surface font-semibold">All Systems</span>
              <span className="text-body-sm text-tertiary font-medium">Operational</span>
            </div>
          </div>
        </div>

        {/* Main Navigation Tabs */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md bg-surface-container-lowest p-space-sm rounded-xl shadow-sm border border-outline-variant/20">
          <div className="flex items-center gap-space-xs overflow-x-auto pb-2 lg:pb-0 no-scrollbar">
            {(
              [
                { id: "all", label: "All Notifications" },
                { id: "price", label: "Price Alerts" },
                { id: "order", label: "Order Updates" },
                { id: "trade", label: "Trade Executions" },
                { id: "portfolio", label: "Portfolio" },
                { id: "news", label: "Market News" },
                { id: "system", label: "System" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-space-md py-space-sm rounded-lg text-label-md font-medium transition-all whitespace-nowrap ${
                  activeTab === tab.id
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Notification Feed View */}
        <div className="flex flex-col gap-space-md">
          {filteredNotifications.length === 0 ? (
            <div className="bg-surface-container-lowest p-space-xl rounded-xl shadow-sm text-center py-16 border border-outline-variant/20 flex flex-col items-center justify-center gap-2">
              <span className="material-symbols-outlined text-[44px] text-outline/60">notifications_off</span>
              <p className="font-semibold text-headline-sm text-on-surface">No notifications</p>
              <p className="text-body-sm text-outline">You are all caught up! No notifications in this category.</p>
            </div>
          ) : (
            filteredNotifications.map((n) => {
            const isUnread = !n.isRead;
            const borderCol =
              n.category === "price"
                ? "bg-primary"
                : n.category === "trade"
                ? "bg-tertiary"
                : n.category === "order"
                ? "bg-secondary"
                : n.category === "portfolio"
                ? "bg-primary-container"
                : "bg-surface-container-highest";

            return (
              <div
                key={n.id}
                className={`bg-surface-container-lowest p-space-lg rounded-xl shadow-sm hover:shadow-md transition-all flex items-start gap-space-md relative overflow-hidden border border-outline-variant/20 ${
                  isUnread ? "" : "opacity-85"
                }`}
              >
                {/* Left accent bar */}
                <div className={`absolute left-0 top-0 bottom-0 w-1 ${borderCol}`}></div>

                {/* Icon */}
                <div className="w-10 h-10 rounded-xl bg-surface-container-low flex items-center justify-center text-primary shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[20px]">
                    {n.category === "price"
                      ? "trending_up"
                      : n.category === "trade"
                      ? "check_circle"
                      : n.category === "order"
                      ? "receipt_long"
                      : n.category === "portfolio"
                      ? "account_balance_wallet"
                      : n.category === "news"
                      ? "newspaper"
                      : "dns"}
                  </span>
                </div>

                {/* Content */}
                <div className="flex-1 flex flex-col gap-space-xs min-w-0">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-space-sm flex-wrap">
                      <span className="text-headline-sm font-semibold text-on-surface">{n.title}</span>
                      {n.symbol && (
                        <span className="px-space-xs py-0.5 bg-primary-container/10 text-primary rounded text-label-sm font-medium">
                          {n.symbol}
                        </span>
                      )}
                      {isUnread && <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>}
                    </div>
                    <span className="text-body-sm text-outline">{n.timeAgo}</span>
                  </div>

                  <p className="text-body-md text-on-surface-variant">{n.description}</p>

                  <div className="flex items-center gap-space-md mt-space-xs flex-wrap">
                    {n.linkHref && (
                      <Link
                        href={n.linkHref}
                        onClick={() => {
                          if (isUnread) markOneRead(n.id);
                        }}
                        className="text-label-md text-primary font-medium hover:underline flex items-center gap-1"
                      >
                        <span>{n.linkText || "View Details"}</span>
                        <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                      </Link>
                    )}
                    {isUnread && (
                      <button
                        type="button"
                        onClick={() => markOneRead(n.id)}
                        className="text-label-md text-secondary font-medium hover:underline transition-colors"
                      >
                        Mark as read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => dismissItem(n.id)}
                      className="text-label-md text-outline hover:text-on-surface transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            );
          }))}
        </div>
      </div>

      {/* Preferences Modal */}
      {preferencesOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-md w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md">
            <div className="flex items-center justify-between">
              <h3 className="font-headline-md text-on-surface font-semibold">Notification Preferences</h3>
              <button
                type="button"
                aria-label="Close preferences modal"
                onClick={() => setPreferencesOpen(false)}
                className="p-1 rounded-full hover:bg-surface-container text-outline hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <p className="font-body-sm text-on-surface-variant">
              Configure alert channels and push settings for your active trading session.
            </p>
            <div className="space-y-space-md py-space-xs">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-medium text-on-surface block">Price Triggers</span>
                  <span className="text-body-sm text-outline">Real-time alerts when targets are crossed</span>
                </div>
                <input
                  type="checkbox"
                  checked={prefState.price_triggers}
                  onChange={(e) =>
                    setPrefState((prev) => ({ ...prev, price_triggers: e.target.checked }))
                  }
                  className="w-4 h-4 text-primary rounded"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-medium text-on-surface block">Order Executions</span>
                  <span className="text-body-sm text-outline">Fill and cancellation confirmations</span>
                </div>
                <input
                  type="checkbox"
                  checked={prefState.order_execution}
                  onChange={(e) =>
                    setPrefState((prev) => ({ ...prev, order_execution: e.target.checked }))
                  }
                  className="w-4 h-4 text-primary rounded"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <span className="font-medium text-on-surface block">Daily P&amp;L Digest</span>
                  <span className="text-body-sm text-outline">End of day market wrap email</span>
                </div>
                <input
                  type="checkbox"
                  checked={prefState.daily_digest}
                  onChange={(e) =>
                    setPrefState((prev) => ({ ...prev, daily_digest: e.target.checked }))
                  }
                  className="w-4 h-4 text-primary rounded"
                />
              </label>
            </div>
            <div className="flex justify-end gap-space-sm mt-space-md">
              <button
                type="button"
                onClick={() => setPreferencesOpen(false)}
                className="px-space-md py-space-sm rounded-lg font-label-md font-medium text-on-surface hover:bg-surface-container transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingPrefs}
                onClick={handleSavePrefs}
                className="px-space-md py-space-sm bg-primary text-on-primary rounded-lg font-label-md font-semibold hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-60"
              >
                {isSavingPrefs ? "Saving..." : "Save Preferences"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
