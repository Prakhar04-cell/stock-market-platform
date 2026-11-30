"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  createChart,
  CandlestickSeries,
  AreaSeries,
  HistogramSeries,
  ColorType,
  IChartApi,
  ISeriesApi,
  CandlestickData,
  AreaData,
  HistogramData,
  Time,
} from "lightweight-charts";
import { apiRequest } from "@/lib/api-client";
import { marketWs, WsPriceUpdate } from "@/lib/market-ws";
import { normalizeStockSymbol } from "@/lib/utils";
import { AlertCircle, RefreshCw } from "lucide-react";

export interface TradingViewChartProps {
  symbol: string;
  interval?: string;
  chartType?: "area" | "candle";
  height?: number;
  className?: string;
}

function resolveCandleQuery(tf: string): { apiInterval: string; fromDate?: string; isIntraday: boolean } {
  const upper = (tf || "1D").toUpperCase();
  const today = new Date();
  const formatDate = (d: Date) => d.toISOString().split("T")[0];

  if (tf === "1m" || tf === "5m" || tf === "15m" || tf === "30m" || tf === "1h") {
    return { apiInterval: tf, isIntraday: true };
  }
  if (upper === "1W") {
    return { apiInterval: "1W", isIntraday: false };
  }
  if (upper === "1M") {
    const d = new Date(today);
    d.setMonth(d.getMonth() - 1);
    return { apiInterval: "1D", fromDate: formatDate(d), isIntraday: false };
  }
  if (upper === "3M") {
    const d = new Date(today);
    d.setMonth(d.getMonth() - 3);
    return { apiInterval: "1D", fromDate: formatDate(d), isIntraday: false };
  }
  if (upper === "6M") {
    const d = new Date(today);
    d.setMonth(d.getMonth() - 6);
    return { apiInterval: "1D", fromDate: formatDate(d), isIntraday: false };
  }
  if (upper === "1Y") {
    const d = new Date(today);
    d.setFullYear(d.getFullYear() - 1);
    return { apiInterval: "1W", fromDate: formatDate(d), isIntraday: false };
  }
  if (upper === "ALL") {
    const d = new Date(today);
    d.setFullYear(d.getFullYear() - 5);
    return { apiInterval: "1M", fromDate: formatDate(d), isIntraday: false };
  }
  return { apiInterval: "1D", isIntraday: false };
}

interface RawCandle {
  timestamp: string;
  open: number | string;
  high: number | string;
  low: number | string;
  close: number | string;
  volume: number;
}

