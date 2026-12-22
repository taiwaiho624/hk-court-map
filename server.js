const http = require("http");
const fs = require("fs");
const path = require("path");
const { resolveCoords } = require("./venue-coords-fallback");

const PORT = Number(process.env.PORT) || 3456;
const PUBLIC_DIR = path.join(__dirname, "public");
const CACHE_DIR = path.join(__dirname, "cache");
const META_PATH = path.join(CACHE_DIR, "meta.json");

// LCSD SmartPLAY Open Data endpoints (DATA.GOV.HK official feeds, updated every ~5 mins)
const FEEDS = {
  basketball: {
    sport: "basketball",
    labelTC: "籃球場",
    url: "https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/basketball/file",
    cacheFile: path.join(CACHE_DIR, "basketball.json")
  },
  soccer: {
    sport: "soccer",
    labelTC: "草地足球場",
    url: "https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/turf-soccer-pitch/file",
    cacheFile: path.join(CACHE_DIR, "turf-soccer-pitch.json")
  }
};

const CACHE_TTL_MS = 5 * 60 * 1000;       // 5 minutes (matches LCSD refresh interval)
const MIN_REFRESH_GAP_MS = 60 * 1000;     // Prevent manual refresh spam (60s cooldown)
const REQUEST_GAP_MS = 1200;              // Polite delay between sequential upstream fetches

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

const state = {
  raw: { basketball: null, soccer: null },
  lastFetchedAt: { basketball: 0, soccer: 0 },
  lastError: { basketball: null, soccer: null },
  lastAttemptAt: 0,
  fetchInFlight: null
};

function loadDiskCache() {
  try {
    const meta = fs.existsSync(META_PATH)
      ? JSON.parse(fs.readFileSync(META_PATH, "utf8"))
      : {};
    for (const key of Object.keys(FEEDS)) {
      const file = FEEDS[key].cacheFile;
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.raw[key] = parsed;
          state.lastFetchedAt[key] = meta[key] || fs.statSync(file).mtimeMs;
        }
      }
    }
  } catch (err) {
    console.warn("[Cache] Could not load disk cache:", err.message);
  }
}

