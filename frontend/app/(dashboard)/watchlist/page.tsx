"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import { OrderPadModal } from "@/components/trading/order-pad-modal";
import { useMarketWebSocket, WsPriceUpdate } from "@/lib/market-ws";
import {
  formatINR,
  formatPercentage,
  formatCompactINR,
} from "@/lib/formatters";

interface WatchlistItem {
  id: string;
  stock_id?: string;
  symbol: string;
  stock?: {
    id: string;
    symbol: string;
    name: string;
    exchange_code?: string;
    ltp?: number | string | null;
    day_change?: number | string | null;
    day_change_percent?: number | string | null;
    volume?: number | null;
  };
  name?: string;
  exchange?: string;
  price?: number;
  change?: number;
  change_percent?: number;
  volume?: string;
  market_cap?: string;
  range_low?: number;
  range_high?: number;
}

interface WatchlistData {
  id: string;
  name: string;
  items: WatchlistItem[];
}

function normalizeWatchlistData(rawList: any[]): WatchlistData[] {
  return (rawList || []).map((wl) => ({
    id: String(wl.id),
    name: String(wl.name || "Watchlist"),
    items: (wl.items || []).map((item: any) => {
      const s = item.stock || {};
      const sym = String(s.symbol || item.symbol || "").toUpperCase();
      const rawLtp = s.ltp ?? item.price;
      const numLtp = rawLtp !== undefined && rawLtp !== null && Number(rawLtp) > 0 ? Number(rawLtp) : undefined;
      return {
        id: String(item.id),
        stock_id: String(item.stock_id || s.id || sym),
        symbol: sym,
        stock: s.symbol ? s : undefined,
        name: s.name || item.name || sym,
        exchange: s.exchange_code || item.exchange || "NSE",
        price: numLtp,
        change: s.day_change !== undefined && s.day_change !== null ? Number(s.day_change) : item.change,
        change_percent:
          s.day_change_percent !== undefined && s.day_change_percent !== null
            ? Number(s.day_change_percent)
            : item.change_percent,
        volume:
          s.volume !== undefined && s.volume !== null
            ? Number(s.volume).toLocaleString("en-IN")
            : item.volume,
        market_cap: item.market_cap,
        range_low: item.range_low,
        range_high: item.range_high,
      };
    }),
  }));
}

