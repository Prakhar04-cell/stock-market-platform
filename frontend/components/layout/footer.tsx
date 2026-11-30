"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ShieldCheck, CheckCircle2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";

const FOOTER_DOCUMENTS: Record<string, { title: string; subtitle: string; body: string[] }> = {
  about: {
    title: "About BullRun",
    subtitle: "Institutional-grade Paper Trading & Market Discovery",
    body: [
      "BullRun is a paper-trading and equity analytics platform built for learning, strategy prototyping, and live Indian market monitoring across NSE and BSE.",
      "Every trader starts with ₹10,00,000 in virtual capital tracked in an atomic double-entry ledger so orders, margin locks, and PnL behave just like a live exchange without financial risk.",
    ],
  },
  pricing: {
    title: "Simulated Pricing & Brokerage",
    subtitle: "Paper Trading Regulatory Fee Schedule",
    body: [
      "Brokerage: 0.03% per executed order capped at ₹20.",
      "STT (Securities Transaction Tax): 0.10% on delivery turnover (BUY & SELL).",
      "Exchange Turnover Charge: 0.00345% • SEBI Turnover Fee: ₹10 per Crore (0.0001%).",
      "Stamp Duty: 0.015% on BUY orders • GST: 18% on Brokerage + Exchange Turnover + SEBI charges.",
    ],
  },
  support: {
    title: "Help & Trader Support",
    subtitle: "Platform Assistance & System Guidance",
    body: [
      "Virtual wallet top-ups, order modifications, and MPIN security settings are available directly from your Profile and Dashboard.",
      "Live market quotes rely on configured Upstox / BharatStock data feeds. During non-market hours or disconnected states, last closing snapshots and standby notices are shown honestly.",
      "Support Desk: support@bullrun.local (Simulated Platform Support)",
    ],
  },
  trust: {
    title: "Trust, Security & Paper Isolation",
    subtitle: "Safety & Credential Boundaries",
    body: [
      "Paper trading execution is strictly isolated from any real-money broker APIs. All JWT sessions support seamless token refresh, password resets, and 4-digit MPIN verification.",
    ],
  },
  terms: {
    title: "Terms of Service",
    subtitle: "Platform Usage Terms",
    body: [
      "BullRun executes simulated paper trades only. Virtual balances, paper holdings, and simulated order receipts carry no monetary value and do not constitute investment advice or real securities brokerage.",
    ],
  },
  privacy: {
    title: "Privacy Policy",
    subtitle: "Account & Session Data Handling",
    body: [
      "Your account profile, preferences, watchlist symbols, and simulated trading ledger are stored strictly for operating your BullRun workspace. Passwords and MPINs are one-way hashed.",
    ],
  },
  risk: {
    title: "Risk Disclosure & Regulatory Disclaimers",
    subtitle: "NSE / BSE Equity & Derivatives Notice",
    body: [
      "Trading equities, ETFs, and F&O derivatives in real capital markets involves substantial risk of loss. Simulated performance in paper mode does not guarantee real-market results.",
    ],
  },
  security: {
    title: "Cybersecurity & Grievance Redressal",
    subtitle: "Security Posture & Admin Audit Trail",
    body: [
      "Sensitive actions including authentication changes, Upstox feed toggles, and user role administration are recorded in immutable audit logs accessible to platform administrators.",
    ],
  },
};

