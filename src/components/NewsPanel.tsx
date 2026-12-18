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

const QUICK_STOCKS = [
  "NABIL.NP",
  "NTC.NP",
  "NLIC.NP",
  "SHIVM.NP",
  "NPR=X",
  "GC=F",
  "BTC-USD",
  "NVDA",
];

const NEPAL_FEEDS: { title: string; url: string }[] = [
  { title: "Kathmandu Post", url: "https://kathmandupost.com/rss" },
  { title: "Onlinekhabar EN", url: "https://english.onlinekhabar.com/feed" },
  { title: "Nepali Times", url: "https://www.nepalitimes.com/feed/" },
  { title: "Onlinekhabar NP", url: "https://www.onlinekhabar.com/feed" },
  { title: "Setopati", url: "https://www.setopati.com/feed" },
];

export function NewsPanel() {
  const [feeds, setFeeds] = useState<RssFeed[]>([]);
  const [items, setItems] = useState<NewsItem[]>([]);
  const [newsCached, setNewsCached] = useState(false);
  const [feedInput, setFeedInput] = useState("");
  const [watchlist, setWatchlist] = useState<StockWatchItem[]>([]);
  const [quotes, setQuotes] = useState<StockQuote[]>([]);
  const [failedSymbols, setFailedSymbols] = useState<string[]>([]);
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
      setFailedSymbols(stockRes.failedSymbols ?? []);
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

  async function handleOpenArticle(url: string) {
    try {
      setErr(null);
      await invoke("open_external_url", { url });
    } catch (e) {
      setErr(typeof e === "object" && e && "message" in e ? String((e as { message: string }).message) : String(e));
    }
  }

  async function loadNepalPack() {
    setErr(null);
    for (const f of NEPAL_FEEDS.slice(0, 3)) {
      await invoke("news_add_feed", { url: f.url, title: f.title }).catch(() => {});
    }
    await refreshAll();
  }

  async function addQuickFeed(title: string, url: string) {
    setErr(null);
    await invoke("news_add_feed", { url, title }).catch(() => {});
    await refreshAll();
  }

  async function loadStarterPack() {
    setErr(null);
    await invoke("stocks_add_symbol", { symbol: "NPR=X" }).catch(() => {});
    await invoke("stocks_add_symbol", { symbol: "GC=F" }).catch(() => {});
    await invoke("stocks_add_symbol", { symbol: "BTC-USD" }).catch(() => {});
    await invoke("stocks_add_symbol", { symbol: "NVDA" }).catch(() => {});
    for (const f of NEPAL_FEEDS.slice(0, 3)) {
      await invoke("news_add_feed", { url: f.url, title: f.title }).catch(() => {});
    }
    await refreshAll();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          Markets & Global RSS {newsCached ? "(Cached)" : ""}
        </span>
        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={loading}
          className="h-9 cursor-pointer rounded-full bg-[#3D7A5A] px-4 text-[12px] font-bold text-[#FBF7F0] transition-transform hover:bg-[#2F6347] active:scale-95 disabled:opacity-60"
        >
          {loading ? "Syncing..." : "Refresh"}
        </button>
      </div>

      {err && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E07A5F]/60 bg-[#E07A5F]/15 p-3 text-[12px] text-[var(--text-main)]"
        >
          {err}
        </div>
      )}

      {/* Bento Stocks Grid */}
      <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="flex gap-2">
          <input
            type="text"
            value={stockInput}
            onChange={(e) => setStockInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleAddStock()}
            placeholder="Symbol (NABIL.NP, NTC.NP, NPR=X, BTC-USD)"
            className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAddStock()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-4 text-[12px] font-bold text-[#172B24] transition-transform hover:brightness-95 active:scale-95"
          >
            + Add
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_STOCKS.filter((s) => !watchlist.some((w) => w.symbol === s)).map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() =>
                void invoke("stocks_add_symbol", { symbol: sym })
                  .then(() => refreshAll())
                  .catch((e) => setErr(String(e)))
              }
              className="h-7 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-2.5 text-[10px] font-bold text-[var(--text-main)] hover:border-[#3D7A5A]"
            >
              + {sym}
            </button>
          ))}
        </div>

        {watchlist.length === 0 ? (
          <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
            <span>No tickers tracked yet.</span>
            <button
              type="button"
              onClick={() => void loadStarterPack()}
              className="h-8 shrink-0 cursor-pointer rounded-full bg-[#E07A5F] px-3.5 text-[11px] font-bold text-[#FBF7F0] hover:brightness-95"
            >
              Load defaults
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {watchlist.map((w) => {
              const q = quotes.find((item) => item.symbol === w.symbol);
              const price = q?.price ?? w.lastPrice;
              const pct = q?.changePct ?? w.lastChangePct;
              const pos = (pct ?? 0) >= 0;
              return (
                <div
                  key={w.symbol}
                  title={q?.name ?? w.symbol}
                  className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] p-2.5"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--text-main)]">
                    <span className="truncate">{w.symbol}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveStock(w.symbol)}
                      aria-label={`Remove ${w.symbol}`}
                      className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-xs text-[var(--text-muted)] hover:bg-[#E07A5F]/20 hover:text-[#E07A5F]"
                    >
                      ×
                    </button>
                  </div>
                  <div className="tabular-nums mt-0.5 text-[12px] font-semibold text-[var(--text-main)]">
                    {price !== null && price !== undefined ? price.toFixed(2) : "--"}
                    {q?.currency ? (
                      <span className="ml-1 text-[9px] font-bold text-[var(--text-muted)]">
                        {q.currency}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`tabular-nums text-[10px] font-bold ${
                      pct === null || pct === undefined
                        ? "text-[var(--text-muted)]"
                        : pos
                          ? "text-[var(--accent-primary)]"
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
        {failedSymbols.length > 0 && (
          <div className="text-[10px] font-medium text-[#E07A5F]">
            Could not refresh: {failedSymbols.join(", ")}
          </div>
        )}
      </section>

      {/* RSS News Section */}
      <section className="space-y-2.5 rounded-3xl border border-[var(--border-warm)] bg-[var(--bg-card)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Nepal News & RSS
          </span>
          <button
            type="button"
            onClick={() => void loadNepalPack()}
            className="h-7 cursor-pointer rounded-full bg-[#3D7A5A] px-3 text-[11px] font-bold text-[#FBF7F0] hover:bg-[#2F6347]"
          >
            + Nepal Pack
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {NEPAL_FEEDS.filter((nf) => !feeds.some((f) => f.url === nf.url)).map((nf) => (
            <button
              key={nf.url}
              type="button"
              onClick={() => void addQuickFeed(nf.title, nf.url)}
              className="h-7 cursor-pointer rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-2.5 text-[10px] font-bold text-[var(--text-main)] hover:border-[#3D7A5A]"
            >
              + {nf.title}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="url"
            value={feedInput}
            onChange={(e) => setFeedInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleAddFeed()}
            placeholder="RSS URL (https://...)"
            className="h-9 min-w-0 flex-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 text-[12px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[#3D7A5A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleAddFeed()}
            className="h-9 shrink-0 cursor-pointer rounded-full bg-[#E8C574] px-4 text-[12px] font-bold text-[#172B24] transition-transform hover:brightness-95 active:scale-95"
          >
            + Feed
          </button>
        </div>

        {feeds.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {feeds.map((f) => (
              <span
                key={f.id}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-card-alt)] pl-3 pr-1 text-[11px] font-medium text-[var(--text-muted)]"
              >
                {f.title}
                <button
                  type="button"
                  onClick={() => void handleRemoveFeed(f.id)}
                  aria-label={`Remove feed ${f.title}`}
                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-[#E07A5F]/20 hover:text-[#E07A5F]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <p className="text-[12px] text-[var(--text-muted)]">
            Add any RSS/Atom URL or click Load defaults to read headlines.
          </p>
        ) : (
          <div className="space-y-2">
            {items.slice(0, 24).map((item) => {
              const hasLink = Boolean(item.link && /^https?:\/\//i.test(item.link));
              return hasLink ? (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenArticle(item.link)}
                  className="block w-full cursor-pointer rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent-warm)] hover:bg-[var(--bg-card)]"
                >
                  <span className="block text-[12px] font-semibold text-[var(--text-main)]">
                    {item.title}
                  </span>
                  {item.summary && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                      {item.summary}
                    </p>
                  )}
                  <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
                    <span className="text-[var(--accent-primary)]">{item.feedTitle}</span>
                    <span className="text-[var(--text-muted)]">Read in Brave ↗</span>
                  </div>
                </button>
              ) : (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-card-alt)] px-3.5 py-2.5"
                >
                  <span className="block text-[12px] font-semibold text-[var(--text-main)]">
                    {item.title}
                  </span>
                  {item.summary && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                      {item.summary}
                    </p>
                  )}
                  <span className="text-[10px] font-bold text-[var(--accent-primary)]">
                    {item.feedTitle}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
