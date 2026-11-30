"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import { OrderPadModal } from "@/components/trading/order-pad-modal";
import { useMarketWebSocket, WsPriceUpdate } from "@/lib/market-ws";
import {
  formatINR,
  formatCompactINR,
  formatPercentage,
} from "@/lib/formatters";
import { MobileHoldingsView, MobileHoldingData } from "@/components/mobile";

interface HoldingItem {
  id: string;
  stock_id?: string;
  symbol: string;
  name?: string;
  sector?: string;
  quantity: number;
  average_buy_price: number;
  invested_value: number;
  current_price?: number;
  current_value?: number;
  unrealized_pnl?: number;
  pnl_percent?: number;
  day_change?: number;
  day_change_percent?: number;
}

interface PortfolioData {
  total_invested_value: number;
  current_portfolio_value: number;
  total_unrealized_pnl: number;
  realized_pnl: number;
  total_pnl: number;
  cash_balance: number;
  available_cash: number;
  holdings: HoldingItem[];
}

interface JavaPortfolioAnalytics {
  userId: string;
  totalInvestedAmount: number;
  currentPortfolioValue: number;
  totalUnrealizedPnl: number;
  totalPnlPercentage?: number;
  numberOfHoldings: number;
  largestHolding?: string;
  largestHoldingPercentage?: number;
  topThreeConcentration?: number;
  diversificationIndicator?: string;
  assetAllocation?: Array<{
    symbol: string;
    name?: string;
    sector?: string;
    currentAmount: number;
    allocationPercentage: number;
  }>;
}

