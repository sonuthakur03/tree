use std::collections::HashMap;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use quick_xml::events::Event;
use quick_xml::Reader;
use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RssFeed {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub enabled: bool,
    pub last_fetched_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub feed_url: String,
    pub feed_title: String,
    pub title: String,
    pub link: String,
    pub published_at_unix: Option<i64>,
    pub summary: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedError {
    pub feed_url: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsFetchResult {
    pub items: Vec<NewsItem>,
    pub failed_feeds: Vec<FeedError>,
    pub from_cache: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockWatchItem {
    pub id: i64,
    pub symbol: String,
    pub display_name: Option<String>,
    pub last_price: Option<f64>,
    pub last_change_pct: Option<f64>,
    pub updated_at_unix: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StockQuote {
    pub symbol: String,
    pub name: String,
    pub price: f64,
    pub change_abs: f64,
    pub change_pct: f64,
    pub currency: String,
    pub updated_at_unix: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StocksFetchResult {
    pub quotes: Vec<StockQuote>,
    pub failed_symbols: Vec<String>,
    pub from_cache: bool,
}

pub fn validate_http_url(url: &str) -> Result<String, AppError> {
    let trimmed = url.trim();
    let rest = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .ok_or_else(|| {
            AppError::Validation("URL must start with http:// or https://".to_string())
        })?;

    let host_part = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host_part.is_empty()
        || trimmed.chars().any(|c| {
            c.is_control()
                || c.is_whitespace()
                || matches!(
                    c,
                    '"' | '\'' | '\\' | '<' | '>' | '`' | '$' | '|' | ';' | '^'
                )
        })
    {
        return Err(AppError::Validation(
            "URL contains invalid characters or missing host".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

pub fn validate_stock_symbol(symbol: &str) -> Result<String, AppError> {
    let clean = symbol.trim().to_uppercase();
    if clean.is_empty()
        || clean.len() > 16
        || !clean
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.' | '^' | '='))
    {
        return Err(AppError::Validation(format!(
            "Invalid stock symbol: {symbol}"
        )));
    }
    Ok(clean)
}

fn strip_html_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

struct RssDraft {
    title: String,
    link: String,
    summary: String,
}

fn handle_rss_text(
    raw: &str,
    in_item: bool,
    current_tag: &str,
    fallback_title: &str,
    feed_title: &mut String,
    draft: &mut RssDraft,
) {
    let t = raw.trim();
    if t.is_empty() {
        return;
    }
    if !in_item && current_tag == "title" && feed_title == fallback_title {
        *feed_title = t.to_string();
    } else if in_item {
        match current_tag {
            "title" => draft.title.push_str(t),
            "link" if draft.link.is_empty() => draft.link.push_str(t),
            "description" | "summary" | "content" if draft.summary.is_empty() => {
                draft.summary = strip_html_tags(t).chars().take(180).collect();
            }
            _ => {}
        }
    }
}

/// Parses RSS 2.0 (`<item>`) or Atom (`<entry>`) XML offline without network access.
pub fn parse_rss_or_atom(xml: &str, feed_url: &str, fallback_title: &str) -> Vec<NewsItem> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);

    let mut items = Vec::new();
    let mut feed_title = fallback_title.to_string();
    let mut in_item = false;
    let mut current_tag = String::new();
    let mut draft = RssDraft {
        title: String::new(),
        link: String::new(),
        summary: String::new(),
    };
    let mut idx = 0usize;

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if name == "item" || name == "entry" {
                    in_item = true;
                    draft.title.clear();
                    draft.link.clear();
                    draft.summary.clear();
                } else {
                    if in_item && name == "link" {
                        for attr in e.attributes().flatten() {
                            if attr.key.as_ref() == b"href" {
                                if let Ok(val) = attr.unescape_value() {
                                    draft.link = val.to_string();
                                }
                            }
                        }
                    }
                    current_tag = name;
                }
            }
            Ok(Event::Empty(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if in_item && name == "link" {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"href" {
                            if let Ok(val) = attr.unescape_value() {
                                draft.link = val.to_string();
                            }
                        }
                    }
                }
            }
            Ok(Event::Text(e)) => {
                if let Ok(txt) = e.unescape() {
                    handle_rss_text(
                        &txt,
                        in_item,
                        &current_tag,
                        fallback_title,
                        &mut feed_title,
                        &mut draft,
                    );
                }
            }
            Ok(Event::CData(e)) => {
                let txt = String::from_utf8_lossy(e.as_ref());
                handle_rss_text(
                    &txt,
                    in_item,
                    &current_tag,
                    fallback_title,
                    &mut feed_title,
                    &mut draft,
                );
            }
            Ok(Event::End(e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                if (name == "item" || name == "entry") && in_item {
                    if !draft.title.is_empty() {
                        idx += 1;
                        let safe_link = validate_http_url(&draft.link).unwrap_or_default();
                        items.push(NewsItem {
                            id: format!("{feed_url}#{idx}"),
                            feed_url: feed_url.to_string(),
                            feed_title: feed_title.clone(),
                            title: draft.title.clone(),
                            link: safe_link,
                            published_at_unix: None,
                            summary: if draft.summary.is_empty() {
                                None
                            } else {
                                Some(draft.summary.clone())
                            },
                        });
                    }
                    in_item = false;
                }
                current_tag.clear();
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        if items.len() >= 15 {
            break;
        }
    }
    items
}

/// Parses Yahoo Finance v8 chart JSON offline without network access.
pub fn parse_yahoo_chart_quote(
    json_str: &str,
    requested_symbol: &str,
) -> Result<StockQuote, AppError> {
    let val: serde_json::Value =
        serde_json::from_str(json_str).map_err(|e| AppError::Network(e.to_string()))?;

    let meta = val
        .get("chart")
        .and_then(|c| c.get("result"))
        .and_then(|r| r.get(0))
        .and_then(|r0| r0.get("meta"))
        .ok_or_else(|| AppError::Network(format!("Missing quote meta for {requested_symbol}")))?;

    let price = meta
        .get("regularMarketPrice")
        .and_then(|v| v.as_f64())
        .ok_or_else(|| AppError::Network(format!("Missing price for {requested_symbol}")))?;

    let prev_close = meta
        .get("chartPreviousClose")
        .or_else(|| meta.get("previousClose"))
        .and_then(|v| v.as_f64())
        .unwrap_or(price);

    let change_abs = price - prev_close;
    let change_pct = if prev_close.abs() > f64::EPSILON {
        (change_abs / prev_close) * 100.0
    } else {
        0.0
    };

    let symbol = meta
        .get("symbol")
        .and_then(|v| v.as_str())
        .unwrap_or(requested_symbol)
        .to_string();

    let name = meta
        .get("shortName")
        .or_else(|| meta.get("longName"))
        .and_then(|v| v.as_str())
        .unwrap_or(&symbol)
        .to_string();

    let currency = meta
        .get("currency")
        .and_then(|v| v.as_str())
        .unwrap_or("USD")
        .to_string();

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| AppError::Internal(e.to_string()))?
        .as_secs() as i64;

    Ok(StockQuote {
        symbol,
        name,
        price,
        change_abs,
        change_pct,
        currency,
        updated_at_unix: now,
    })
}

const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

pub async fn fetch_live_rss(
    client: &reqwest::Client,
    url: &str,
    fallback_title: &str,
) -> Result<Vec<NewsItem>, AppError> {
    let resp = client
        .get(url)
        .header("User-Agent", BROWSER_UA)
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("HTTP {}", resp.status())));
    }
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;
    Ok(parse_rss_or_atom(&body, url, fallback_title))
}

pub async fn fetch_live_quote(
    client: &reqwest::Client,
    symbol: &str,
) -> Result<StockQuote, AppError> {
    let url =
        format!("https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1d&interval=1d");
    let resp = client
        .get(&url)
        .header("User-Agent", BROWSER_UA)
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("HTTP {}", resp.status())));
    }
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;
    parse_yahoo_chart_quote(&body, symbol)
}

