"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import { useMarketWebSocket } from "@/lib/market-ws";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
}

interface NotificationListResponse {
  notifications: NotificationItem[];
  unread_count: number;
}

interface UserMeResponse {
  email?: string;
  full_name?: string;
  profile?: {
    first_name?: string;
    last_name?: string;
  } | null;
}

export function MobileHeader() {
  const router = useRouter();
  const { connectionState } = useMarketWebSocket();
  const isConnected = connectionState === "CONNECTED";
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  // User initials
  const [userInitials, setUserInitials] = useState("BR");

  useEffect(() => {
    async function loadHeaderData() {
      try {
        const [userData, notifData] = await Promise.allSettled([
          apiRequest<UserMeResponse>("/api/v1/auth/me"),
          apiRequest<NotificationListResponse | NotificationItem[]>("/api/v1/notifications"),
        ]);

        if (userData.status === "fulfilled" && userData.value) {
          const u = userData.value;
          const first = u.profile?.first_name?.trim() || "";
          const last = u.profile?.last_name?.trim() || "";
          if (first && last) {
            setUserInitials((first[0] + last[0]).toUpperCase());
          } else {
            const name = first || u.full_name || u.email || "BR";
            const parts = name.trim().split(/\s+/);
            if (parts.length >= 2) {
              setUserInitials((parts[0][0] + parts[1][0]).toUpperCase());
            } else {
              setUserInitials(name.slice(0, 2).toUpperCase());
            }
          }
        }

        if (notifData.status === "fulfilled" && notifData.value) {
          const val = notifData.value;
          const list = Array.isArray(val) ? val : val.notifications || [];
          const count = Array.isArray(val)
            ? list.filter((n) => !n.is_read).length
            : Number(val.unread_count ?? list.filter((n) => !n.is_read).length);
          setNotifications(list);
          setUnreadCount(count);
        }
      } catch {
        // Fallback gracefully
      }
    }
    loadHeaderData();
  }, []);

  // Close notifications popup on click outside or Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsNotifOpen(false);
    }
    if (isNotifOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isNotifOpen]);

  const handleMarkAllRead = async () => {
    try {
      await apiRequest("/api/v1/notifications/mark-all-read", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Keep server state honest on error
    }
  };

  const handleMarkOneRead = async (notif: NotificationItem) => {
    if (notif.is_read) return;
    try {
      await apiRequest(`/api/v1/notifications/${notif.id}/read`, { method: "PATCH" });
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Ignore transient error
    }
  };

  return (
    <header className="fixed top-0 inset-x-0 z-50 bg-surface/80 backdrop-blur-xl pt-safe shadow-[0_1px_8px_rgba(0,0,0,0.04)] select-none">
      <div className="h-16 px-space-md flex items-center justify-between">
        {/* Brand Logo & Live status */}
        <div className="flex items-center gap-space-sm">
          <Link href="/dashboard" className="font-headline-md text-primary font-bold">
            BullRun
          </Link>
          <span className="inline-flex items-center gap-space-xs px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-body-sm font-tabular-data">
            <span
              className={`w-2 h-2 rounded-full ${
                isConnected ? "bg-secondary animate-pulse" : "bg-outline"
              }`}
            />
            Live
          </span>
        </div>

        {/* Action icons: Search, Notifications, Avatar */}
        <div className="flex items-center gap-space-sm">
          {/* Search Trigger */}
          <button
            type="button"
            onClick={() => router.push("/explore")}
            className="w-11 h-11 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-variant transition-colors"
            aria-label="Search"
          >
            <span className="material-symbols-outlined text-[22px]">search</span>
          </button>

          {/* Notifications Trigger & Dropdown */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setIsNotifOpen(!isNotifOpen)}
              className="w-11 h-11 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-variant transition-colors relative"
              aria-label="Notifications"
            >
              <span className="material-symbols-outlined text-[22px]">notifications</span>
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 bg-error rounded-full" />
              )}
            </button>

            {isNotifOpen && (
              <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-surface-container-lowest border border-outline-variant/40 rounded-xl shadow-lg z-50 overflow-hidden text-xs">
                <div className="p-3 border-b border-outline-variant/30 flex items-center justify-between bg-surface-container-low">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-on-surface">Notifications</span>
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-error-container text-on-error-container font-medium text-[10px]">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] text-primary hover:underline font-medium"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-64 overflow-y-auto divide-y divide-surface-container">
                  {notifications.length === 0 ? (
                    <div className="p-5 text-center text-outline">
                      <span className="material-symbols-outlined text-2xl text-outline mb-1 block">
                        notifications_off
                      </span>
                      <p className="font-medium text-body-sm">No notifications</p>
                      <p className="text-[10px] text-outline mt-0.5">
                        Order updates will appear here.
                      </p>
                    </div>
                  ) : (
                    notifications.slice(0, 5).map((notif) => (
                      <button
                        type="button"
                        key={notif.id}
                        onClick={() => handleMarkOneRead(notif)}
                        className={`w-full text-left p-3 flex items-start gap-2.5 transition-colors hover:bg-surface-container-low ${
                          !notif.is_read ? "bg-surface-container-low/60" : ""
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          <span
                            className={`material-symbols-outlined text-[16px] ${
                              notif.notification_type === "SUCCESS"
                                ? "text-secondary"
                                : notif.notification_type === "WARNING"
                                ? "text-amber-500"
                                : "text-primary"
                            }`}
                          >
                            {notif.notification_type === "SUCCESS"
                              ? "check_circle"
                              : notif.notification_type === "WARNING"
                              ? "warning"
                              : "info"}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-on-surface text-xs leading-tight">
                            {notif.title}
                          </p>
                          <p className="text-on-surface-variant text-[11px] mt-0.5 line-clamp-2">
                            {notif.message}
                          </p>
                          <span className="text-[9.5px] text-outline font-tabular-data mt-1 block">
                            {new Date(notif.created_at).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
                <div className="p-2 border-t border-outline-variant/30 bg-surface-container-low text-center">
                  <Link
                    href="/notifications"
                    onClick={() => setIsNotifOpen(false)}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    View all notifications
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Profile Avatar Button */}
          <Link
            href="/profile"
            className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-on-primary text-xs font-semibold hover:opacity-90 transition-opacity"
            aria-label="Profile"
            title="Profile & Settings"
          >
            {userInitials}
          </Link>
        </div>
      </div>
    </header>
  );
}
