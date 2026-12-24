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

// Text without case, accents, tags, punctuation: "The Market for ‘Lemons’" -> "themarketforlemons"
function plainText(s) {
  return (s || "").replace(/<[^>]*>/g, "").replace(/&(amp;)+/g, "&").replace(/&\w+;/g, " ").replace(/&/g, " and ")
    .normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// authors: surnames, venue, year from the Scholar result line, all optional. The key has the first
// author and the year, because different papers can share a title (Thaler 1985 and 2008).
// Prefix "doi2_": the old "doi_" entries hold unchecked first hits and must not be used.
function doiCacheKey(title, hints = {}) {
  return "doi2_" + [title, hints.authors?.[0], hints.year].map((s) => plainText(String(s || ""))).join("_");
}

function pickCrossrefItem(items, title, hints = {}) {
  // Scholar and CrossRef both may or may not mark a retracted paper in the title
  const unmark = (t) => (t || "").replace(/^\s*retracted( article)?:\s*/i, "");
  const want = plainText(unmark(title));
  const authors = (hints.authors || []).map(plainText).filter(Boolean);
  const venueCut = /…|\.\.\./.test(hints.venue || "");
  const venue = plainText((hints.venue || "").replace(/^\s*the\s+/i, ""));
  let best = null;
  let bestScore = -1;

  for (const item of items) {
    // CrossRef keeps deleted duplicate DOIs; they resolve to a "deleted DOI" page
    if (item.publisher === "Unmaintained records" || /deleted_DOI/i.test(item.resource?.primary?.URL || "")) continue;
    if (/\.supp$/i.test(item.DOI) || item.type === "component") continue;

    const main = plainText(unmark(item.title?.[0]));
    const full = main + plainText(item.subtitle?.[0]);
    const exact = want === main || want === full;
    // One side may lack the subtitle; accepted only together with the author and the year
    // (not "Title: Reply" or "Title: Corrigendum", which are other papers by the same authors)
    const partial = main.length >= 15 && want.length >= 15 && (want.startsWith(main) || main.startsWith(want)) &&
      !/^(a?reply|a?rejoinder|a?comment|corrigendum|erratum|correction|addendum)/.test(
        main.length > want.length ? main.slice(want.length) : want.slice(main.length));
    if (!exact && !partial) continue;

    const year = item.issued?.["date-parts"]?.[0]?.[0];
    const yearGap = hints.year && year ? Math.abs(year - hints.year) : null;
    const container = plainText((item["container-title"]?.[0] || "").replace(/&amp;/g, "&").replace(/^\s*the\s+/i, ""));
    const venueOk = !!venue && !!container && (venueCut ? container.includes(venue) : container === venue);
    const families = (item.author || []).flatMap((a) => (a.family || "").split(/[\s\p{Pd}]+/u)).map(plainText).filter(Boolean);
    const authorOk = authors.some((a) => families.includes(a));

    // Same title by someone else: a review of the book, an encyclopedia entry
    if (authors.length && !authorOk && (families.length || !venueOk)) continue;
    // A review of a book lists the book's author after the reviewer
    const lead = (item.author?.[0]?.family || "").split(/[\s\p{Pd}]+/u).map(plainText).filter(Boolean);
    if (authors.length && !venueOk && lead.length && !lead.some((f) => authors.includes(f))) continue;
    if (!exact && !(authorOk && yearGap !== null && yearGap <= 1)) continue;

    const isJournal = item.type === "journal-article" && !/^10\.2139\//.test(item.DOI);
    // Other venue and another time: a reprint or a book review, not the paper on the page.
    // Journal versions may come up to 3 years after the working paper.
    if (!venueOk && yearGap !== null && yearGap > (isJournal ? 3 : 1)) continue;

    const score = (exact ? 3 : 0) + (venueOk ? 8 : 0) + (isJournal ? 4 : 0) + (yearGap === 0 ? 2.5 : yearGap === 1 ? 2 : 0) +
      (item.publisher === "JSTOR" ? 0 : 1) + // JSTOR twins of publisher DOIs
      // Still equal (a digest or a translation with the same title and author): the more cited record
      Math.min(item["is-referenced-by-count"] || 0, 4000) / 10000;
    if (score > bestScore) { best = item; bestScore = score; }
  }
  return best ? best.DOI : null;
}

const crossrefJobs = [];
let crossrefBusy = false;
let crossrefFailedAt = 0;
const pendingLookups = new Map();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// CrossRef allows 1 search per second (header x-rate-limit-limit) and answers 429 above that, so
// requests run one after another. A 429 can also show up as a failed fetch, so both are retried.
// urgent: the user is waiting for this one (a click, or the pointer is on the result).
function crossrefFetch(url, key, urgent) {
  return new Promise((resolve) => {
    const job = { url, key, asked: Date.now(), resolve };
    if (urgent) crossrefJobs.unshift(job); else crossrefJobs.push(job);
    runCrossrefJobs();
  });
}

async function runCrossrefJobs() {
  if (crossrefBusy) return;
  crossrefBusy = true;
  try {
    while (crossrefJobs.length) {
      const job = crossrefJobs.shift();
      // CrossRef failed three times while this one was waiting: answer now, a click tries again
      if (job.asked <= crossrefFailedAt) { job.resolve(null); continue; }
      let resp = null;
      let limited = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        resp = await fetch(job.url, { signal: AbortSignal.timeout(15000) }).catch(() => null);
        if (resp && resp.status !== 429) break;
        limited = !!resp;
        resp = null;
        if (attempt < 3) await wait(2000 * attempt);
      }
      if (resp) {
        job.resolve(resp);
        await wait(1100);
      } else {
        crossrefFailedAt = Date.now();
        job.resolve(limited ? { status: 429, ok: false } : null);
      }
    }
  } finally {
    crossrefBusy = false;
  }
}

