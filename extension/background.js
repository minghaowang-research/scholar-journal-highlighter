const DATA_URL =
  "https://raw.githubusercontent.com/minghaowang-research/scholar-journal-highlighter/main/data/journals.json";
const CONFIG_URL =
  "https://raw.githubusercontent.com/minghaowang-research/scholar-journal-highlighter/main/data/config.json";
const CACHE_KEY = "journalData";
const CACHE_TS_KEY = "journalDataTimestamp";
const CACHE_SRC_KEY = "journalDataSource";
const CONFIG_CACHE_KEY = "configData";
const CONFIG_CACHE_TS_KEY = "configDataTimestamp";
const CACHE_TTL = 24 * 60 * 60 * 1000;
const DOI_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const CURRENT_VERSION = 3;
const CROSSREF_API = "https://api.crossref.org/works";

async function loadBundledData() {
  const url = chrome.runtime.getURL("journals.json");
  const resp = await fetch(url);
  return resp.json();
}

async function fetchJournalData(forceRefresh = false) {
  if (!forceRefresh) {
    const cached = await chrome.storage.local.get([CACHE_KEY, CACHE_TS_KEY]);
    if (cached[CACHE_KEY] && cached[CACHE_TS_KEY]) {
      if (cached[CACHE_KEY].version === CURRENT_VERSION) {
        const age = Date.now() - cached[CACHE_TS_KEY];
        if (age < CACHE_TTL) {
          return cached[CACHE_KEY];
        }
      }
    }
  }

  try {
    const resp = await fetch(DATA_URL);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.version !== CURRENT_VERSION) throw new Error(`unsupported data version ${data.version}`);
    await chrome.storage.local.set({
      [CACHE_KEY]: data,
      [CACHE_TS_KEY]: Date.now(),
      [CACHE_SRC_KEY]: "remote",
    });
    return data;
  } catch (err) {
    console.warn("Scholar Journal Highlighter: remote fetch failed, using bundled data");
    const bundled = await loadBundledData();
    await chrome.storage.local.set({
      [CACHE_KEY]: bundled,
      [CACHE_TS_KEY]: Date.now(),
      [CACHE_SRC_KEY]: "bundled",
    });
    return bundled;
  }
}

async function fetchConfig() {
  const cached = await chrome.storage.local.get([CONFIG_CACHE_KEY, CONFIG_CACHE_TS_KEY]);
  if (cached[CONFIG_CACHE_KEY] && cached[CONFIG_CACHE_TS_KEY]) {
    if (Date.now() - cached[CONFIG_CACHE_TS_KEY] < CACHE_TTL) {
      return cached[CONFIG_CACHE_KEY];
    }
  }

  try {
    const resp = await fetch(CONFIG_URL);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    await chrome.storage.local.set({
      [CONFIG_CACHE_KEY]: data,
      [CONFIG_CACHE_TS_KEY]: Date.now(),
    });
    return data;
  } catch (err) {
    console.warn("Scholar Journal Highlighter: config fetch failed");
    return cached[CONFIG_CACHE_KEY] || { scihubUrl: "https://www.sci-hub.pub/", defaultProxyUrl: "" };
  }
}

function doiCacheKey(title) {
  // Keep letters and digits of every script: with a-z0-9 only, all Chinese, Japanese, Korean or
  // Cyrillic titles became the same key "doi_" and shared one cached DOI.
  return "doi_" + title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").substring(0, 80);
}

async function lookupDOI(title) {
  const key = doiCacheKey(title);
  const tsKey = key + "_ts";
  const cached = await chrome.storage.local.get([key, tsKey]);
  if (cached[key] !== undefined && cached[tsKey] && Date.now() - cached[tsKey] < DOI_CACHE_TTL) {
    return cached[key];
  }
  return fetchDOI(title);
}

async function lookupDOIWithStatus(title) {
  const key = doiCacheKey(title);
  const tsKey = key + "_ts";
  const cached = await chrome.storage.local.get([key, tsKey]);
  if (cached[key] !== undefined && cached[tsKey] && Date.now() - cached[tsKey] < DOI_CACHE_TTL) {
    return { doi: cached[key], error: null };
  }
  return fetchDOIWithStatus(title);
}

async function fetchDOIWithStatus(title) {
  try {
    const query = encodeURIComponent(title.substring(0, 300));
    const resp = await fetch(`${CROSSREF_API}?query.bibliographic=${query}&rows=1`);
    if (resp.status === 429) {
      return { doi: null, error: "rate_limited" };
    }
    if (!resp.ok) return { doi: null, error: "api_error" };
    const data = await resp.json();

    let doi = null;
    if (data.message?.items?.length > 0) {
      doi = data.message.items[0].DOI || null;
    }

    const key = doiCacheKey(title);
    await chrome.storage.local.set({ [key]: doi, [key + "_ts"]: Date.now() });
    return { doi, error: doi ? null : "no_result" };
  } catch (err) {
    console.warn("Scholar Journal Highlighter: DOI lookup failed", err);
    return { doi: null, error: "api_error" };
  }
}