export function TradingViewChart({
  symbol,
  interval = "1D",
  chartType = "candle",
  height = 360,
  className = "",
}: TradingViewChartProps) {
  const cleanSymbol = normalizeStockSymbol(symbol);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const areaSeriesRef = useRef<ISeriesApi<"Area"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasData, setHasData] = useState(false);
  const lastBarRef = useRef<{ time: Time; open: number; high: number; low: number; close: number; volume: number } | null>(null);

  const fetchAndSetCandles = useCallback(async () => {
    if (!cleanSymbol) {
      setIsLoading(false);
      setHasData(false);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);
    try {
      const { apiInterval, fromDate, isIntraday } = resolveCandleQuery(interval);
      const params = new URLSearchParams({ interval: apiInterval });
      if (fromDate) params.set("from", fromDate);

      const data = await apiRequest<RawCandle[]>(
        `/api/v1/market/candles/${encodeURIComponent(cleanSymbol)}?${params.toString()}`,
        { signal: controller.signal }
      );

      if (controller.signal.aborted) return;

      if (!data || data.length === 0) {
        setHasData(false);
        setIsLoading(false);
        return;
      }

      // Deduplicate by final chart time key and sort ascending
      const dedupedByKey = new Map<
        string,
        { time: Time; sortKey: number; open: number; high: number; low: number; close: number; volume: number }
      >();

      for (const item of data) {
        const dateObj = new Date(item.timestamp);
        const unixSec = Math.floor(dateObj.getTime() / 1000);
        if (!Number.isFinite(unixSec)) continue;

        const dayStr = item.timestamp.split("T")[0];
        const timeVal = (isIntraday ? unixSec : dayStr) as Time;
        const mapKey = String(timeVal);

        const open = typeof item.open === "string" ? parseFloat(item.open) : item.open;
        const high = typeof item.high === "string" ? parseFloat(item.high) : item.high;
        const low = typeof item.low === "string" ? parseFloat(item.low) : item.low;
        const close = typeof item.close === "string" ? parseFloat(item.close) : item.close;
        if (!Number.isFinite(open) || !Number.isFinite(close)) continue;

        dedupedByKey.set(mapKey, {
          time: timeVal,
          sortKey: unixSec,
          open,
          high: Number.isFinite(high) ? high : close,
          low: Number.isFinite(low) ? low : close,
          close,
          volume: item.volume || 0,
        });
      }

      const sortedBars = Array.from(dedupedByKey.values()).sort((a, b) => a.sortKey - b.sortKey);

      const formattedCandles: CandlestickData<Time>[] = sortedBars.map((b) => ({
        time: b.time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }));
      const formattedArea: AreaData<Time>[] = sortedBars.map((b) => ({
        time: b.time,
        value: b.close,
      }));
      const formattedVolumes: HistogramData<Time>[] = sortedBars.map((b) => ({
        time: b.time,
        value: b.volume,
        color: b.close >= b.open ? "rgba(16, 185, 129, 0.3)" : "rgba(244, 63, 94, 0.3)",
      }));

      if (sortedBars.length > 0 && volumeSeriesRef.current) {
        if (chartType === "area" && areaSeriesRef.current) {
          areaSeriesRef.current.setData(formattedArea);
        } else if (candleSeriesRef.current) {
          candleSeriesRef.current.setData(formattedCandles);
        }
        volumeSeriesRef.current.setData(formattedVolumes);
        chartRef.current?.timeScale().fitContent();

        const last = sortedBars[sortedBars.length - 1];
        lastBarRef.current = {
          time: last.time,
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
          volume: last.volume,
        };
        setHasData(true);
      } else {
        setHasData(false);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setError(err?.message || "Market data stream disconnected or historical candles unavailable.");
      setHasData(false);
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [cleanSymbol, interval, chartType]);


  // Initialize Lightweight Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#ffffff" },
        textColor: "#64748b",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#f1f5f9" },
        horzLines: { color: "#f1f5f9" },
      },
      rightPriceScale: {
        borderColor: "#e2e8f0",
        scaleMargins: {
          top: 0.1,
          bottom: 0.25,
        },
      },
      timeScale: {
        borderColor: "#e2e8f0",
        timeVisible: interval.includes("m") || interval.includes("h"),
        secondsVisible: false,
      },
      crosshair: {
        vertLine: {
          color: "#94a3b8",
          width: 1,
          style: 3,
          labelBackgroundColor: "#334155",
        },
        horzLine: {
          color: "#94a3b8",
          width: 1,
          style: 3,
          labelBackgroundColor: "#334155",
        },
      },
      handleScale: {
        axisPressedMouseMove: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
      },
    });

    let candleSeries: ISeriesApi<"Candlestick"> | null = null;
    let areaSeries: ISeriesApi<"Area"> | null = null;

    if (chartType === "area") {
      areaSeries = chart.addSeries(AreaSeries, {
        lineColor: "#4f46e5",
        topColor: "rgba(79, 70, 229, 0.28)",
        bottomColor: "rgba(79, 70, 229, 0.02)",
        lineWidth: 2,
      });
    } else {
      candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#10b981",
        downColor: "#f43f5e",
        borderVisible: false,
        wickUpColor: "#10b981",
        wickDownColor: "#f43f5e",
      });
    }

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: {
        type: "volume",
      },
      priceScaleId: "",
    });

    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    areaSeriesRef.current = areaSeries;
    volumeSeriesRef.current = volumeSeries;

    // Handle container resize
    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: height,
        });
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(chartContainerRef.current);
    handleResize();

    // Fetch initial candles
    fetchAndSetCandles();

    return () => {
      abortControllerRef.current?.abort();
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      areaSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [fetchAndSetCandles, height, interval, chartType]);

  // Live WebSocket Tick Subscription
  useEffect(() => {
    if (!cleanSymbol) return;

    const handleTick = (update: WsPriceUpdate) => {
      if ((!candleSeriesRef.current && !areaSeriesRef.current) || !lastBarRef.current) return;

      const price = typeof update.ltp === "string" ? parseFloat(update.ltp) : update.ltp;
      if (!price || isNaN(price) || price <= 0) return;

      const last = lastBarRef.current;
      const updatedBar: CandlestickData<Time> = {
        time: last.time,
        open: last.open,
        high: Math.max(last.high, price),
        low: Math.min(last.low, price),
        close: price,
      };

      lastBarRef.current = {
        ...last,
        high: updatedBar.high,
        low: updatedBar.low,
        close: price,
      };

      try {
        if (areaSeriesRef.current) {
          areaSeriesRef.current.update({ time: last.time, value: price });
        } else if (candleSeriesRef.current) {
          candleSeriesRef.current.update(updatedBar);
        }
      } catch {
        // Silently skip if time alignment differs
      }
    };

    const unsub = marketWs.subscribe(cleanSymbol, handleTick);
    return unsub;
  }, [cleanSymbol, chartType]);

  return (
    <div className={`relative w-full ${className}`} style={{ height }}>
      {/* Chart Canvas */}
      <div ref={chartContainerRef} className="w-full h-full" />

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 bg-white/70 backdrop-blur-[1px] flex flex-col items-center justify-center z-10">
          <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mb-2" />
          <span className="text-xs font-medium text-slate-600">Loading live chart data...</span>
        </div>
      )}

      {/* Empty / Disconnected State */}
      {!isLoading && !hasData && (
        <div className="absolute inset-0 bg-slate-50/90 flex flex-col items-center justify-center p-6 text-center z-10 rounded-xl">
          <div className="p-3 rounded-full bg-amber-50 border border-amber-200 text-amber-600 mb-2">
            <AlertCircle className="w-5 h-5" />
          </div>
          <h4 className="text-xs font-semibold text-slate-800">
            {error || "Market Data Feed Standby"}
          </h4>
          <p className="text-[11px] text-slate-500 max-w-sm mt-1 mb-3">
            {error
              ? error
              : `Real market candles stream from Upstox. When markets are closed or after trading hours, historical bars for ${cleanSymbol} will display once cached.`}
          </p>
          <button
            onClick={fetchAndSetCandles}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-slate-900 text-xs font-medium shadow-xs transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Feed</span>
          </button>
        </div>
      )}
    </div>
  );

}