function prioritizeLookup(key) {
  const i = crossrefJobs.findIndex((j) => j.key === key);
  if (i > 0) crossrefJobs.unshift(crossrefJobs.splice(i, 1)[0]);
}

async function fetchDOIWithStatus(title, hints = {}, urgent = false) {
  try {
    const key = doiCacheKey(title, hints);
    // Title alone often leaves the paper out of the first results; author, venue and year bring it up
    const venue = (hints.venue || "").replace(/…|\.\.\./g, "");
    const query = [title.substring(0, 300), hints.authors?.[0], venue, hints.year].filter(Boolean).join(" ");
    const select = "DOI,title,subtitle,author,publisher,type,issued,container-title,resource,is-referenced-by-count";
    const url = `${CROSSREF_API}?query.bibliographic=${encodeURIComponent(query)}&rows=10&select=${select}`;

    // CrossRef now and then answers with fewer rows than asked although it has more, and the
    // paper can be among the missing ones: ask once more, and do not keep a result from such answers.
    let items = [];
    let incomplete = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const resp = await crossrefFetch(url, key, urgent || attempt > 1);
      if (!resp || !resp.ok) {
        if (attempt === 1) return { doi: null, error: resp && resp.status === 429 ? "rate_limited" : "api_error" };
        break;
      }
      const message = (await resp.json()).message || {};
      const got = message.items || [];
      items = items.concat(got);
      incomplete = got.length < Math.min(10, message["total-results"] || 0);
      if (!incomplete) break;
    }
    const doi = pickCrossrefItem(items, title, hints);
    if (incomplete) return { doi, error: doi ? null : "api_error" };

    await chrome.storage.local.set({ [key]: doi, [key + "_ts"]: Date.now() });
    return { doi, error: doi ? null : "no_result" };
  } catch (err) {
    console.warn("Scholar Journal Highlighter: DOI lookup failed", err);
    return { doi: null, error: "api_error" };
  }
}

async function lookupDOIWithStatus(title, hints = {}, urgent = false) {
  const key = doiCacheKey(title, hints);
  const tsKey = key + "_ts";
  const cached = await chrome.storage.local.get([key, tsKey]);
  if (cached[key] !== undefined && cached[tsKey] && Date.now() - cached[tsKey] < DOI_CACHE_TTL) {
    return { doi: cached[key], error: cached[key] ? null : "no_result" };
  }
  // The Sci-Hub and the EBSCO button ask for the same paper at the same moment
  if (!pendingLookups.has(key)) {
    pendingLookups.set(key, fetchDOIWithStatus(title, hints, urgent).finally(() => pendingLookups.delete(key)));
  } else if (urgent) {
    prioritizeLookup(key);
  }
  return pendingLookups.get(key);
}

function isPublisherUrl(href) {
  if (!href || href.startsWith("/") || href.startsWith("#") || href.startsWith("javascript:")) return false;
  const skip = ["scholar.google", "google.com", "googleapis.com", "gstatic.com",
    "accounts.google", "youtube.com", "support.google", "chrome.google", "mozilla.com",
    "ezproxy.", "proxy1.cl.", "proxy2.cl.", "openathens.net"];
  return !skip.some((d) => href.includes(d));
}

