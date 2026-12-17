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
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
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
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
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
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-[#8B92A0]">
          Markets & Global RSS {newsCached ? "(Cached)" : ""}
        </span>
        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={loading}
          className="border border-[#272A30] bg-[#191B1F] px-2 py-0.5 text-[11px] text-[#ECEEF2] hover:border-[#E5A93C]"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {err && (
        <div role="alert" className="border border-[#E5A93C]/50 bg-[#191B1F] p-2 text-[12px]">
          {err}
        </div>
      )}

      {/* Stock Watchlist */}
      <section className="border border-[#272A30] bg-[#191B1F] p-2.5">
        <div className="mb-2 flex gap-1.5">
          <input
            type="text"
            value={stockInput}
            onChange={(e) => setStockInput(e.target.value)}
            placeholder="Add symbol (e.g. NVDA, BTC-USD)"
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[12px] text-[#ECEEF2] placeholder-[#8B92A0]"
          />
          <button
            type="button"
            onClick={() => void handleAddStock()}
            className="border border-[#272A30] bg-[#111214] px-2.5 py-1 text-[11px] hover:border-[#E5A93C]"
          >
            Add
          </button>
        </div>

        {watchlist.length === 0 ? (
          <div className="flex items-center justify-between text-[12px] text-[#8B92A0]">
            <span>No symbols tracked.</span>
            <button
              type="button"
              onClick={() => void loadStarterPack()}
              className="text-[#E5A93C] hover:underline"
            >
              Load defaults
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            {watchlist.map((w) => {
              const q = quotes.find((item) => item.symbol === w.symbol);
              const price = q?.price ?? w.lastPrice;
              const pct = q?.changePct ?? w.lastChangePct;
              const pos = (pct ?? 0) >= 0;
              return (
                <div
                  key={w.symbol}
                  className="flex items-center justify-between border-b border-[#272A30]/60 py-1 text-[12px] last:border-b-0"
                >
                  <span className="font-medium text-[#ECEEF2]">{w.symbol}</span>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-[#ECEEF2]">
                      {price !== null && price !== undefined ? price.toFixed(2) : "--"}
                    </span>
                    <span
                      className={`tabular-nums text-[11px] ${
                        pct === null || pct === undefined
                          ? "text-[#8B92A0]"
                          : pos
                            ? "text-emerald-400"
                            : "text-rose-400"
                      }`}
                    >
                      {pct !== null && pct !== undefined
                        ? `${pos ? "+" : ""}${pct.toFixed(2)}%`
                        : "--"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveStock(w.symbol)}
                      aria-label={`Remove ${w.symbol}`}
                      className="text-[#8B92A0] hover:text-[#ECEEF2]"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* RSS Feeds & Headlines */}
      <section className="border border-[#272A30] bg-[#191B1F] p-2.5">
        <div className="mb-2 flex gap-1.5">
          <input
            type="url"
            value={feedInput}
            onChange={(e) => setFeedInput(e.target.value)}
            placeholder="Add RSS/Atom URL (https://...)"
            className="flex-1 border border-[#272A30] bg-[#111214] px-2 py-1 text-[12px] text-[#ECEEF2] placeholder-[#8B92A0]"
          />
          <button
            type="button"
            onClick={() => void handleAddFeed()}
            className="border border-[#272A30] bg-[#111214] px-2.5 py-1 text-[11px] hover:border-[#E5A93C]"
          >
            Add
          </button>
        </div>

        {feeds.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1">
            {feeds.map((f) => (
              <span
                key={f.id}
                className="inline-flex items-center gap-1 border border-[#272A30] bg-[#111214] px-1.5 py-0.5 text-[11px] text-[#8B92A0]"
              >
                {f.title}
                <button
                  type="button"
                  onClick={() => void handleRemoveFeed(f.id)}
                  aria-label={`Remove ${f.title}`}
                  className="hover:text-[#ECEEF2]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <p className="text-[12px] text-[#8B92A0]">
            Add an RSS feed URL or click Load defaults above to read headlines.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.slice(0, 18).map((item) => (
              <li
                key={item.id}
                className="border-b border-[#272A30]/60 pb-1.5 last:border-b-0"
              >
                {item.link && /^https?:\/\//i.test(item.link) ? (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-[12px] font-medium text-[#ECEEF2] hover:text-[#E5A93C]"
                  >
                    {item.title}
                  </a>
                ) : (
                  <span className="block text-[12px] font-medium text-[#ECEEF2]">
                    {item.title}
                  </span>
                )}
                <span className="text-[11px] text-[#8B92A0]">{item.feedTitle}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
