import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type {
  NewsFetchResult,
  NewsItem,
  RssFeed,
  StockQuote,
  StocksFetchResult,
  StockWatchItem,
} from "../types/ipc";

export function NewsPanel() {
  const [feeds, setFeeds] = useState<RssFeed[]>([]);
  const [items, setItems] = useState<NewsItem[]>([]);
  const [newsCached, setNewsCached] = useState(false);
  const [feedInput, setFeedInput] = useState("");
  const [watchlist, setWatchlist] = useState<StockWatchItem[]>([]);
  const [quotes, setQuotes] = useState<StockQuote[]>([]);
  const [stockInput, setStockInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function refreshAll() {
    setLoading(true);
    setErr(null);
    try {
      const [fList, sList] = await Promise.all([
        invoke<RssFeed[]>("news_list_feeds"),
        invoke<StockWatchItem[]>("stocks_list_watchlist"),
      ]);
      setFeeds(fList);
      setWatchlist(sList);

      const [newsRes, stockRes] = await Promise.all([
        invoke<NewsFetchResult>("fetch_news", {}),
        invoke<StocksFetchResult>("fetch_stocks", {}),
      ]);
      setItems(newsRes.items);
      setNewsCached(newsRes.fromCache);
      setQuotes(stockRes.quotes);
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  async function handleAddStock() {
    if (!stockInput.trim()) return;
    try {
      setErr(null);
      await invoke("stocks_add_symbol", { symbol: stockInput.trim() });
      setStockInput("");
      await refreshAll();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleRemoveStock(symbol: string) {
    await invoke("stocks_remove_symbol", { symbol });
    await refreshAll();
  }

  async function handleAddFeed() {
    if (!feedInput.trim()) return;
    try {
      setErr(null);
      await invoke("news_add_feed", { url: feedInput.trim() });
      setFeedInput("");
      await refreshAll();
    } catch (e) {
      setErr(String(e));
    }
  }

  async function handleRemoveFeed(id: number) {
    await invoke("news_remove_feed", { id });
    await refreshAll();
  }

  async function loadStarterPack() {
    setErr(null);
    await invoke("stocks_add_symbol", { symbol: "NVDA" }).catch(() => {});
    await invoke("stocks_add_symbol", { symbol: "AAPL" }).catch(() => {});
    await invoke("stocks_add_symbol", { symbol: "BTC-USD" }).catch(() => {});
    await invoke("news_add_feed", {
      url: "https://news.ycombinator.com/rss",
      title: "Hacker News",
    }).catch(() => {});
    await invoke("news_add_feed", {
      url: "https://feeds.bbci.co.uk/news/world/rss.xml",
      title: "BBC World",
    }).catch(() => {});
    await refreshAll();
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[#5C6F63]">
          Markets & Global RSS {newsCached ? "(Cached)" : ""}
        </span>
        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={loading}
          className="cursor-pointer rounded-full bg-[#3D7A5A] px-3 py-1 text-[11px] font-semibold text-[#FBF7F0]"
        >
          {loading ? "Syncing..." : "Refresh"}
        </button>
      </div>

      {err && (
        <div role="alert" className="rounded-2xl border border-[#E07A5F] bg-[#F3C4AE]/40 p-2 text-[12px]">
          {err}
        </div>
      )}

      {/* Bento Stocks Grid */}
      <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={stockInput}
            onChange={(e) => setStockInput(e.target.value)}
            placeholder="Symbol (NVDA, BTC-USD)"
            className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[12px] text-[#1F3A2B]"
          />
          <button
            type="button"
            onClick={() => void handleAddStock()}
            className="cursor-pointer rounded-full bg-[#F9E4B7] px-3 py-1 text-[11px] font-semibold"
          >
            + Add
          </button>
        </div>

        {watchlist.length === 0 ? (
          <div className="flex items-center justify-between text-[12px] text-[#5C6F63]">
            <span>No tickers tracked yet.</span>
            <button
              type="button"
              onClick={() => void loadStarterPack()}
              className="cursor-pointer rounded-full bg-[#F3C4AE] px-3 py-1 text-[11px] font-semibold text-[#1F3A2B]"
            >
              Load defaults
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {watchlist.map((w) => {
              const q = quotes.find((item) => item.symbol === w.symbol);
              const price = q?.price ?? w.lastPrice;
              const pct = q?.changePct ?? w.lastChangePct;
              const pos = (pct ?? 0) >= 0;
              return (
                <div
                  key={w.symbol}
                  className="rounded-2xl border border-[#E2D9CB] bg-[#FBF7F0] p-2"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span>{w.symbol}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveStock(w.symbol)}
                      className="text-[#5C6F63] hover:text-[#1F3A2B]"
                    >
                      ×
                    </button>
                  </div>
                  <div className="tabular-nums mt-0.5 text-[12px] font-semibold">
                    {price !== null && price !== undefined ? price.toFixed(2) : "--"}
                  </div>
                  <div
                    className={`tabular-nums text-[10px] font-semibold ${
                      pct === null || pct === undefined
                        ? "text-[#5C6F63]"
                        : pos
                          ? "text-[#3D7A5A]"
                          : "text-[#E07A5F]"
                    }`}
                  >
                    {pct !== null && pct !== undefined
                      ? `${pos ? "+" : ""}${pct.toFixed(2)}%`
                      : "--"}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* RSS News Section */}
      <section className="space-y-2 rounded-3xl border border-[#E2D9CB] bg-[#F4ECE0] p-3">
        <div className="flex gap-1.5">
          <input
            type="url"
            value={feedInput}
            onChange={(e) => setFeedInput(e.target.value)}
            placeholder="RSS URL (https://...)"
            className="flex-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-1 text-[12px] text-[#1F3A2B]"
          />
          <button
            type="button"
            onClick={() => void handleAddFeed()}
            className="cursor-pointer rounded-full bg-[#F9E4B7] px-3 py-1 text-[11px] font-semibold"
          >
            + Feed
          </button>
        </div>

        {feeds.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {feeds.map((f) => (
              <span
                key={f.id}
                className="inline-flex items-center gap-1 rounded-full border border-[#E2D9CB] bg-[#FBF7F0] px-2.5 py-0.5 text-[10px] font-medium text-[#5C6F63]"
              >
                {f.title}
                <button
                  type="button"
                  onClick={() => void handleRemoveFeed(f.id)}
                  className="hover:text-[#1F3A2B]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <p className="text-[12px] text-[#5C6F63]">
            Add any RSS/Atom URL or click Load defaults to read headlines.
          </p>
        ) : (
          <div className="space-y-1.5">
            {items.slice(0, 14).map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E2D9CB] bg-[#FBF7F0] px-3 py-2"
              >
                {item.link && /^https?:\/\//i.test(item.link) ? (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-[12px] font-semibold text-[#1F3A2B] hover:text-[#E07A5F]"
                  >
                    {item.title}
                  </a>
                ) : (
                  <span className="block text-[12px] font-semibold">{item.title}</span>
                )}
                <span className="text-[10px] text-[#5C6F63]">{item.feedTitle}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