function extractDOIFromUrl(url) {
  // Cut at ? # before decoding, so %3F and %23 inside a DOI survive (10.1002/(SICI)...CO;2-%23)
  const match = url.match(/(?:\b|%2F)(10\.\d{4,}(?:\/|%2F)[^\s?#]+)/i);
  if (!match) return null;
  let doi = match[1];
  // DOI inside the query string (articles?id=10.1257/aer.1&from=f): the next parameter is not part of it
  if (url.slice(0, match.index).includes("?")) doi = doi.split("&")[0];
  try { doi = decodeURIComponent(doi); } catch (_) {}
  doi = doi
    .replace(/\/+$/, "")
    .replace(/\.pdf$/i, "")
    // Publisher page suffixes that are not part of the DOI (.../full, .../full/html, .../meta, .../suppl_file/x)
    .replace(/\/(full|pdf|epdf|abstract|html|meta|summary|fulltext\.html|figures|references|tables|citedby|metrics|suppl_file)(\/.*)?$/i, "")
    // bioRxiv and medRxiv: version and view (10.1101/2020.03.22.002386v3.full)
    .replace(/^(10\.(?:1101|64898)\/\d[\d.]*\d)(v\d+)?(\.(full|abstract|short|supplementary|article).*)?$/i, "$1");
  // Taylor & Francis books: title after the DOI (10.4324/9780203771587/statistical-power-..., 10.1201/b16018/bayesian-...)
  if (/taylorfrancis/i.test(url)) doi = doi.replace(/^(10\.\d{4,}\/[^\/]+(?:\/\d+(?=\/|$))?)(\/.*)?$/, "$1");
  // Oxford, MIT Press and other Silverchair sites: numeric article id (and title) after the DOI
  if (/article[a-z-]*\/doi\//i.test(url)) doi = doi.replace(/^(10\.\d{4,}\/.+?)\/\d{4,}(\/[^\/]*)?$/, "$1");
  if (/^10\.1093\//.test(doi)) doi = doi.replace(/^(10\.1093\/.+\/[^\/]+)\/\d{5,}$/, "$1");
  // Trailing punctuation; a closing bracket stays when it is part of the DOI (10.1061/(ASCE)...128:5(375))
  while (/[.,;:]$/.test(doi) || (/\)$/.test(doi) && doi.split(")").length > doi.split("(").length)
    || (/\]$/.test(doi) && doi.split("]").length > doi.split("[").length)) doi = doi.slice(0, -1);
  return doi;
}

// Keeps the query string, because many sites carry the paper id there (SSRN abstract_id, AEA
// articles?id=, dialnet codigo=); only access tokens and tracking parameters are dropped.
function stripQueryParams(url) {
  const i = url.indexOf("?");
  if (i < 0) return url;
  const hash = url.indexOf("#", i);
  const query = hash < 0 ? url.slice(i + 1) : url.slice(i + 1, hash);
  const kept = query.split("&")
    .filter((p) => p && !/^(casa_token|needAccess|redirectedFrom|login|licenseType|pq-origsite|utm_[a-z]+|download=true)(=|$)/i.test(p))
    .join("&");
  return url.slice(0, i) + (kept ? "?" + kept : "") + (hash < 0 ? "" : url.slice(hash));
}

async function resolvePaperFromCitation(citationUrl, title, hints, urlOnly) {
  let publisherUrl = null;
  let doi = null;
  let pageFailed = false;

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
          publisherUrl = stripQueryParams(href);
          break;
        }
        if (!publisherUrl) publisherUrl = stripQueryParams(href);
      }
    }
  } catch (err) {
    pageFailed = true;
    console.warn("Scholar Journal Highlighter: citation page fetch failed", err);
  }

  // The Library button only needs the page: it does not wait for CrossRef
  if (urlOnly && publisherUrl) return { doi, publisherUrl, error: doi ? null : "not_looked_up" };

  if (!doi) {
    const lookup = await lookupDOIWithStatus(title, hints, true); // a click: ahead of page lookups
    doi = lookup.doi;
    if (!doi && lookup.error) {
      // Scholar refused the page: not a final answer, the next click tries again
      return { doi: null, publisherUrl, error: pageFailed && lookup.error === "no_result" ? "api_error" : lookup.error };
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
    lookupDOIWithStatus(msg.title, msg.hints).then(sendResponse);
    return true;
  }
  if (msg.type === "PRIORITIZE_DOI") {
    prioritizeLookup(doiCacheKey(msg.title, msg.hints));
    return false;
  }
  if (msg.type === "GET_PAPER_ACCESS") {
    resolvePaperFromCitation(msg.citationUrl, msg.title, msg.hints, msg.urlOnly).then(sendResponse);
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