function saveDiskCache(key, data, timestamp) {
  try {
    fs.writeFileSync(FEEDS[key].cacheFile, JSON.stringify(data), "utf8");
    const meta = fs.existsSync(META_PATH)
      ? JSON.parse(fs.readFileSync(META_PATH, "utf8"))
      : {};
    meta[key] = timestamp;
    fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2), "utf8");
  } catch (err) {
    console.warn(`[Cache] Failed saving ${key}:`, err.message);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchSingleFeed(key) {
  const feed = FEEDS[key];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(feed.url, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*"
      },
      signal: controller.signal
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const text = await res.text();
    const json = JSON.parse(text);
    if (!Array.isArray(json)) {
      throw new Error("Unexpected JSON format (not an array)");
    }
    const now = Date.now();
    state.raw[key] = json;
    state.lastFetchedAt[key] = now;
    state.lastError[key] = null;
    saveDiskCache(key, json, now);
    console.log(`[SmartPLAY] Fetched ${key}: ${json.length} rows`);
    return { ok: true, count: json.length };
  } catch (err) {
    state.lastError[key] = err.message;
    console.warn(`[SmartPLAY] Fetch failed for ${key}: ${err.message}`);
    return { ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function ensureFreshData(force = false) {
  const now = Date.now();
  const needsFetch = Object.keys(FEEDS).some((key) => {
    if (!state.raw[key]) return true;
    return now - state.lastFetchedAt[key] > CACHE_TTL_MS;
  });

  if (!force && !needsFetch) {
    return { refreshed: false };
  }

  // Avoid hammering SmartPLAY if we just tried recently
  if (now - state.lastAttemptAt < (force ? MIN_REFRESH_GAP_MS : 30000) && (state.raw.basketball || state.raw.soccer)) {
    return { refreshed: false, throttled: true };
  }

  if (state.fetchInFlight) {
    return state.fetchInFlight;
  }

  state.fetchInFlight = (async () => {
    state.lastAttemptAt = Date.now();
    const results = {};
    const keys = Object.keys(FEEDS);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (!force && state.raw[key] && Date.now() - state.lastFetchedAt[key] <= CACHE_TTL_MS) {
        results[key] = { ok: true, cached: true };
        continue;
      }
      if (i > 0) await sleep(REQUEST_GAP_MS);
      results[key] = await fetchSingleFeed(key);
    }
    return { refreshed: true, results };
  })();

  try {
    return await state.fetchInFlight;
  } finally {
    state.fetchInFlight = null;
  }
}

function getHKDateTime() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const hour = map.hour === "24" ? "00" : map.hour;
  return {
    todayHK: `${map.year}-${map.month}-${map.day}`,
    nowTimeHK: `${hour}:${map.minute}`
  };
}

function buildVenuesResponse(requestedDate) {
  const { todayHK, nowTimeHK } = getHKDateTime();
  const allDateSet = new Set();

  for (const key of Object.keys(FEEDS)) {
    const rows = state.raw[key] || [];
    for (const r of rows) {
      if (r.Available_Date) allDateSet.add(r.Available_Date);
    }
  }

  const availableDates = Array.from(allDateSet).sort();
  let selectedDate = requestedDate;
  if (!selectedDate || !allDateSet.has(selectedDate)) {
    selectedDate = allDateSet.has(todayHK)
      ? todayHK
      : (availableDates[0] || todayHK);
  }

  const isToday = selectedDate === todayHK;
  const venueMap = new Map();

  for (const key of Object.keys(FEEDS)) {
    const rows = state.raw[key] || [];
    for (const r of rows) {
      if (r.Available_Date !== selectedDate) continue;
      const venueNameTC = (r.Venue_Name_TC || "").trim();
      const venueNameEN = (r.Venue_Name_EN || "").trim();
      const districtTC = (r.District_Name_TC || "").trim();
      const districtEN = (r.District_Name_EN || "").trim();
      const vKey = `${key}::${venueNameTC || venueNameEN}`;

      if (!venueMap.has(vKey)) {
        const coords = resolveCoords(
          venueNameTC,
          venueNameEN,
          districtTC,
          r.Venue_Latitude,
          r.Venue_Longitude
        );
        venueMap.set(vKey, {
          id: vKey,
          sport: key,
          sportLabelTC: FEEDS[key].labelTC,
          venueNameTC,
          venueNameEN,
          districtTC,
          districtEN,
          addressTC: (r.Venue_Address_TC || "").trim(),
          addressEN: (r.Venue_Address_EN || "").trim(),
          phone: (r["Venue_Phone_No."] || "").trim(),
          lat: coords.lat,
          lng: coords.lng,
          coordsApprox: coords.approx,
          facilityMap: new Map()
        });
      }

      const venue = venueMap.get(vKey);
      const fTypeTC = (r.Facility_Type_Name_TC || "").trim();
      const fTypeEN = (r.Facility_Type_Name_EN || "").trim();
      const fLocTC = (r.Facility_Location_Name_TC || "").trim();
      const fLocEN = (r.Facility_Location_Name_EN || "").trim();
      const fKey = `${fTypeTC}||${fLocTC}`;

      if (!venue.facilityMap.has(fKey)) {
        venue.facilityMap.set(fKey, {
          facilityTypeTC: fTypeTC,
          facilityTypeEN: fTypeEN,
          locationTC: fLocTC,
          locationEN: fLocEN,
          slots: []
        });
      }

      const availNum = parseInt(r.Available_Courts, 10);
      const available = Number.isNaN(availNum) ? 0 : availNum;
      venue.facilityMap.get(fKey).slots.push({
        start: (r.Session_Start_Time || "").trim(),
        end: (r.Session_End_Time || "").trim(),
        available,
        booked: available === 0
      });
    }
  }

  // Offset identical coordinates slightly so dual-sport / colocated markers don't completely overlap
  const coordCounts = new Map();
  const venues = [];

  let totalSlotsAll = 0;
  let bookedSlotsAll = 0;
  let availableSlotsAll = 0;
  let basketballVenues = 0;
  let soccerVenues = 0;

  for (const v of venueMap.values()) {
    const cKey = `${v.lat.toFixed(5)},${v.lng.toFixed(5)}`;
    const seen = coordCounts.get(cKey) || 0;
    coordCounts.set(cKey, seen + 1);
    if (seen > 0) {
      const angle = (seen * 2 * Math.PI) / 6;
      v.lat = Number((v.lat + Math.cos(angle) * 0.00022).toFixed(6));
      v.lng = Number((v.lng + Math.sin(angle) * 0.00022).toFixed(6));
    }

    const facilities = [];
    let totalSlots = 0;
    let bookedSlots = 0;
    let availableSlots = 0;
    let remainingTotal = 0;
    let remainingBooked = 0;
    let remainingAvailable = 0;

    // Aggregated by time range across all sub-facilities at this venue
    const slotByTime = new Map();

    for (const fac of v.facilityMap.values()) {
      fac.slots.sort((a, b) => a.start.localeCompare(b.start));
      // Deduplicate identical start-end if any
      const dedup = [];
      const seenT = new Set();
      for (const s of fac.slots) {
        const tk = `${s.start}-${s.end}`;
        if (seenT.has(tk)) continue;
        seenT.add(tk);
        dedup.push(s);
        totalSlots++;
        if (s.booked) bookedSlots++;
        else availableSlots++;

        if (!isToday || s.end > nowTimeHK) {
          remainingTotal++;
          if (s.booked) remainingBooked++;
          else remainingAvailable++;
        }

        if (!slotByTime.has(tk)) {
          slotByTime.set(tk, {
            start: s.start,
            end: s.end,
            totalSubFacilities: 0,
            bookedSubFacilities: 0,
            availableCourts: 0
          });
        }
        const agg = slotByTime.get(tk);
        agg.totalSubFacilities++;
        if (s.booked) agg.bookedSubFacilities++;
        agg.availableCourts += s.available;
      }
      fac.slots = dedup;
      facilities.push(fac);
    }

    const timeline = Array.from(slotByTime.values())
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((t) => ({
        ...t,
        fullyBooked: t.availableCourts === 0,
        partiallyBooked: t.bookedSubFacilities > 0 && t.availableCourts > 0,
        isNow: isToday && t.start <= nowTimeHK && nowTimeHK < t.end,
        isPast: isToday && t.end <= nowTimeHK
      }));

    // Determine "now" status for today
    let nowSlot = timeline.find((t) => t.isNow) || null;
    let nextSlot = !nowSlot && isToday ? timeline.find((t) => t.start > nowTimeHK) || null : null;

    let status;
    if (totalSlots === 0) {
      status = "closed";
    } else if (bookedSlots === totalSlots) {
      status = "full";
    } else if (bookedSlots / totalSlots >= 0.7) {
      status = "busy";
    } else {
      status = "available";
    }

    const bookedTimeSlots = timeline.filter((t) => t.fullyBooked).map((t) => `${t.start}-${t.end}`);

    if (v.sport === "basketball") basketballVenues++;
    if (v.sport === "soccer") soccerVenues++;
    totalSlotsAll += totalSlots;
    bookedSlotsAll += bookedSlots;
    availableSlotsAll += availableSlots;

    venues.push({
      id: v.id,
      sport: v.sport,
      sportLabelTC: v.sportLabelTC,
      venueNameTC: v.venueNameTC,
      venueNameEN: v.venueNameEN,
      districtTC: v.districtTC,
      districtEN: v.districtEN,
      addressTC: v.addressTC,
      addressEN: v.addressEN,
      phone: v.phone,
      lat: v.lat,
      lng: v.lng,
      coordsApprox: v.coordsApprox,
      status,
      totalSlots,
      bookedSlots,
      availableSlots,
      bookedRate: totalSlots > 0 ? Math.round((bookedSlots / totalSlots) * 100) : 0,
      remainingTotal,
      remainingBooked,
      remainingAvailable,
      nowSlot,
      nextSlot,
      bookedTimeSlots,
      timeline,
      facilities
    });
  }

  venues.sort((a, b) => b.bookedRate - a.bookedRate || a.venueNameTC.localeCompare(b.venueNameTC, "zh-HK"));

  const hasData = venues.length > 0 || Boolean(state.raw.basketball || state.raw.soccer);
  const errors = Object.entries(state.lastError)
    .filter(([, e]) => Boolean(e))
    .map(([k, e]) => `${FEEDS[k].labelTC}: ${e}`);

  const oldestFetch = Math.min(
    state.lastFetchedAt.basketball || Infinity,
    state.lastFetchedAt.soccer || Infinity
  );
  const isStale = oldestFetch !== Infinity && Date.now() - oldestFetch > CACHE_TTL_MS;

  return {
    ok: hasData,
    source: !hasData ? "unavailable" : (errors.length > 0 && isStale ? "cache" : "live"),
    errors,
    selectedDate,
    todayHK,
    nowTimeHK,
    isToday,
    availableDates,
    lastUpdated: {
      basketball: state.lastFetchedAt.basketball ? new Date(state.lastFetchedAt.basketball).toISOString() : null,
      soccer: state.lastFetchedAt.soccer ? new Date(state.lastFetchedAt.soccer).toISOString() : null
    },
    summary: {
      totalVenues: venues.length,
      basketballVenues,
      soccerVenues,
      totalSlots: totalSlotsAll,
      bookedSlots: bookedSlotsAll,
      availableSlots: availableSlotsAll
    },
    venues
  };
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function sendJSON(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function serveStatic(reqPath, res) {
  let cleanPath = reqPath === "/" ? "/index.html" : reqPath;
  cleanPath = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, "");
  const fullPath = path.join(PUBLIC_DIR, cleanPath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300"
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
    const pathname = parsedUrl.pathname;

    if (pathname === "/api/courts" && req.method === "GET") {
      const dateParam = parsedUrl.searchParams.get("date") || "";
      const force = parsedUrl.searchParams.get("force") === "1";
      await ensureFreshData(force);
      const data = buildVenuesResponse(dateParam);
      sendJSON(res, 200, data);
      return;
    }

    if (pathname === "/api/refresh" && req.method === "POST") {
      const resRefresh = await ensureFreshData(true);
      const dateParam = parsedUrl.searchParams.get("date") || "";
      const data = buildVenuesResponse(dateParam);
      sendJSON(res, 200, { ...data, refreshMeta: resRefresh });
      return;
    }

    if (pathname === "/api/health" && req.method === "GET") {
      sendJSON(res, 200, {
        status: "ok",
        hasBasketball: Boolean(state.raw.basketball),
        hasSoccer: Boolean(state.raw.soccer),
        lastUpdated: state.lastFetchedAt,
        lastError: state.lastError
      });
      return;
    }

    serveStatic(pathname, res);
  } catch (err) {
    console.error("[Server] Error:", err);
    sendJSON(res, 500, { ok: false, error: err.message });
  }
});

loadDiskCache();

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n========================================`);
  console.log(` HK Court Map Server running!`);
  console.log(` Open: http://localhost:${PORT}`);
  console.log(`========================================\n`);
  // Warm up data gently on startup
  ensureFreshData(false).catch(() => {});
});
