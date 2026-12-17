const FOCUS_API = "http://127.0.0.1:17321/focus-state";
const BLOCKED_PAGE = chrome.runtime.getURL("blocked.html");

let focusState = {
  active: false,
  mode: "blocklist",
  domains: [],
  endsAtUnix: null,
};

async function syncFocusState() {
  try {
    const resp = await fetch(FOCUS_API, { cache: "no-store" });
    if (resp.ok) {
      focusState = await resp.json();
    }
  } catch {
    focusState = { active: false, mode: "blocklist", domains: [], endsAtUnix: null };
  }
}

function isUrlBlocked(rawUrl) {
  if (!focusState.active || !rawUrl) return false;
  if (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) return false;
  if (rawUrl.startsWith(BLOCKED_PAGE)) return false;

  let hostname = "";
  try {
    hostname = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return false;
  }

  const matched = (focusState.domains || []).some((d) => {
    const clean = String(d).trim().toLowerCase();
    return clean && (hostname === clean || hostname.endsWith(`.${clean}`));
  });

  return focusState.mode === "allowlist" ? !matched : matched;
}

async function checkTab(tabId, url) {
  await syncFocusState();
  if (isUrlBlocked(url)) {
    const target = `${BLOCKED_PAGE}?url=${encodeURIComponent(url)}`;
    await chrome.tabs.update(tabId, { url: target });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.alarms.create("tree-focus-poll", { periodInMinutes: 0.1 });
  await syncFocusState();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "tree-focus-poll") {
    await syncFocusState();
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "loading") {
    await checkTab(tabId, changeInfo.url || tab.url);
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId);
  if (tab && tab.url) {
    await checkTab(activeInfo.tabId, tab.url);
  }
});