/// Parses MeroLagani `LatestMarket.aspx` HTML table rows into a map keyed by uppercase NEPSE symbol.
pub fn parse_merolagani_nepse_table(html: &str) -> HashMap<String, StockQuote> {
    let mut map = HashMap::new();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let mut pos = 0usize;
    while let Some(tr_start) = html[pos..].find("<tr") {
        let row_from = pos + tr_start;
        let Some(tr_end_rel) = html[row_from..].find("</tr>") else {
            break;
        };
        let row = &html[row_from..row_from + tr_end_rel];
        pos = row_from + tr_end_rel + 5;

        if !row.contains("CompanyDetail.aspx?symbol=") {
            continue;
        }

        // Extract all <td>...</td> inner text cells
        let mut cells: Vec<String> = Vec::new();
        let mut td_pos = 0usize;
        while let Some(td_start) = row[td_pos..].find("<td") {
            let cell_from = td_pos + td_start;
            let Some(gt_rel) = row[cell_from..].find('>') else {
                break;
            };
            let content_from = cell_from + gt_rel + 1;
            let Some(td_end_rel) = row[content_from..].find("</td>") else {
                break;
            };
            let raw_cell = &row[content_from..content_from + td_end_rel];
            cells.push(strip_html_tags(raw_cell));
            td_pos = content_from + td_end_rel + 5;
        }

        if cells.len() < 3 {
            continue;
        }
        let sym = cells[0].trim().to_uppercase();
        if sym.is_empty() {
            continue;
        }

        let ltp_str = cells[1].replace(',', "");
        let pct_str = cells[2].replace(',', "");
        let Ok(price) = ltp_str.trim().parse::<f64>() else {
            continue;
        };
        if !price.is_finite() {
            continue;
        }
        let raw_pct = pct_str.trim().parse::<f64>().unwrap_or(0.0);
        let change_pct = if raw_pct.is_finite() { raw_pct } else { 0.0 };
        let denom = 1.0 + (change_pct / 100.0);
        let prev_close = if denom.abs() > f64::EPSILON {
            price / denom
        } else {
            price
        };
        let change_abs = price - prev_close;

        // Extract optional full name from title='SYMBOL (Company Name)'
        let name = row
            .find("title='")
            .and_then(|t_idx| {
                let rest = &row[t_idx + 7..];
                let end = rest.find('\'')?;
                let title_str = &rest[..end];
                let open = title_str.find('(')?;
                let close = title_str.rfind(')')?;
                if close > open + 1 {
                    Some(title_str[open + 1..close].to_string())
                } else {
                    None
                }
            })
            .unwrap_or_else(|| sym.clone());

        map.insert(
            sym.clone(),
            StockQuote {
                symbol: sym,
                name,
                price,
                change_abs,
                change_pct,
                currency: "NPR".to_string(),
                updated_at_unix: now,
            },
        );
    }

    map
}