async function fetchDOI(title) {
  try {
    const query = encodeURIComponent(title.substring(0, 300));
    const resp = await fetch(`${CROSSREF_API}?query.bibliographic=${query}&rows=1`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();

    let doi = null;
    if (data.message?.items?.length > 0) {
      doi = data.message.items[0].DOI || null;
    }

    const key = doiCacheKey(title);
    await chrome.storage.local.set({ [key]: doi, [key + "_ts"]: Date.now() });
    return doi;
  } catch (err) {
    console.warn("Scholar Journal Highlighter: DOI lookup failed", err);
    return null;
  }
}

function isPublisherUrl(href) {
  if (!href || href.startsWith("/") || href.startsWith("#") || href.startsWith("javascript:")) return false;
  const skip = ["scholar.google", "google.com", "googleapis.com", "gstatic.com",
    "accounts.google", "youtube.com", "support.google", "chrome.google", "mozilla.com",
    "ezproxy.", "proxy1.cl.", "proxy2.cl.", "openathens.net"];
  return !skip.some((d) => href.includes(d));
}

function extractDOIFromUrl(url) {
  const match = url.match(/\b(10\.\d{4,}\/[^\s?#]+)/);
  if (!match) return null;
  return match[1]
    .replace(/\.pdf$/i, "")
    // Publisher page suffixes that are not part of the DOI (.../full, .../full/html, .../abstract)
    .replace(/(\/(full|pdf|epdf|abstract|html))+$/i, "")
    // Oxford article pages add a numeric article id after the DOI (10.1093/jcr/ucad027/7128246)
    .replace(/^(10\.1093\/.+\/[^\/]+)\/\d+$/, "$1")
    .replace(/[.,;:)\]]+$/, "");
}

async function resolvePaperFromCitation(citationUrl, title) {
  let publisherUrl = null;
  let doi = null;

  try {
    const resp = await fetch(citationUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const html = await resp.text();
    const hrefRegex = /href="([^"]+)"/g;
    let match;
    while ((match = hrefRegex.exec(html)) !== null) {
      const href = match[1].replace(/&amp;/g, "&");
      if (isPublisherUrl(href)) {
        const d = extractDOIFromUrl(href);
        if (d) {
          doi = d;
          publisherUrl = href.split("?")[0];
          break;
        }
        if (!publisherUrl) publisherUrl = href.split("?")[0];
      }
    }
  } catch (err) {
    console.warn("Scholar Journal Highlighter: citation page fetch failed", err);
  }

  if (!doi) {
    const lookup = await lookupDOIWithStatus(title);
    doi = lookup.doi;
    if (!doi && lookup.error) {
      return { doi: null, publisherUrl, error: lookup.error };
    }
  }

  return { doi, publisherUrl, error: null };
}

async function fetchAllProfilePublications(profileUrl) {
  const url = new URL(profileUrl);
  const userId = url.searchParams.get("user");
  if (!userId) return { publications: [], total: 0, complete: true };

  const hl = url.searchParams.get("hl") || "en";
  const allJournals = [];
  let cstart = 0;
  const pagesize = 100;
  let complete = true; // false when Scholar refused a page, so the counts cover only part of the profile

  while (true) {
    const fetchUrl = `https://scholar.google.com/citations?user=${userId}&hl=${hl}&cstart=${cstart}&pagesize=${pagesize}`;
    try {
      const resp = await fetch(fetchUrl);
      if (!resp.ok) { complete = false; break; }
      const html = await resp.text();

      const rowRegex = /<tr class="gsc_a_tr[^"]*"[^>]*>([\s\S]*?)<\/tr>/g;
      let rowMatch;
      let rowCount = 0;
      while ((rowMatch = rowRegex.exec(html)) !== null) {
        rowCount++;
        const rowHtml = rowMatch[1];
        const citeMatch = rowHtml.match(/class="gsc_a_ac[^"]*"[^>]*>([\d,]*)</);
        const cites = citeMatch ? parseInt(citeMatch[1].replace(/,/g, ""), 10) || 0 : 0;
        const grayRegex = /<div class="gs_gray[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
        let grayMatch;
        let grayIndex = 0;
        while ((grayMatch = grayRegex.exec(rowHtml)) !== null) {
          if (grayIndex === 1) {
            const text = grayMatch[1].replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").trim();
            allJournals.push({ name: text, cites });
            break;
          }
          grayIndex++;
        }
      }

      if (rowCount < pagesize) break;
      cstart += pagesize;
    } catch (err) {
      console.warn("Scholar Journal Highlighter: profile fetch failed", err);
      complete = false;
      break;
    }
  }

  return { publications: allJournals, total: allJournals.length, complete };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "GET_JOURNALS") {
    fetchJournalData().then(sendResponse);
    return true;
  }
  if (msg.type === "REFRESH_DATA") {
    fetchJournalData(true).then(sendResponse);
    return true;
  }
  if (msg.type === "GET_CONFIG") {
    fetchConfig().then(sendResponse);
    return true;
  }
  if (msg.type === "LOOKUP_DOI") {
    lookupDOI(msg.title).then((doi) => sendResponse({ doi }));
    return true;
  }
  if (msg.type === "GET_PAPER_ACCESS") {
    resolvePaperFromCitation(msg.citationUrl, msg.title).then(sendResponse);
    return true;
  }
  if (msg.type === "FETCH_PROFILE_COUNTS") {
    fetchAllProfilePublications(msg.profileUrl).then(sendResponse);
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  fetchJournalData(true);
  fetchConfig();
});
