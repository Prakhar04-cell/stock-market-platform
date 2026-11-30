"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Topbar } from "@/components/layout/topbar";
import { apiRequest } from "@/lib/api-client";
import {
  LayoutDashboard,
  Users,
  Activity,
  ArrowLeft,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface MeResponse {
  id: string;
  email: string;
  roles?: string[];
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [authState, setAuthState] = useState<"checking" | "authorized" | "forbidden">("checking");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await apiRequest<MeResponse>("/api/v1/auth/me");
        if (!active) return;
        const isAdmin = Array.isArray(me?.roles) && me.roles.includes("ADMIN");
        setAuthState(isAdmin ? "authorized" : "forbidden");
      } catch {
        if (active) setAuthState("forbidden");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const adminNav = [
    { name: "Overview", href: "/admin", icon: LayoutDashboard },
    { name: "Users Management", href: "/admin/users", icon: Users },
    { name: "System Monitoring", href: "/admin/monitoring", icon: Activity },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50/60 text-slate-900 pt-16">
      {/* Topbar: Fixed at top (h-16, z-50) */}
      <Topbar />

      {/* Admin Sidebar: Sticky below Topbar */}
      <aside className="hidden md:flex flex-col w-60 border-r border-[#E5E7EB] bg-white p-3 shrink-0 h-[calc(100vh-4rem)] sticky top-16 select-none overflow-y-auto">
        <Link href="/admin" className="flex items-center gap-3 px-3 py-3 mb-4">
          <div className="w-8 h-8 rounded-lg bg-[#0F172A] flex items-center justify-center text-white font-semibold text-sm shadow-xs">
            <span>B</span>
            <span className="text-[#F97316]">R</span>
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-[#111827] flex items-center gap-1">
              Admin<span className="text-[#F97316]">Portal</span>
            </span>
            <span className="text-[10px] text-[#6B7280] uppercase tracking-widest block font-mono font-normal">
              Governance
            </span>
          </div>
        </Link>

        <div className="space-y-0.5 flex-1">
          <div className="px-3 text-[10px] font-medium text-[#6B7280] uppercase tracking-wider mb-2">
            Governance &amp; Controls
          </div>
          {adminNav.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 h-11 rounded-lg text-xs font-medium transition-all",
                  isActive
                    ? "bg-[#FFF7ED] text-[#EA580C] border-l-2 border-[#F97316]"
                    : "text-[#4B5563] hover:text-[#111827] hover:bg-[#F8FAFC]"
                )}
              >
                <Icon className={cn("w-4 h-4", isActive ? "text-[#F97316]" : "text-[#9CA3AF]")} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </div>

        {/* Back to Trading App link */}
        <div className="pt-3 border-t border-[#E5E7EB]">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 px-3 h-9 rounded-lg text-xs font-medium text-[#4B5563] hover:text-[#111827] hover:bg-[#F8FAFC] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Trading App</span>
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-8">
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-7xl w-full mx-auto">
          {authState === "checking" ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280] shadow-card">
              Verifying administrator permissions...
            </div>
          ) : authState === "forbidden" ? (
            <div className="bg-white border border-[#FECACA] rounded-2xl p-8 max-w-lg mx-auto mt-8 text-center space-y-4 shadow-card">
              <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-semibold text-[#111827]">
                Administrator Access Required
              </h1>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                This portal is restricted to users with the <code className="font-mono">ADMIN</code> role. Please sign in with an administrator account or return to the trading dashboard.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <Link
                  href="/dashboard"
                  className="px-4 py-2 rounded-xl border border-[#E5E7EB] text-xs font-medium text-[#374151] hover:bg-[#F8FAFC]"
                >
                  Back to Dashboard
                </Link>
                <Link
                  href="/login"
                  className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary/90"
                >
                  Switch Account
                </Link>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Admin Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-[#E5E7EB] flex items-center justify-around h-14 px-2 select-none shadow-sm">
        {adminNav.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center w-full py-1 text-[10px] font-medium transition-colors",
                isActive ? "text-[#EA580C] font-semibold" : "text-[#4B5563] hover:text-[#111827]"
              )}
            >
              <Icon className={cn("w-5 h-5 mb-0.5", isActive ? "text-[#F97316]" : "text-[#9CA3AF]")} />
              <span>{item.name}</span>
            </Link>
          );
        })}
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center w-full py-1 text-[10px] font-medium text-[#4B5563] hover:text-[#111827] transition-colors"
        >
          <ArrowLeft className="w-5 h-5 mb-0.5 text-[#9CA3AF]" />
          <span>App</span>
        </Link>
      </nav>
    </div>
  );
}
