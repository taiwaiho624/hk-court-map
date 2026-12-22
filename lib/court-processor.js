const { resolveCoords } = require("../venue-coords-fallback");

const FEEDS_META = {
  basketball: {
    sport: "basketball",
    labelTC: "籃球場",
    url: "https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/basketball/file"
  },
  soccer: {
    sport: "soccer",
    labelTC: "草地足球場",
    url: "https://data.smartplay.lcsd.gov.hk/rest/cms/api/v1/publ/contents/open-data/turf-soccer-pitch/file"
  }
};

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

function getAllAvailableDates(rawBySport) {
  const allDateSet = new Set();
  for (const key of Object.keys(FEEDS_META)) {
    const rows = rawBySport[key] || [];
    for (const r of rows) {
      if (r.Available_Date) allDateSet.add(r.Available_Date);
    }
  }
  return Array.from(allDateSet).sort();
}

function buildVenuesPayload({
  rawBySport,
  lastFetchedAt,
  lastError = {},
  requestedDate = "",
  cacheTtlMs = 5 * 60 * 1000
}) {
  const { todayHK, nowTimeHK } = getHKDateTime();
  const availableDates = getAllAvailableDates(rawBySport);
  const dateSet = new Set(availableDates);

  let selectedDate = requestedDate;
  if (!selectedDate || !dateSet.has(selectedDate)) {
    selectedDate = dateSet.has(todayHK)
      ? todayHK
      : (availableDates[0] || todayHK);
  }

  const isToday = selectedDate === todayHK;
  const venueMap = new Map();

  for (const key of Object.keys(FEEDS_META)) {
    const rows = rawBySport[key] || [];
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
          sportLabelTC: FEEDS_META[key].labelTC,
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

    const slotByTime = new Map();

    for (const fac of v.facilityMap.values()) {
      fac.slots.sort((a, b) => a.start.localeCompare(b.start));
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

    const nowSlot = timeline.find((t) => t.isNow) || null;
    const nextSlot = !nowSlot && isToday ? timeline.find((t) => t.start > nowTimeHK) || null : null;

    let status;
    if (totalSlots === 0) status = "closed";
    else if (bookedSlots === totalSlots) status = "full";
    else if (bookedSlots / totalSlots >= 0.7) status = "busy";
    else status = "available";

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

  const hasData = venues.length > 0 || Boolean(rawBySport.basketball || rawBySport.soccer);
  const errors = Object.entries(lastError)
    .filter(([, e]) => Boolean(e))
    .map(([k, e]) => `${FEEDS_META[k]?.labelTC || k}: ${e}`);

  const oldestFetch = Math.min(
    lastFetchedAt.basketball || Infinity,
    lastFetchedAt.soccer || Infinity
  );
  const isStale = oldestFetch !== Infinity && Date.now() - oldestFetch > cacheTtlMs;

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
      basketball: lastFetchedAt.basketball ? new Date(lastFetchedAt.basketball).toISOString() : null,
      soccer: lastFetchedAt.soccer ? new Date(lastFetchedAt.soccer).toISOString() : null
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

module.exports = {
  FEEDS_META,
  getHKDateTime,
  getAllAvailableDates,
  buildVenuesPayload
};