pub async fn fetch_merolagani_nepse_map(
    client: &reqwest::Client,
) -> Result<HashMap<String, StockQuote>, AppError> {
    let resp = client
        .get("https://merolagani.com/LatestMarket.aspx")
        .header("User-Agent", BROWSER_UA)
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(AppError::Network(format!("NEPSE HTTP {}", resp.status())));
    }
    let html = resp
        .text()
        .await
        .map_err(|e| AppError::Network(e.to_string()))?;
    Ok(parse_merolagani_nepse_table(&html))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_rss_and_atom_feeds_offline() {
        let rss = r#"
        <rss version="2.0">
          <channel>
            <title>World News</title>
            <item>
              <title>Rust 1.100 Released</title>
              <link>https://example.com/rust</link>
              <description>Compiler speedups.</description>
            </item>
          </channel>
        </rss>"#;
        let items = parse_rss_or_atom(rss, "https://example.com/rss", "Fallback");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].feed_title, "World News");
        assert_eq!(items[0].title, "Rust 1.100 Released");
        assert_eq!(items[0].link, "https://example.com/rust");

        let atom = r#"
        <feed xmlns="http://www.w3.org/2005/Atom">
          <title>Tech Atom</title>
          <entry>
            <title>Tauri v2 Sidebar</title>
            <link href="https://example.com/tauri"/>
            <summary>Low RAM desktop apps.</summary>
          </entry>
        </feed>"#;
        let atom_items = parse_rss_or_atom(atom, "https://example.com/atom", "Fallback");
        assert_eq!(atom_items.len(), 1);
        assert_eq!(atom_items[0].link, "https://example.com/tauri");
    }

    #[test]
    fn parses_yahoo_chart_quote_offline() {
        let sample = r#"{
          "chart": {
            "result": [{
              "meta": {
                "symbol": "NVDA",
                "shortName": "NVIDIA Corp",
                "currency": "USD",
                "regularMarketPrice": 140.0,
                "chartPreviousClose": 135.0
              }
            }]
          }
        }"#;
        let q = parse_yahoo_chart_quote(sample, "NVDA").expect("valid quote");
        assert_eq!(q.symbol, "NVDA");
        assert_eq!(q.name, "NVIDIA Corp");
        assert!((q.price - 140.0).abs() < 1e-6);
        assert!((q.change_abs - 5.0).abs() < 1e-6);
    }

    #[test]
    fn validates_feed_urls_and_stock_symbols() {
        assert!(validate_http_url("https://news.ycombinator.com/rss").is_ok());
        assert!(validate_http_url("file:///etc/passwd").is_err());
        assert!(validate_http_url("javascript:alert(1)").is_err());
        assert!(validate_http_url("https://example.com/a b").is_err());
        assert!(validate_http_url("https://example.com/\"bad\"").is_err());
        assert!(validate_http_url("https://").is_err());
        assert_eq!(validate_stock_symbol(" nvda ").unwrap(), "NVDA");
        assert_eq!(validate_stock_symbol("npr=x").unwrap(), "NPR=X");
        assert_eq!(validate_stock_symbol("gc=f").unwrap(), "GC=F");
        assert!(validate_stock_symbol("BAD SYMBOL!").is_err());
    }

    #[test]
    fn parses_cdata_nepal_rss_offline() {
        let rss = r#"
        <rss version="2.0">
          <channel>
            <title><![CDATA[Onlinekhabar English]]></title>
            <item>
              <title><![CDATA[Nepal Budget Update]]></title>
              <link>https://english.onlinekhabar.com/budget</link>
              <description><![CDATA[<p>Key highlights from <strong>Kathmandu</strong>.</p>]]></description>
            </item>
          </channel>
        </rss>"#;
        let items = parse_rss_or_atom(rss, "https://english.onlinekhabar.com/feed", "Fallback");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].feed_title, "Onlinekhabar English");
        assert_eq!(items[0].title, "Nepal Budget Update");
        assert_eq!(
            items[0].summary.as_deref(),
            Some("Key highlights from Kathmandu.")
        );
    }

    #[test]
    fn parses_merolagani_nepse_table_offline() {
        let html = r#"
        <table><tbody>
          <tr class='increase-row'>
            <td><a href='/CompanyDetail.aspx?symbol=NABIL' title='NABIL (Nabil Bank Limited)'>NABIL</a></td>
            <td class='text-right'>1,052.00</td>
            <td class='text-right'>1.25</td>
          </tr>
        </tbody></table>"#;
        let map = parse_merolagani_nepse_table(html);
        let q = map.get("NABIL").expect("NABIL parsed");
        assert_eq!(q.name, "Nabil Bank Limited");
        assert_eq!(q.currency, "NPR");
        assert!((q.price - 1052.0).abs() < 1e-6);
        assert!((q.change_pct - 1.25).abs() < 1e-6);

        let bad_html = r#"<table><tbody><tr class='increase-row'><td><a href='/CompanyDetail.aspx?symbol=BAD'>BAD</a></td><td>NaN</td><td>0</td></tr></tbody></table>"#;
        assert!(parse_merolagani_nepse_table(bad_html).is_empty());
    }
}