export default function WatchlistPage() {
  const router = useRouter();

  const [watchlists, setWatchlists] = useState<WatchlistData[]>([]);
  const [activeWatchlistId, setActiveWatchlistId] = useState<string | null>(null);
  const [liveQuotes, setLiveQuotes] = useState<
    Record<string, { ltp: number; change: number; change_percent: number }>
  >({});
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newWatchlistName, setNewWatchlistName] = useState("");
  const [addStockModalOpen, setAddStockModalOpen] = useState(false);
  const [stockSearchQuery, setStockSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: "error" | "success"; text: string } | null>(null);

  // Filter & Sort
  const [filterQuery, setFilterQuery] = useState("");
  const [sortBy, setSortBy] = useState<"default" | "change" | "price">("default");

  // Order pad modal
  const [orderModalStock, setOrderModalStock] = useState<{
    symbol: string;
    stockId: string;
    name?: string;
    side: "BUY" | "SELL";
  } | null>(null);

  // Load Watchlists
  const loadWatchlists = useCallback(async () => {
    setIsLoading(true);
    try {
      const rawData = await apiRequest<any[]>("/api/v1/watchlists");
      const data = normalizeWatchlistData(rawData || []);
      setWatchlists(data);
      setActiveWatchlistId((prev) =>
        prev && data.some((w) => w.id === prev) ? prev : (data[0]?.id ?? null)
      );

      // Fetch quotes
      const allSymbols = Array.from(
        new Set(
          data.flatMap((w) =>
            w.items.map((i) => i.symbol).filter((s): s is string => Boolean(s))
          )
        )
      );

      if (allSymbols.length > 0) {
        try {
          const quotes = await apiRequest<Record<string, any>>(
            `/api/v1/market/quotes?symbols=${encodeURIComponent(allSymbols.join(","))}`
          );
          if (quotes) {
            const mapped: Record<string, { ltp: number; change: number; change_percent: number }> = {};
            Object.entries(quotes).forEach(([sym, q]: [string, any]) => {
              if (q && Number(q.ltp) > 0) {
                mapped[sym.toUpperCase()] = {
                  ltp: Number(q.ltp),
                  change: Number(q.change || 0),
                  change_percent: Number(q.change_percent || 0),
                };
              }
            });
            setLiveQuotes(mapped);
          }
        } catch {
          // Silently continue with backend stock quotes
        }
      }
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || "Failed to load watchlists. Sign in to view saved watchlists." });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWatchlists();
  }, [loadWatchlists]);

  // WebSocket Live Updates
  useMarketWebSocket("", (update: WsPriceUpdate) => {
    if (update.symbol && update.ltp) {
      const sym = update.symbol.toUpperCase();
      setLiveQuotes((prev) => ({
        ...prev,
        [sym]: {
          ltp: Number(update.ltp),
          change: update.change !== undefined ? Number(update.change) : prev[sym]?.change ?? 0,
          change_percent:
            update.change_percent !== undefined
              ? Number(update.change_percent)
              : prev[sym]?.change_percent ?? 0,
        },
      }));
    }
  });

  // Current active watchlist
  const activeWatchlist = useMemo(() => {
    return watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0];
  }, [watchlists, activeWatchlistId]);

  // Filtered & sorted items
  const displayedItems = useMemo(() => {
    if (!activeWatchlist) return [];
    let items = [...activeWatchlist.items];

    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase();
      items = items.filter(
        (i) =>
          i.symbol.toLowerCase().includes(q) ||
          (i.name && i.name.toLowerCase().includes(q)) ||
          (i.stock?.name && i.stock.name.toLowerCase().includes(q))
      );
    }

    if (sortBy === "change") {
      items.sort((a, b) => {
        const chgA = liveQuotes[a.symbol.toUpperCase()]?.change_percent ?? a.change_percent ?? 0;
        const chgB = liveQuotes[b.symbol.toUpperCase()]?.change_percent ?? b.change_percent ?? 0;
        return chgB - chgA;
      });
    } else if (sortBy === "price") {
      items.sort((a, b) => {
        const prA = liveQuotes[a.symbol.toUpperCase()]?.ltp ?? a.price ?? 0;
        const prB = liveQuotes[b.symbol.toUpperCase()]?.ltp ?? b.price ?? 0;
        return prB - prA;
      });
    }

    return items;
  }, [activeWatchlist, filterQuery, sortBy, liveQuotes]);

  // Create Watchlist
  const handleCreateWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWatchlistName.trim()) return;
    setActionBanner(null);
    try {
      const res = await apiRequest<any>("/api/v1/watchlists", {
        method: "POST",
        body: { name: newWatchlistName.trim() },
      });
      if (res?.id) {
        const normalized = normalizeWatchlistData([res])[0];
        setWatchlists((prev) => [...prev, normalized]);
        setActiveWatchlistId(normalized.id);
        setActionBanner({ type: "success", text: `Watchlist "${normalized.name}" created.` });
      }
      setNewWatchlistName("");
      setCreateModalOpen(false);
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || "Failed to create watchlist." });
    }
  };

  // Delete Watchlist
  const handleDeleteWatchlist = async () => {
    if (!activeWatchlist) return;
    setActionBanner(null);
    try {
      await apiRequest(`/api/v1/watchlists/${activeWatchlist.id}`, { method: "DELETE" });
      setWatchlists((prev) => {
        const remaining = prev.filter((w) => w.id !== activeWatchlist.id);
        setActiveWatchlistId(remaining[0]?.id || null);
        return remaining;
      });
      setActionBanner({ type: "success", text: `Deleted "${activeWatchlist.name}".` });
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || "Failed to delete watchlist." });
    } finally {
      setConfirmDeleteOpen(false);
      setActionsMenuOpen(false);
    }
  };

  // Remove Stock from Watchlist
  const handleRemoveStock = async (itemId: string, stockId: string | undefined, symbol: string) => {
    if (!activeWatchlist) return;
    setActionBanner(null);
    try {
      await apiRequest(
        `/api/v1/watchlists/${activeWatchlist.id}/items/${encodeURIComponent(stockId || itemId)}`,
        { method: "DELETE" }
      );
      setWatchlists((prev) =>
        prev.map((w) =>
          w.id === activeWatchlist.id
            ? { ...w, items: w.items.filter((i) => i.id !== itemId && i.symbol !== symbol) }
            : w
        )
      );
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || `Failed to remove ${symbol}.` });
    }
  };

  // Search Stocks for Adding
  const searchStocks = async (q: string) => {
    setStockSearchQuery(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const res = await apiRequest<any[]>(`/api/v1/stocks?search=${encodeURIComponent(q)}&limit=8`);
      setSearchResults(res || []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // Add stock to active watchlist
  const handleAddStock = async (stock: any) => {
    if (!activeWatchlist) return;
    const sym = String(stock.symbol || "").toUpperCase();
    const targetStockId = stock.id || sym;
    setActionBanner(null);
    try {
      const updated = await apiRequest<any>(`/api/v1/watchlists/${activeWatchlist.id}/items`, {
        method: "POST",
        body: { stock_id: targetStockId },
      });
      if (updated?.items) {
        const normalized = normalizeWatchlistData([updated])[0];
        setWatchlists((prev) => prev.map((w) => (w.id === normalized.id ? normalized : w)));
      } else {
        await loadWatchlists();
      }
      setAddStockModalOpen(false);
      setStockSearchQuery("");
      setActionBanner({ type: "success", text: `Added ${sym} to ${activeWatchlist.name}.` });
    } catch (err: any) {
      setActionBanner({ type: "error", text: err?.message || `Failed to add ${sym} to watchlist.` });
    }
  };

  // Export CSV
  const exportCSV = () => {
    if (!activeWatchlist) return;
    const headers = ["Symbol", "Company Name", "Exchange", "LTP", "Change", "Change %", "Volume"];
    const rows = displayedItems.map((i) => {
      const q = liveQuotes[i.symbol.toUpperCase()];
      const ltp = q?.ltp ?? i.price;
      const chg = q?.change ?? i.change ?? 0;
      const chgPct = q?.change_percent ?? i.change_percent ?? 0;
      return [
        i.symbol,
        `"${i.name || i.stock?.name || i.symbol}"`,
        i.exchange || "NSE",
        ltp !== undefined ? ltp.toFixed(2) : "—",
        chg.toFixed(2),
        `${chgPct.toFixed(2)}%`,
        i.volume || "N/A",
      ];
    });

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `BullRun_${activeWatchlist.name.replace(/\s+/g, "_")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setActionsMenuOpen(false);
  };

  return (
    <div className="flex flex-col w-full bg-surface pb-20">
      {/* Top Banner / Header Segment */}
      <div className="px-space-lg lg:px-space-xl pt-space-xl pb-space-lg flex flex-col md:flex-row md:items-center justify-between gap-space-lg bg-surface-container-lowest border-b border-outline-variant/20 shadow-sm">
        <div className="flex flex-col gap-space-xs">
          <div className="flex items-center gap-space-sm">
            <span className="text-label-sm font-label-sm text-primary uppercase tracking-wider px-space-sm py-space-xs bg-primary-fixed rounded-full font-medium">
              Real-time Watcher
            </span>
            <span className="text-body-sm text-outline">• Live Streaming</span>
          </div>
          <h1 className="text-headline-lg text-on-surface font-semibold tracking-tight">Market Watchlists</h1>
          <p className="text-body-md text-on-surface-variant max-w-2xl">
            Monitor your curated asset baskets, live order flows, and high-frequency technical indicators across NSE &amp; BSE exchanges.
          </p>
        </div>
        <div className="flex items-center gap-space-md flex-wrap">
          <button
            onClick={() => setCreateModalOpen(true)}
            className="flex items-center gap-space-xs px-space-md py-space-sm bg-primary text-on-primary rounded-lg text-label-md hover:bg-primary/90 transition-colors shadow-sm font-medium"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            <span>New Watchlist</span>
          </button>
          <button
            onClick={() => setAddStockModalOpen(true)}
            className="flex items-center gap-space-xs px-space-md py-space-sm bg-surface-container-high text-on-surface rounded-lg text-label-md hover:bg-surface-container-highest transition-colors font-medium"
          >
            <span className="material-symbols-outlined text-[18px]">playlist_add</span>
            <span>Add Ticker</span>
          </button>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="px-space-lg lg:px-space-xl py-space-lg flex flex-col gap-space-lg">
        {actionBanner && (
          <div
            className={`px-4 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between border ${
              actionBanner.type === "success"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            <span>{actionBanner.text}</span>
            <button type="button" onClick={() => setActionBanner(null)} className="ml-3 underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}
        {/* Watchlist Tabs & Actions Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
          {/* Tabs */}
          <div className="flex items-center gap-space-xs overflow-x-auto pb-2 lg:pb-0 no-scrollbar">
            {watchlists.map((w) => {
              const isActive = w.id === activeWatchlistId;
              return (
                <button
                  key={w.id}
                  onClick={() => setActiveWatchlistId(w.id)}
                  className={`px-space-md py-space-sm rounded-lg text-label-md font-medium transition-all whitespace-nowrap flex items-center gap-2 ${
                    isActive
                      ? "bg-primary-container text-on-primary-container shadow-sm"
                      : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  }`}
                >
                  <span>{w.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-xs font-bold ${
                      isActive ? "bg-surface/20" : "bg-surface-container"
                    }`}
                  >
                    {w.items.length}
                  </span>
                </button>
              );
            })}
            <button
              onClick={() => setCreateModalOpen(true)}
              className="px-space-md py-space-sm rounded-lg text-label-md text-primary hover:bg-primary-fixed/50 transition-all flex items-center gap-space-xs whitespace-nowrap font-medium"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>+ New</span>
            </button>
          </div>

          {/* Quick Controls: Search, Filter, Sort, Menu */}
          <div className="flex items-center gap-space-sm flex-wrap">
            <div className="relative flex-1 sm:w-64">
              <span className="absolute inset-y-0 left-0 flex items-center pl-space-sm pointer-events-none">
                <span className="material-symbols-outlined text-outline text-[18px]">filter_alt</span>
              </span>
              <input
                className="w-full pl-9 pr-space-md py-2 bg-surface-container-lowest rounded-lg text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary shadow-sm border border-outline-variant/20"
                placeholder="Filter in watchlist..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                type="text"
              />
            </div>
            <div className="flex items-center gap-space-xs bg-surface-container-lowest p-1 rounded-lg shadow-sm border border-outline-variant/20">
              <button
                onClick={() => setSortBy(sortBy === "change" ? "default" : "change")}
                className={`px-space-sm py-1.5 text-label-sm rounded transition-colors flex items-center gap-1 ${
                  sortBy === "change"
                    ? "bg-primary text-on-primary font-medium"
                    : "text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">swap_vert</span>
                <span>Change</span>
              </button>
              <button
                onClick={() => setSortBy(sortBy === "price" ? "default" : "price")}
                className={`px-space-sm py-1.5 text-label-sm rounded transition-colors flex items-center gap-1 ${
                  sortBy === "price"
                    ? "bg-primary text-on-primary font-medium"
                    : "text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">sort</span>
                <span>LTP</span>
              </button>
            </div>

            <div className="relative">
              <button
                onClick={() => setActionsMenuOpen(!actionsMenuOpen)}
                className="p-2 bg-surface-container-lowest text-on-surface-variant hover:text-on-surface rounded-lg shadow-sm transition-colors flex items-center justify-center border border-outline-variant/20"
              >
                <span className="material-symbols-outlined text-[20px]">more_vert</span>
              </button>

              {actionsMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-surface-container-lowest rounded-xl shadow-xl py-1 z-20 border border-outline-variant/20">
                  <button
                    type="button"
                    onClick={exportCSV}
                    className="w-full text-left px-space-md py-2 text-body-md text-on-surface hover:bg-surface-container flex items-center gap-space-sm"
                  >
                    <span className="material-symbols-outlined text-[16px]">download</span>
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      setConfirmDeleteOpen(true);
                    }}
                    className="w-full text-left px-space-md py-2 text-body-md text-error hover:bg-error-container/30 flex items-center gap-space-sm"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    <span>Delete Watchlist</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Watchlist Table Card Container */}
        <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden border border-outline-variant/20">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/60 text-outline text-label-sm font-label-sm border-b border-outline-variant/10">
                  <th className="py-3 px-space-md font-medium">Symbol / Company</th>
                  <th className="py-3 px-space-sm font-medium">Exchange</th>
                  <th className="py-3 px-space-md font-medium text-right">LTP (₹)</th>
                  <th className="py-3 px-space-md font-medium text-right">Change (₹ / %)</th>
                  <th className="py-3 px-space-md font-medium text-right">Volume</th>
                  <th className="py-3 px-space-md font-medium text-right">Market Cap</th>
                  <th className="py-3 px-space-md font-medium">52W Range</th>
                  <th className="py-3 px-space-md font-medium text-center">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/10 text-tabular-data">
                {displayedItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-6 text-center text-outline text-sm">
                      {isLoading
                        ? "Loading your saved watchlists..."
                        : watchlists.length === 0
                        ? "You have no watchlists yet. Click \"+ New\" above to create one."
                        : "This watchlist has no instruments yet. Add a ticker to track live quotes."}
                    </td>
                  </tr>
                ) : (
                  displayedItems.map((item) => {
                  const q = liveQuotes[item.symbol.toUpperCase()];
                  const ltp = q?.ltp ?? item.price;
                  const chg = q?.change ?? item.change ?? 0;
                  const chgPct = q?.change_percent ?? item.change_percent ?? 0;
                  const isPositive = chgPct >= 0;

                  const hasLtp = ltp !== undefined && ltp > 0;
                  const rangeLow = hasLtp ? (item.range_low ?? ltp * 0.78) : 0;
                  const rangeHigh = hasLtp ? (item.range_high ?? ltp * 1.15) : 0;
                  const rangePct =
                    hasLtp && rangeHigh > rangeLow
                      ? Math.min(100, Math.max(0, Math.round(((ltp - rangeLow) / (rangeHigh - rangeLow)) * 100)))
                      : 0;

                  return (
                    <tr key={item.id} className="hover:bg-surface-container-low/50 transition-colors group">
                      <td className="py-3.5 px-space-md">
                        <Link href={`/stocks/${item.symbol}`} className="flex items-center gap-space-sm group/link">
                          <div className="w-9 h-9 rounded-lg bg-primary-fixed/50 flex items-center justify-center text-primary font-headline-sm text-xs font-bold group-hover/link:bg-primary group-hover/link:text-on-primary transition-colors">
                            {item.symbol.slice(0, 4)}
                          </div>
                          <div>
                            <div className="font-headline-sm text-on-surface flex items-center gap-1.5 font-semibold group-hover/link:text-primary transition-colors">
                              {item.symbol}{" "}
                              <span className="text-xs px-1.5 py-0.5 rounded bg-tertiary-container/10 text-tertiary font-normal">
                                EQ
                              </span>
                            </div>
                            <div className="text-body-sm text-outline font-sans truncate max-w-xs">
                              {item.name || item.stock?.name || "NSE Stock"}
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3.5 px-space-sm">
                        <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant text-label-sm font-medium">
                          {item.exchange || "NSE"}
                        </span>
                      </td>
                      <td className="py-3.5 px-space-md text-right font-headline-sm text-on-surface font-semibold">
                        {hasLtp ? formatINR(ltp) : "—"}
                      </td>
                      <td className="py-3.5 px-space-md text-right">
                        <div
                          className={`font-medium flex items-center justify-end gap-1 ${
                            isPositive ? "text-tertiary" : "text-error"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            {isPositive ? "arrow_drop_up" : "arrow_drop_down"}
                          </span>
                          <span>
                            {isPositive ? "+" : ""}
                            {formatINR(chg)}
                          </span>
                        </div>
                        <div
                          className={`text-body-sm font-medium ${
                            isPositive ? "text-tertiary" : "text-error"
                          }`}
                        >
                          ({isPositive ? "+" : ""}
                          {formatPercentage(chgPct)})
                        </div>
                      </td>
                      <td className="py-3.5 px-space-md text-right text-on-surface-variant">
                        {item.volume || "—"}
                      </td>
                      <td className="py-3.5 px-space-md text-right text-on-surface-variant">
                        {item.market_cap || "—"}
                      </td>
                      <td className="py-3.5 px-space-md">
                        <div className="w-36 flex flex-col gap-1">
                          <div className="flex justify-between text-body-sm text-outline">
                            <span>{hasLtp ? Math.round(rangeLow) : "—"}</span>
                            <span className="text-on-surface font-medium">{hasLtp ? `${rangePct}%` : "—"}</span>
                            <span>{hasLtp ? Math.round(rangeHigh) : "—"}</span>
                          </div>
                          <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isPositive ? "bg-tertiary" : "bg-error"}`}
                              style={{ width: `${rangePct}%` }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-space-md text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setOrderModalStock({
                                symbol: item.symbol,
                                stockId: item.stock_id || item.symbol,
                                name: item.name,
                                side: "BUY",
                              })
                            }
                            className="px-3 py-1 bg-tertiary text-on-tertiary rounded-lg text-label-sm font-medium hover:bg-tertiary/90 transition-colors shadow-sm"
                          >
                            Buy
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOrderModalStock({
                                symbol: item.symbol,
                                stockId: item.stock_id || item.symbol,
                                name: item.name,
                                side: "SELL",
                              })
                            }
                            className="px-3 py-1 bg-error-container text-on-error-container rounded-lg text-label-sm font-medium hover:bg-error-container/80 transition-colors"
                          >
                            Sell
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStock(item.id, item.stock_id, item.symbol)}
                            className="p-1 text-outline hover:text-error transition-colors"
                            title="Remove from watchlist"
                          >
                            <span className="material-symbols-outlined text-[18px]">close</span>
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

      {/* Modal: Create Watchlist */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateWatchlist}
            className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-md w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md"
          >
            <h3 className="font-headline-md text-on-surface font-semibold">Create New Watchlist</h3>
            <p className="font-body-sm text-on-surface-variant">
              Enter a name for your custom watchlist basket.
            </p>
            <input
              type="text"
              placeholder="e.g. Dividend Champions"
              value={newWatchlistName}
              onChange={(e) => setNewWatchlistName(e.target.value)}
              className="w-full px-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface focus:outline-none focus:ring-1 focus:ring-primary border border-outline-variant/30"
              autoFocus
            />
            <div className="flex items-center justify-end gap-space-sm mt-space-sm">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-space-md py-space-sm text-label-md text-on-surface hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-space-md py-space-sm bg-primary text-on-primary rounded-lg text-label-md font-semibold hover:bg-primary/90 transition-colors shadow-sm"
              >
                Create Watchlist
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Stock / Ticker */}
      {addStockModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-lg w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md max-h-[85vh]">
            <div className="flex items-center justify-between">
              <h3 className="font-headline-md text-on-surface font-semibold">
                Add Ticker to {activeWatchlist?.name}
              </h3>
              <button
                onClick={() => setAddStockModalOpen(false)}
                className="p-1 rounded-full hover:bg-surface-container text-outline hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-space-sm pointer-events-none text-outline">
                <span className="material-symbols-outlined text-[18px]">search</span>
              </span>
              <input
                type="text"
                placeholder="Search symbol (e.g. INFY, TCS, RELIANCE)..."
                value={stockSearchQuery}
                onChange={(e) => searchStocks(e.target.value)}
                className="w-full pl-9 pr-space-md py-space-sm bg-surface-container-low rounded-lg text-body-md text-on-surface focus:outline-none focus:ring-1 focus:ring-primary border border-outline-variant/30"
                autoFocus
              />
            </div>
            <div className="overflow-y-auto flex flex-col divide-y divide-surface-container max-h-64">
              {isSearching ? (
                <div className="p-space-md text-center text-outline">Searching stocks...</div>
              ) : searchResults.length > 0 ? (
                searchResults.map((s) => (
                  <div
                    key={s.id || s.symbol}
                    onClick={() => handleAddStock(s)}
                    className="p-space-sm hover:bg-surface-container-low cursor-pointer flex items-center justify-between rounded-lg transition-colors"
                  >
                    <div>
                      <span className="font-semibold text-on-surface">{s.symbol}</span>
                      <span className="block text-body-sm text-outline">{s.name}</span>
                    </div>
                    <span className="material-symbols-outlined text-primary text-[20px]">add_circle</span>
                  </div>
                ))
              ) : stockSearchQuery.length >= 2 ? (
                <div
                  onClick={() => handleAddStock({ symbol: stockSearchQuery.toUpperCase() })}
                  className="p-space-sm hover:bg-surface-container-low cursor-pointer flex items-center justify-between rounded-lg transition-colors text-primary"
                >
                  <span>Add custom symbol: &quot;{stockSearchQuery.toUpperCase()}&quot;</span>
                  <span className="material-symbols-outlined text-[20px]">add</span>
                </div>
              ) : (
                <div className="p-space-md text-center text-outline text-body-sm">
                  Type at least 2 characters to search Indian equities
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Watchlist Deletion */}
      {confirmDeleteOpen && activeWatchlist && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest p-space-xl rounded-2xl max-w-md w-full shadow-2xl border border-outline-variant/30 flex flex-col gap-space-md">
            <h3 className="font-headline-md text-on-surface font-semibold">Delete Watchlist?</h3>
            <p className="font-body-sm text-on-surface-variant">
              This will permanently remove &quot;{activeWatchlist.name}&quot; and its tracked items.
            </p>
            <div className="flex items-center justify-end gap-space-sm mt-space-sm">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-space-md py-space-sm text-label-md text-on-surface hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteWatchlist}
                className="px-space-md py-space-sm bg-error text-on-error rounded-lg text-label-md font-semibold hover:opacity-90 transition-opacity shadow-sm"
              >
                Delete Watchlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic OrderPadModal */}
      {orderModalStock && (
        <OrderPadModal
          isOpen={true}
          onClose={() => setOrderModalStock(null)}
          symbol={orderModalStock.symbol}
          stockId={orderModalStock.stockId}
          stockName={orderModalStock.name}
          initialSide={orderModalStock.side}
        />
      )}
    </div>
  );
}