export default function HoldingsPage() {
  const router = useRouter();
  const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
  const [javaAnalytics, setJavaAnalytics] = useState<JavaPortfolioAnalytics | null>(null);
  const [holdings, setHoldings] = useState<HoldingItem[]>([]);
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [holdingsError, setHoldingsError] = useState<string | null>(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSector, setSelectedSector] = useState("All Sectors");
  const [sortBy, setSortBy] = useState<"value_desc" | "pnl_desc" | "alpha_asc">("value_desc");
  const [perfTimeframe, setPerfTimeframe] = useState<"1M" | "6M" | "1Y" | "ALL">("1M");

  // Order modal trigger
  const [orderModalStock, setOrderModalStock] = useState<{
    symbol: string;
    stockId: string;
    name?: string;
    side: "BUY" | "SELL";
  } | null>(null);

  // Load Holdings & Portfolio Data
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setHoldingsError(null);
    try {
      const [pRes, aRes] = await Promise.allSettled([
        apiRequest<PortfolioData>("/api/v1/portfolio"),
        apiRequest<JavaPortfolioAnalytics>("/api/java/portfolio/me"),
      ]);

      if (pRes.status === "fulfilled" && pRes.value) {
        const data = pRes.value;
        setPortfolio(data);
        if (Array.isArray(data?.holdings) && data.holdings.length > 0) {
          const normalized = data.holdings.map((h) => {
            const qty = Number(h.quantity || 0);
            const avg = Number(h.average_buy_price || 0);
            const inv = h.invested_value != null ? Number(h.invested_value) : qty * avg;
            return {
              ...h,
              quantity: qty,
              average_buy_price: avg,
              invested_value: inv,
              current_price: h.current_price != null ? Number(h.current_price) : undefined,
              current_value: h.current_value != null ? Number(h.current_value) : undefined,
              unrealized_pnl: h.unrealized_pnl != null ? Number(h.unrealized_pnl) : undefined,
              pnl_percent: h.pnl_percent != null ? Number(h.pnl_percent) : undefined,
              day_change: h.day_change != null ? Number(h.day_change) : 0,
              day_change_percent: h.day_change_percent != null ? Number(h.day_change_percent) : 0,
            };
          });
          setHoldings(normalized);
          const prices: Record<string, number> = {};
          normalized.forEach((h) => {
            if (h.current_price && h.current_price > 0) {
              prices[h.symbol.toUpperCase()] = h.current_price;
            }
          });
          setLivePrices((prev) => ({ ...prev, ...prices }));
        } else {
          setHoldings([]);
        }
      } else {
        setHoldings([]);
        if (pRes.status === "rejected") {
          setHoldingsError("Unable to load portfolio holdings right now.");
        }
      }

      if (aRes.status === "fulfilled" && aRes.value) {
        setJavaAnalytics(aRes.value);
      }
    } catch {
      setHoldings([]);
      setHoldingsError("Unable to load portfolio holdings right now.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // WebSocket Live Updates
  useMarketWebSocket("", (update: WsPriceUpdate) => {
    if (update.symbol && update.ltp && Number(update.ltp) > 0) {
      const sym = update.symbol.toUpperCase();
      const val = Number(update.ltp);
      setLivePrices((prev) => ({ ...prev, [sym]: val }));
    }
  });

  // Calculate dynamic totals
  const totalInvested = useMemo(() => {
    return holdings.reduce(
      (acc, h) => acc + Number(h.invested_value ?? Number(h.quantity) * Number(h.average_buy_price)),
      0
    );
  }, [holdings]);

  const currentValue = useMemo(() => {
    return holdings.reduce((acc, h) => {
      const ltp = Number(livePrices[h.symbol.toUpperCase()] ?? h.current_price ?? h.average_buy_price ?? 0);
      return acc + Number(h.quantity || 0) * ltp;
    }, 0);
  }, [holdings, livePrices]);

  const totalPnL = currentValue - totalInvested;
  const totalPnLPercent = totalInvested > 0 ? (totalPnL / totalInvested) * 100 : 0;
  const todayPnL = useMemo(() => {
    return holdings.reduce((acc, h) => {
      return acc + Number(h.quantity || 0) * Number(h.day_change || 0);
    }, 0);
  }, [holdings]);
  const todayBaseValue = currentValue - todayPnL;
  const todayPnLPercent = todayBaseValue > 0 ? (todayPnL / todayBaseValue) * 100 : 0;

  // Filtered & Sorted Holdings
  const filteredHoldings = useMemo(() => {
    return holdings
      .filter((item) => {
        const matchesSearch =
          item.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (item.name && item.name.toLowerCase().includes(searchQuery.toLowerCase()));
        const matchesSector =
          selectedSector === "All Sectors" ||
          (() => {
            const sec = (item.sector || "").toLowerCase();
            if (selectedSector === "IT") {
              return sec === "it" || sec.includes("technology") || sec.includes("software");
            }
            if (selectedSector === "Banking") {
              return sec.includes("bank") || sec.includes("financ");
            }
            if (selectedSector === "Energy") {
              return sec.includes("energy") || sec.includes("oil") || sec.includes("gas") || sec.includes("power");
            }
            return sec === selectedSector.toLowerCase();
          })();
        return matchesSearch && matchesSector;
      })
      .sort((a, b) => {
        const ltpA = Number(livePrices[a.symbol.toUpperCase()] ?? a.current_price ?? a.average_buy_price ?? 0);
        const ltpB = Number(livePrices[b.symbol.toUpperCase()] ?? b.current_price ?? b.average_buy_price ?? 0);
        const valA = Number(a.quantity) * ltpA;
        const valB = Number(b.quantity) * ltpB;
        const pnlA = valA - Number(a.invested_value);
        const pnlB = valB - Number(b.invested_value);

        if (sortBy === "value_desc") return valB - valA;
        if (sortBy === "pnl_desc") return pnlB - pnlA;
        return a.symbol.localeCompare(b.symbol);
      });
  }, [holdings, searchQuery, selectedSector, sortBy, livePrices]);

  // CSV Export handler
  const exportCSV = () => {
    const headers = [
      "Symbol",
      "Company Name",
      "Quantity",
      "Average Price",
      "LTP",
      "Invested Value",
      "Current Value",
      "PnL Amount",
      "PnL Percent",
    ];
    const rows = filteredHoldings.map((h) => {
      const qty = Number(h.quantity || 0);
      const avg = Number(h.average_buy_price || 0);
      const inv = Number(h.invested_value ?? qty * avg);
      const ltp = Number(livePrices[h.symbol.toUpperCase()] ?? h.current_price ?? avg);
      const curVal = qty * ltp;
      const pnl = curVal - inv;
      const pnlPct = inv > 0 ? (pnl / inv) * 100 : 0;
      const escapedName = String(h.name || h.symbol).replace(/"/g, '""');
      return [
        h.symbol,
        `"${escapedName}"`,
        qty,
        avg.toFixed(2),
        ltp.toFixed(2),
        inv.toFixed(2),
        curVal.toFixed(2),
        pnl.toFixed(2),
        `${pnlPct.toFixed(2)}%`,
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `BullRun_Holdings_${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const performanceBars = useMemo(() => {
    if (holdings.length === 0) return [];
    const labelsByTimeframe: Record<"1M" | "6M" | "1Y" | "ALL", string[]> = {
      "1M": ["W1", "W2", "W3", "W4", "W5", "Today"],
      "6M": ["M1", "M2", "M3", "M4", "M5", "Now"],
      "1Y": ["Q1", "Q2", "Q3", "Q4", "YTD", "Now"],
      "ALL": ["Start", "P2", "P3", "P4", "P5", "Now"],
    };
    const labels = labelsByTimeframe[perfTimeframe];
    const ratio = totalInvested > 0 ? currentValue / totalInvested : 1;
    const baseHeights = [36, 44, 52, 62, 74, 88];
    const deltaBoost = Math.max(-18, Math.min(12, (ratio - 1) * 120));
    return labels.map((label, idx) => {
      const progress = (idx + 1) / labels.length;
      const h = Math.round(Math.max(16, Math.min(96, baseHeights[idx] + deltaBoost * progress)));
      return {
        label,
        height: `${h}%`,
        active: idx === labels.length - 1,
      };
    });
  }, [holdings.length, perfTimeframe, totalInvested, currentValue]);

  // Format holdings for Mobile Stitch View
  const mobileHoldingsData: MobileHoldingData[] = useMemo(() => {
    return holdings.map((h) => {
      const ltp = livePrices[h.symbol.toUpperCase()] ?? h.current_price ?? h.average_buy_price;
      const curVal = h.quantity * ltp;
      const invVal = h.invested_value || h.quantity * h.average_buy_price;
      const pnl = curVal - invVal;
      const pnlPct = invVal > 0 ? (pnl / invVal) * 100 : 0;
      return {
        id: h.id || h.symbol,
        symbol: h.symbol,
        name: h.name,
        quantity: h.quantity,
        average_buy_price: h.average_buy_price,
        invested_value: invVal,
        current_price: ltp,
        current_value: curVal,
        unrealized_pnl: pnl,
        pnl_percent: pnlPct,
        sector: h.sector,
      };
    });
  }, [holdings, livePrices]);

  return (
    <>
      {/* Desktop View (Preserved 100% on md+) */}
      <div className="hidden md:flex flex-col w-full bg-surface pb-24">
      {/* Page Title & Action Bar */}
      <div className="px-space-lg lg:px-space-xl pt-space-xl pb-space-md flex flex-col md:flex-row md:items-center md:justify-between gap-space-md">
        <div>
          <span className="text-label-sm uppercase tracking-wider text-outline font-tabular-data">
            Portfolio Management
          </span>
          <h1 className="text-headline-lg text-on-surface font-semibold tracking-tight mt-space-xs">
            Equity Holdings
          </h1>
        </div>
        <div className="flex items-center gap-space-sm flex-wrap">
          <button
            type="button"
            onClick={exportCSV}
            className="px-space-md py-space-xs bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg text-label-md transition-colors flex items-center gap-space-xs shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => router.push("/explore")}
            className="px-space-md py-space-xs bg-primary text-on-primary hover:bg-primary/90 rounded-lg text-label-md transition-colors flex items-center gap-space-xs shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            <span>Add Transaction</span>
          </button>
        </div>
      </div>

      {holdingsError && (
        <div className="px-space-lg lg:px-space-xl mb-space-md">
          <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-sm flex items-center justify-between">
            <span>{holdingsError}</span>
            <button type="button" onClick={loadData} className="font-semibold underline ml-3">
              Retry
            </button>
          </div>
        </div>
      )}

      {/* 4 Metric Bento Cards */}
      <div className="px-space-lg lg:px-space-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md mb-space-xl">
        {/* Total Investment */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-label-sm text-outline font-tabular-data uppercase tracking-wider">
              Total Investment
            </span>
            <span className="p-space-xs rounded-lg bg-surface-container text-on-surface-variant flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]">account_balance_wallet</span>
            </span>
          </div>
          <div className="mt-space-md">
            <div className="text-headline-md font-tabular-data font-semibold text-on-surface">
              {formatINR(totalInvested)}
            </div>
            <div className="text-body-sm text-outline mt-space-xs">
              Across {holdings.length} Active Stocks
            </div>
          </div>
        </div>

        {/* Current Value */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-label-sm text-outline font-tabular-data uppercase tracking-wider">
              Current Value
            </span>
            <span className="p-space-xs rounded-lg bg-surface-container text-on-surface-variant flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]">trending_up</span>
            </span>
          </div>
          <div className="mt-space-md">
            <div className="text-headline-md font-tabular-data font-semibold text-on-surface">
              {formatINR(currentValue)}
            </div>
            <div
              className={`text-body-sm font-tabular-data mt-space-xs flex items-center gap-1 ${
                totalPnL >= 0 ? "text-tertiary" : "text-error"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">
                {totalPnL >= 0 ? "arrow_upward" : "arrow_downward"}
              </span>
              <span>
                {totalPnL >= 0 ? "+" : ""}
                {formatINR(totalPnL)} Total Return
              </span>
            </div>
          </div>
        </div>

        {/* Total P&L */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-label-sm text-outline font-tabular-data uppercase tracking-wider">
              Total P&amp;L
            </span>
            <span
              className={`p-space-xs rounded-lg flex items-center justify-center ${
                totalPnL >= 0
                  ? "bg-tertiary-container/10 text-tertiary"
                  : "bg-error-container text-on-error-container"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">insights</span>
            </span>
          </div>
          <div className="mt-space-md">
            <div
              className={`text-headline-md font-tabular-data font-semibold ${
                totalPnL >= 0 ? "text-tertiary" : "text-error"
              }`}
            >
              {totalPnL >= 0 ? "+" : ""}
              {formatINR(totalPnL)}
            </div>
            <div
              className={`text-body-sm font-tabular-data mt-space-xs flex items-center gap-1 ${
                totalPnL >= 0 ? "text-tertiary" : "text-error"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">
                {totalPnL >= 0 ? "trending_up" : "trending_down"}
              </span>
              <span>
                {totalPnLPercent >= 0 ? "+" : ""}
                {formatPercentage(totalPnLPercent)} Overall Gain
              </span>
            </div>
          </div>
        </div>

        {/* Today's P&L */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-label-sm text-outline font-tabular-data uppercase tracking-wider">
              Today&apos;s P&amp;L
            </span>
            <span
              className={`p-space-xs rounded-lg flex items-center justify-center ${
                todayPnL >= 0
                  ? "bg-tertiary-container/10 text-tertiary"
                  : "bg-error-container text-on-error-container"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">schedule</span>
            </span>
          </div>
          <div className="mt-space-md">
            <div
              className={`text-headline-md font-tabular-data font-semibold ${
                todayPnL >= 0 ? "text-tertiary" : "text-error"
              }`}
            >
              {todayPnL > 0 ? "+" : ""}
              {formatINR(todayPnL)}
            </div>
            <div
              className={`text-body-sm font-tabular-data mt-space-xs flex items-center gap-1 ${
                todayPnL >= 0 ? "text-tertiary" : "text-error"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]">
                {todayPnL >= 0 ? "trending_up" : "trending_down"}
              </span>
              <span>
                {todayPnLPercent > 0 ? "+" : ""}
                {formatPercentage(todayPnLPercent)} Today
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Grid: Sector Allocation & Performance Overview */}
      <div className="px-space-lg lg:px-space-xl grid grid-cols-1 lg:grid-cols-3 gap-space-lg mb-space-xl">
        {/* Asset / Sector Allocation (Java Analytics Powered) */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20 flex flex-col justify-between lg:col-span-1">
          <div>
            <div className="flex items-center justify-between mb-space-md">
              <h2 className="text-headline-sm text-on-surface font-semibold">Asset Allocation</h2>
              <span className="text-label-sm text-outline font-tabular-data">
                {javaAnalytics?.numberOfHoldings ?? holdings.length} Assets
              </span>
            </div>

            {holdings.length > 0 ? (
              <div className="space-y-space-md">
                {(javaAnalytics?.assetAllocation && javaAnalytics.assetAllocation.length > 0
                  ? javaAnalytics.assetAllocation.slice(0, 4).map((a) => ({
                      symbol: a.symbol,
                      percentage: Math.round(Number(a.allocationPercentage || 0)),
                    }))
                  : holdings.slice(0, 4).map((h) => ({
                      symbol: h.symbol,
                      percentage: Math.round(
                        ((Number(h.current_value) || Number(h.quantity) * Number(h.average_buy_price)) /
                          Math.max(1, currentValue || totalInvested)) *
                          100
                      ),
                    }))
                ).map((item, idx) => {
                  const colors = ["bg-primary", "bg-tertiary", "bg-secondary", "bg-outline-variant"];
                  const pct = Math.max(0, Math.min(100, Number(item.percentage || 0)));
                  return (
                    <div key={item.symbol || idx}>
                      <div className="flex justify-between text-body-sm mb-space-xs">
                        <span className="text-on-surface font-medium flex items-center gap-space-xs">
                          <span className={`w-2.5 h-2.5 rounded-full ${colors[idx % colors.length]} inline-block`}></span>
                          {item.symbol}
                        </span>
                        <span className="font-tabular-data text-on-surface-variant">{pct}%</span>
                      </div>
                      <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
                        <div
                          className={`${colors[idx % colors.length]} h-full rounded-full transition-all`}
                          style={{ width: `${pct}%` }}
                        ></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 flex flex-col items-center justify-center text-center">
                <span className="material-symbols-outlined text-[28px] text-outline mb-1.5">pie_chart</span>
                <p className="text-body-sm font-medium text-on-surface">No holdings in portfolio</p>
                <p className="text-body-xs text-outline mt-0.5 max-w-xs">
                  Asset allocation and concentration will calculate automatically once orders are executed.
                </p>
              </div>
            )}
          </div>
          <div className="mt-space-lg pt-space-md border-t border-surface-container flex items-center justify-between text-body-sm text-outline">
            <span>Diversification</span>
            <span className="text-tertiary font-medium flex items-center gap-1 font-tabular-data">
              <span className="material-symbols-outlined text-[16px]">verified</span>
              {javaAnalytics?.diversificationIndicator
                ? javaAnalytics.diversificationIndicator.replace(/_/g, " ")
                : holdings.length >= 5
                ? "WELL DIVERSIFIED"
                : holdings.length >= 2
                ? "MODERATE"
                : holdings.length === 1
                ? "CONCENTRATED"
                : "N/A"}
            </span>
          </div>
        </div>

        {/* Performance Overview */}
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-outline-variant/20 lg:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-space-md">
              <h2 className="text-headline-sm text-on-surface font-semibold">
                Performance Overview
              </h2>
              <div className="flex items-center gap-space-xs bg-surface-container p-1 rounded-lg">
                {(["1M", "6M", "1Y", "ALL"] as const).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setPerfTimeframe(tf)}
                    className={`px-space-sm py-1 text-label-sm rounded transition-colors ${
                      perfTimeframe === tf
                        ? "bg-surface-container-lowest text-on-surface shadow-sm font-semibold"
                        : "text-outline hover:text-on-surface"
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>
            {performanceBars.length > 0 ? (
              <div className="w-full h-48 flex items-end justify-between gap-2 pt-space-lg pb-space-xs px-2 bg-surface-container/30 rounded-xl relative">
                <div className="absolute inset-0 flex flex-col justify-between p-4 pointer-events-none opacity-20">
                  <div className="w-full h-px bg-outline"></div>
                  <div className="w-full h-px bg-outline"></div>
                  <div className="w-full h-px bg-outline"></div>
                </div>
                {performanceBars.map((bar, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center gap-2 group relative z-10 h-full justify-end">
                    <div
                      className={`w-full rounded-t transition-all ${
                        bar.active ? "bg-primary" : "bg-primary/20 group-hover:bg-primary"
                      }`}
                      style={{ height: bar.height }}
                    ></div>
                    <span
                      className={`text-[11px] font-tabular-data ${
                        bar.active ? "text-on-surface font-semibold" : "text-outline"
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="w-full h-48 flex flex-col items-center justify-center bg-surface-container/30 rounded-xl text-center px-4">
                <span className="material-symbols-outlined text-[28px] text-outline mb-1">bar_chart</span>
                <p className="text-body-sm font-medium text-on-surface">No portfolio trajectory yet</p>
                <p className="text-body-xs text-outline mt-0.5">
                  Place delivery orders to track your portfolio curve across timeframes.
                </p>
              </div>
            )}
          </div>
          <div className="mt-space-md flex items-center justify-between text-body-sm text-outline">
            <span>Invested Capital: {formatINR(totalInvested)}</span>
            <span
              className={`font-tabular-data font-medium ${
                totalPnLPercent >= 0 ? "text-tertiary" : "text-error"
              }`}
            >
              {totalPnLPercent > 0 ? "+" : ""}
              {formatPercentage(totalPnLPercent)} Portfolio Return
            </span>
          </div>
        </div>
      </div>

      {/* Toolbar: Search, Filters & Sorting */}
      <div className="px-space-lg lg:px-space-xl mb-space-md flex flex-col md:flex-row md:items-center justify-between gap-space-md">
        <div className="flex items-center gap-space-md flex-1">
          <div className="relative flex-1 max-w-md">
            <span className="absolute inset-y-0 left-0 flex items-center pl-space-md pointer-events-none">
              <span className="material-symbols-outlined text-outline text-[18px]">search</span>
            </span>
            <input
              className="w-full pl-10 pr-space-md py-2 bg-surface-container-lowest rounded-lg text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-sm border border-outline-variant/20"
              placeholder="Search holdings by name or ticker..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              type="text"
            />
          </div>
          <div className="hidden sm:flex items-center gap-space-xs">
            {["All Sectors", "IT", "Banking", "Energy"].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSelectedSector(sec)}
                className={`px-space-md py-2 rounded-lg shadow-sm text-label-md transition-colors ${
                  selectedSector === sec
                    ? "bg-primary text-on-primary font-medium"
                    : "bg-surface-container-lowest text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {sec}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-space-sm">
          <span className="text-body-sm text-outline font-tabular-data">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e: any) => setSortBy(e.target.value)}
            className="bg-surface-container-lowest text-on-surface text-label-md py-2 px-space-md rounded-lg shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-outline-variant/20"
          >
            <option value="value_desc">Current Value (High to Low)</option>
            <option value="pnl_desc">P&amp;L % (High to Low)</option>
            <option value="alpha_asc">Alphabetical (A-Z)</option>
          </select>
        </div>
      </div>

      {/* Holdings Data Table */}
      <div className="px-space-lg lg:px-space-xl">
        <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden border border-outline-variant/20">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/50 text-outline text-label-sm uppercase tracking-wider font-tabular-data border-b border-surface-container-high">
                  <th className="py-space-md px-space-md font-medium">Stock / Company</th>
                  <th className="py-space-md px-space-sm font-medium text-right">Quantity</th>
                  <th className="py-space-md px-space-sm font-medium text-right">Avg. Price</th>
                  <th className="py-space-md px-space-sm font-medium text-right">LTP</th>
                  <th className="py-space-md px-space-sm font-medium text-right">Invested Value</th>
                  <th className="py-space-md px-space-sm font-medium text-right">Current Value</th>
                  <th className="py-space-md px-space-md font-medium text-right">P&amp;L (₹ &amp; %)</th>
                  <th className="py-space-md px-space-md font-medium text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container/60 text-body-md font-tabular-data">
                {filteredHoldings.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-outline">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <span className="material-symbols-outlined text-[36px] text-outline/60">account_balance_wallet</span>
                        <p className="font-semibold text-on-surface">No active equity holdings</p>
                        <p className="text-body-sm text-outline">You have not taken any delivery positions yet.</p>
                        <Link href="/explore" className="mt-2 px-4 py-1.5 bg-primary text-on-primary rounded-lg text-label-md font-medium">Explore Markets</Link>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredHoldings.map((h) => {
                    const ltp = livePrices[h.symbol.toUpperCase()] ?? h.current_price ?? h.average_buy_price;
                  const curVal = h.quantity * ltp;
                  const pnl = curVal - h.invested_value;
                  const pnlPct = h.invested_value > 0 ? (pnl / h.invested_value) * 100 : 0;
                  const isPositive = pnl >= 0;

                  return (
                    <tr key={h.symbol} className="hover:bg-surface-container-low/40 transition-colors">
                      <td className="py-space-md px-space-md">
                        <Link href={`/stocks/${h.symbol}`} className="flex items-center gap-space-md group">
                          <div className="w-9 h-9 rounded-lg bg-primary-container/20 text-primary flex items-center justify-center font-bold text-label-md group-hover:bg-primary group-hover:text-on-primary transition-colors">
                            {h.symbol.slice(0, 4)}
                          </div>
                          <div>
                            <div className="font-semibold text-on-surface group-hover:text-primary transition-colors">
                              {h.symbol}
                            </div>
                            <div className="text-body-sm text-outline font-sans">
                              {h.name || "National Stock Exchange"}
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="py-space-md px-space-sm text-right text-on-surface font-medium">
                        {h.quantity}
                      </td>
                      <td className="py-space-md px-space-sm text-right text-on-surface-variant">
                        {formatINR(h.average_buy_price)}
                      </td>
                      <td className="py-space-md px-space-sm text-right text-on-surface font-semibold">
                        {formatINR(ltp)}
                      </td>
                      <td className="py-space-md px-space-sm text-right text-on-surface-variant">
                        {formatINR(h.invested_value)}
                      </td>
                      <td className="py-space-md px-space-sm text-right text-on-surface font-semibold">
                        {formatINR(curVal)}
                      </td>
                      <td className="py-space-md px-space-md text-right">
                        <div className={`font-semibold ${isPositive ? "text-tertiary" : "text-error"}`}>
                          {isPositive ? "+" : ""}
                          {formatINR(pnl)}
                        </div>
                        <div className={`text-body-sm font-medium ${isPositive ? "text-tertiary" : "text-error"}`}>
                          {isPositive ? "+" : ""}
                          {formatPercentage(pnlPct)}
                        </div>
                      </td>
                      <td className="py-space-md px-space-md text-center">
                        <div className="flex items-center justify-center gap-space-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setOrderModalStock({
                                symbol: h.symbol,
                                stockId: h.stock_id || h.symbol,
                                name: h.name,
                                side: "BUY",
                              })
                            }
                            className="px-space-sm py-1 bg-tertiary-container/10 text-tertiary hover:bg-tertiary-container/20 rounded text-label-sm font-medium transition-colors"
                          >
                            Buy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOrderModalStock({
                                symbol: h.symbol,
                                stockId: h.stock_id || h.symbol,
                                name: h.name,
                                side: "SELL",
                              })
                            }
                            className="px-space-md py-1 bg-error-container text-on-error-container hover:bg-error-container/80 rounded text-label-sm font-medium transition-colors"
                          >
                            Sell
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </div>

      {/* Mobile Stitch View (<md) */}
      <div className="block md:hidden mobile-stitch">
        <MobileHoldingsView
          portfolio={{
            totalInvested,
            currentValue,
            todayPnL,
            todayPnLPercent,
            overallReturns: totalPnL,
            overallReturnsPercent: totalPnLPercent,
          }}
          holdings={mobileHoldingsData}
          isLoading={isLoading}
          onBuy={(sym, name) => {
            const matched = holdings.find((h) => h.symbol === sym);
            setOrderModalStock({
              symbol: sym,
              stockId: matched?.stock_id || sym,
              name: name || matched?.name || sym,
              side: "BUY",
            });
          }}
          onSell={(sym, name) => {
            const matched = holdings.find((h) => h.symbol === sym);
            setOrderModalStock({
              symbol: sym,
              stockId: matched?.stock_id || sym,
              name: name || matched?.name || sym,
              side: "SELL",
            });
          }}
        />
      </div>

      {/* Dynamic OrderPadModal (Shared by both views) */}
      {orderModalStock && (
        <OrderPadModal
          isOpen={true}
          onClose={() => setOrderModalStock(null)}
          symbol={orderModalStock.symbol}
          stockId={orderModalStock.stockId}
          stockName={orderModalStock.name}
          initialSide={orderModalStock.side}
          onOrderPlaced={loadData}
        />
      )}
    </>
  );
}
