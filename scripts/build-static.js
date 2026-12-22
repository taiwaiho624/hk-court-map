const fs = require("fs");
const path = require("path");
const {
  FEEDS_META,
  getAllAvailableDates,
  buildVenuesPayload
} = require("../lib/court-processor");

const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const CACHE_DIR = path.join(ROOT, "cache");
const FALLBACK_DATA_DIR = path.join(PUBLIC_DIR, "data");
const DIST_DIR = path.join(ROOT, "dist");
const DIST_DATA_DIR = path.join(DIST_DIR, "data");

const args = new Set(process.argv.slice(2));
const FROM_CACHE_ONLY = args.has("--from-cache");
const SAVE_TO_PUBLIC = args.has("--save-public");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchFeed(url, attempts = 2) {
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Accept-Encoding": "gzip, deflate, br"
        },
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const json = await res.json();
      if (!Array.isArray(json)) throw new Error("Unexpected non-array response");
      return json;
    } catch (err) {
      lastErr = err;
      if (attempt < attempts) {
        console.warn(`[Build] Attempt ${attempt} failed (${err.message}), retrying in 3s...`);
        await sleep(3000);
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

function copyStaticFiles(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const file of ["index.html", "styles.css", "app.js"]) {
    fs.copyFileSync(path.join(PUBLIC_DIR, file), path.join(targetDir, file));
  }
  fs.writeFileSync(path.join(targetDir, ".nojekyll"), "", "utf8");
}

function loadFallbackDay(dateStr) {
  const file = path.join(FALLBACK_DATA_DIR, `${dateStr}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function mergeMissingSportsFromFallback(payload, missingSports, fallbackDay) {
  if (!fallbackDay || !Array.isArray(fallbackDay.venues) || missingSports.length === 0) {
    return payload;
  }
  const missingSet = new Set(missingSports);
  const extraVenues = fallbackDay.venues.filter((v) => missingSet.has(v.sport));
  if (!extraVenues.length) return payload;

  payload.venues = payload.venues.concat(extraVenues);
  payload.venues.sort(
    (a, b) => b.bookedRate - a.bookedRate || a.venueNameTC.localeCompare(b.venueNameTC, "zh-HK")
  );

  // Recalculate summary
  let basketballVenues = 0;
  let soccerVenues = 0;
  let totalSlots = 0;
  let bookedSlots = 0;
  let availableSlots = 0;
  for (const v of payload.venues) {
    if (v.sport === "basketball") basketballVenues++;
    if (v.sport === "soccer") soccerVenues++;
    totalSlots += v.totalSlots || 0;
    bookedSlots += v.bookedSlots || 0;
    availableSlots += v.availableSlots || 0;
  }
  payload.summary = {
    totalVenues: payload.venues.length,
    basketballVenues,
    soccerVenues,
    totalSlots,
    bookedSlots,
    availableSlots
  };
  for (const sport of missingSports) {
    if (!payload.lastUpdated[sport] && fallbackDay.lastUpdated?.[sport]) {
      payload.lastUpdated[sport] = fallbackDay.lastUpdated[sport];
    }
  }
  return payload;
}

function copyExistingFallbackData(targetDataDir) {
  if (!fs.existsSync(FALLBACK_DATA_DIR)) return false;
  const files = fs.readdirSync(FALLBACK_DATA_DIR).filter((f) => f.endsWith(".json"));
  if (!files.length) return false;
  fs.mkdirSync(targetDataDir, { recursive: true });
  for (const f of files) {
    fs.copyFileSync(path.join(FALLBACK_DATA_DIR, f), path.join(targetDataDir, f));
  }
  return true;
}

async function main() {
  const rawBySport = { basketball: null, soccer: null };
  const lastFetchedAt = { basketball: 0, soccer: 0 };
  const lastError = { basketball: null, soccer: null };

  const cacheMap = {
    basketball: path.join(CACHE_DIR, "basketball.json"),
    soccer: path.join(CACHE_DIR, "turf-soccer-pitch.json")
  };

  if (FROM_CACHE_ONLY) {
    const metaPath = path.join(CACHE_DIR, "meta.json");
    const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : {};
    for (const key of Object.keys(FEEDS_META)) {
      if (fs.existsSync(cacheMap[key])) {
        rawBySport[key] = JSON.parse(fs.readFileSync(cacheMap[key], "utf8"));
        lastFetchedAt[key] = meta[key] || fs.statSync(cacheMap[key]).mtimeMs;
        console.log(`[Build] Loaded ${key} from local cache: ${rawBySport[key].length} rows`);
      }
    }
  } else {
    const keys = Object.keys(FEEDS_META);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (i > 0) await sleep(1500);
      try {
        const data = await fetchFeed(FEEDS_META[key].url);
        rawBySport[key] = data;
        lastFetchedAt[key] = Date.now();
        console.log(`[Build] Fetched live ${key}: ${data.length} rows`);
      } catch (err) {
        lastError[key] = err.message;
        console.warn(`[Build] Failed fetching ${key}: ${err.message}`);
        if (fs.existsSync(cacheMap[key])) {
          rawBySport[key] = JSON.parse(fs.readFileSync(cacheMap[key], "utf8"));
          lastFetchedAt[key] = fs.statSync(cacheMap[key]).mtimeMs;
          console.log(`[Build] Fallback to local cache for ${key}`);
        }
      }
    }
  }

  copyStaticFiles(DIST_DIR);

  const hasFresh = Boolean(rawBySport.basketball || rawBySport.soccer);
  if (!hasFresh) {
    console.warn("[Build] No live/cache data available; preserving committed public/data snapshot...");
    const copied = copyExistingFallbackData(DIST_DATA_DIR);
    if (!copied) {
      throw new Error("Could not fetch SmartPLAY data and no fallback snapshot exists.");
    }
    console.log("[Build] Preserved existing fallback snapshot in dist/data.");
    return;
  }

  const missingSports = Object.keys(FEEDS_META).filter((k) => !rawBySport[k]);
  const dates = getAllAvailableDates(rawBySport);
  const targetDirs = SAVE_TO_PUBLIC ? [DIST_DATA_DIR, FALLBACK_DATA_DIR] : [DIST_DATA_DIR];

  for (const dir of targetDirs) {
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith(".json")) fs.unlinkSync(path.join(dir, f));
      }
    } else {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const indexManifest = {
    generatedAt: new Date().toISOString(),
    availableDates: dates,
    lastUpdated: {
      basketball: lastFetchedAt.basketball ? new Date(lastFetchedAt.basketball).toISOString() : null,
      soccer: lastFetchedAt.soccer ? new Date(lastFetchedAt.soccer).toISOString() : null
    },
    errors: Object.entries(lastError)
      .filter(([, e]) => Boolean(e))
      .map(([k, e]) => `${FEEDS_META[k].labelTC}: ${e}`)
  };

  for (const d of dates) {
    let payload = buildVenuesPayload({
      rawBySport,
      lastFetchedAt,
      lastError,
      requestedDate: d
    });
    if (missingSports.length > 0) {
      payload = mergeMissingSportsFromFallback(payload, missingSports, loadFallbackDay(d));
    }
    const serialized = JSON.stringify(payload);
    for (const dir of targetDirs) {
      fs.writeFileSync(path.join(dir, `${d}.json`), serialized, "utf8");
    }
  }

  for (const dir of targetDirs) {
    fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify(indexManifest), "utf8");
  }

  console.log(`[Build] Generated static site in dist/ for ${dates.length} dates (${dates[0]} .. ${dates[dates.length - 1]}).`);
}

main().catch((err) => {
  console.error("[Build] Fatal error:", err);
  process.exit(1);
});