export function Footer() {
  const [activeDocKey, setActiveDocKey] = useState<string | null>(null);
  const activeDoc = activeDocKey ? FOOTER_DOCUMENTS[activeDocKey] : null;

  return (
    <footer className="w-full bg-[#FFFFFF] border-t border-[#E5E7EB] text-[#111827] mt-auto">
      {/* Main Footer Links */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-8 lg:gap-12">
          {/* Brand & Overview */}
          <div className="col-span-2 lg:col-span-1">
            <Link href="/dashboard" className="flex items-center gap-2.5 mb-3 group">
              <div className="w-8 h-8 rounded-[8px] bg-[#0F172A] flex items-center justify-center text-white font-semibold text-sm tracking-tight group-hover:bg-[#F97316] transition-colors">
                BR
              </div>
              <span className="text-xl font-semibold tracking-tight text-[#111827]">
                Bull<span className="text-[#F97316]">Run</span>
              </span>
            </Link>
            <p className="text-xs text-[#6B7280] leading-relaxed mb-4 font-normal">
              Modern high-speed trading and financial discovery platform. Real-time market data, interactive charts, and institutional-grade paper trading execution.
            </p>
            <div className="flex items-center gap-2 text-xs font-medium text-[#16A34A]">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              <span>Platform Systems Operational</span>
            </div>
          </div>

          {/* BULLRUN */}
          <div>
            <h4 className="text-xs font-semibold text-[#111827] tracking-wider uppercase mb-4">
              BullRun
            </h4>
            <ul className="space-y-2.5 text-xs text-[#6B7280] font-normal">
              <li>
                <button type="button" onClick={() => setActiveDocKey("about")} className="hover:text-[#111827] transition-colors text-left">
                  About Us
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("pricing")} className="hover:text-[#111827] transition-colors text-left">
                  Pricing &amp; Brokerage
                </button>
              </li>
              <li>
                <Link href="/explore#news" className="hover:text-[#111827] transition-colors">
                  Market Headlines
                </Link>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("support")} className="hover:text-[#111827] transition-colors text-left">
                  Help &amp; Support
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("trust")} className="hover:text-[#111827] transition-colors text-left">
                  Trust &amp; Safety
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("support")} className="hover:text-[#111827] transition-colors text-left">
                  Contact Support
                </button>
              </li>
            </ul>
          </div>

          {/* PRODUCTS */}
          <div>
            <h4 className="text-xs font-semibold text-[#111827] tracking-wider uppercase mb-4">
              Products
            </h4>
            <ul className="space-y-2.5 text-xs text-[#6B7280] font-normal">
              <li>
                <Link href="/stocks/NIFTY%2050" className="hover:text-[#111827] transition-colors">
                  Stocks &amp; Equities
                </Link>
              </li>
              <li>
                <Link href="/terminal" className="hover:text-[#111827] transition-colors flex items-center gap-1.5">
                  <span>Trading Terminal</span>
                  <span className="text-[10px] bg-[#FFF7ED] text-[#EA580C] px-1.5 py-0.5 rounded-[4px] font-medium">PRO</span>
                </Link>
              </li>
              <li>
                <Link href="/explore#etfs" className="hover:text-[#111827] transition-colors">
                  Exchange Traded Funds (ETFs)
                </Link>
              </li>
              <li>
                <Link href="/explore#bonds" className="hover:text-[#111827] transition-colors">
                  Bonds &amp; Fixed Income
                </Link>
              </li>
              <li>
                <Link href="/explore#ipo" className="hover:text-[#111827] transition-colors">
                  Initial Public Offerings (IPO)
                </Link>
              </li>
              <li>
                <Link href="/explore#commodities" className="hover:text-[#111827] transition-colors">
                  Commodities
                </Link>
              </li>
              <li>
                <Link href="/explore#screens" className="hover:text-[#111827] transition-colors">
                  Market Screener
                </Link>
              </li>
            </ul>
          </div>

          {/* TOOLS */}
          <div>
            <h4 className="text-xs font-semibold text-[#111827] tracking-wider uppercase mb-4">
              Tools &amp; Analytics
            </h4>
            <ul className="space-y-2.5 text-xs text-[#6B7280] font-normal">
              <li>
                <Link href="/terminal" className="hover:text-[#111827] transition-colors">
                  Trading Terminal
                </Link>
              </li>
              <li>
                <Link href="/explore#screens" className="hover:text-[#111827] transition-colors">
                  Technical Screens
                </Link>
              </li>
              <li>
                <Link href="/portfolio" className="hover:text-[#111827] transition-colors">
                  Portfolio Analytics
                </Link>
              </li>
              <li>
                <Link href="/watchlist" className="hover:text-[#111827] transition-colors">
                  Multi-Asset Watchlists
                </Link>
              </li>
              <li>
                <Link href="/admin/monitoring" className="hover:text-[#111827] transition-colors">
                  System Health &amp; Feeds
                </Link>
              </li>
            </ul>
          </div>

          {/* LEGAL */}
          <div>
            <h4 className="text-xs font-semibold text-[#111827] tracking-wider uppercase mb-4">
              Legal &amp; Compliance
            </h4>
            <ul className="space-y-2.5 text-xs text-[#6B7280] font-normal">
              <li>
                <button type="button" onClick={() => setActiveDocKey("terms")} className="hover:text-[#111827] transition-colors text-left">
                  Terms of Service
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("privacy")} className="hover:text-[#111827] transition-colors text-left">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("risk")} className="hover:text-[#111827] transition-colors text-left">
                  Risk Disclosure Document
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("risk")} className="hover:text-[#111827] transition-colors text-left">
                  Regulatory Disclaimers
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("security")} className="hover:text-[#111827] transition-colors text-left">
                  Cybersecurity Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActiveDocKey("security")} className="hover:text-[#111827] transition-colors text-left">
                  Investor Grievance Redressal
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Regulatory Risk Disclaimer Banner */}
        <div className="mt-10 pt-6 border-t border-[#E5E7EB] text-[11px] text-[#6B7280] leading-relaxed">
          <div className="flex items-start gap-2 mb-2 font-medium text-[#111827]">
            <ShieldCheck className="w-4 h-4 text-[#F97316] flex-shrink-0 mt-0.5" />
            <span className="font-semibold">Risk Disclosure on Derivatives &amp; Securities Trading</span>
          </div>
          <p>
            Securities trading and investment in equity shares, exchange-traded funds, mutual funds, and derivative instruments involve significant financial risk including loss of capital. Investors should independently assess market risk and consult certified financial advisors before transacting. BullRun provides simulated paper trading execution for education, algorithmic strategy validation, and real-time market data streaming.
          </p>
        </div>

        {/* Bottom Bar: Copyright & Platform Version */}
        <div className="mt-6 pt-6 border-t border-[#E5E7EB] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9CA3AF]">
          <div>
            © {new Date().getFullYear()} BullRun Technologies Inc. All rights reserved.
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 font-mono text-[11px]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
              BullRun Terminal v3.4.0 (Production)
            </span>
          </div>
        </div>
      </div>

      <Modal
        isOpen={Boolean(activeDoc)}
        onClose={() => setActiveDocKey(null)}
        title={activeDoc?.title}
        description={activeDoc?.subtitle}
      >
        <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
          {activeDoc?.body.map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
          <div className="pt-3 flex justify-end">
            <button
              type="button"
              onClick={() => setActiveDocKey(null)}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    </footer>
  );
}
