(() => {
  const HK_CENTER = [22.3193, 114.1694];
  const HK_DEFAULT_ZOOM = 12;

  const BASEMAPS = {
    landsd: {
      layers: [
        {
          url: "https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/basemap/WGS84/{z}/{x}/{y}.png",
          options: {
            minZoom: 10,
            maxZoom: 20,
            attribution: "&copy; 香港特別行政區政府地政總署 Lands Department"
          }
        },
        {
          url: "https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/label/hk/tc/WGS84/{z}/{x}/{y}.png",
          options: {
            minZoom: 10,
            maxZoom: 20,
            attribution: ""
          }
        }
      ]
    },
    satellite: {
      layers: [
        {
          url: "https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/imagery/WGS84/{z}/{x}/{y}.png",
          options: {
            minZoom: 10,
            maxZoom: 20,
            attribution: "&copy; 香港特別行政區政府地政總署 Lands Department"
          }
        },
        {
          url: "https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/label/hk/tc/WGS84/{z}/{x}/{y}.png",
          options: {
            minZoom: 10,
            maxZoom: 20,
            attribution: ""
          }
        }
      ]
    },
    osm: {
      layers: [
        {
          url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          options: {
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap contributors"
          }
        }
      ]
    },
    esri: {
      layers: [
        {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
          options: {
            maxZoom: 19,
            attribution: "Tiles &copy; Esri"
          }
        }
      ]
    }
  };

  const appState = {
    payload: null,
    selectedDate: "",
    sport: "all",
    district: "all",
    statusFilter: "all",
    period: "all",
    search: "",
    sortBy: "bookedRateDesc",
    selectedVenueId: null,
    hidePast: false,
    userLocationMarker: null
  };

  // DOM Elements
  const el = {
    datePills: document.getElementById("datePills"),
    statusBadge: document.getElementById("statusBadge"),
    statusText: document.getElementById("statusText"),
    basemapSelect: document.getElementById("basemapSelect"),
    refreshBtn: document.getElementById("refreshBtn"),
    mobileSidebarToggle: document.getElementById("mobileSidebarToggle"),
    sidebar: document.getElementById("sidebar"),
    kpiVenues: document.getElementById("kpiVenues"),
    kpiBooked: document.getElementById("kpiBooked"),
    kpiAvail: document.getElementById("kpiAvail"),
    searchInput: document.getElementById("searchInput"),
    districtSelect: document.getElementById("districtSelect"),
    statusFilterSelect: document.getElementById("statusFilterSelect"),
    sortSelect: document.getElementById("sortSelect"),
    alertBanner: document.getElementById("alertBanner"),
    listCountText: document.getElementById("listCountText"),
    venueList: document.getElementById("venueList"),
    locateBtn: document.getElementById("locateBtn"),
    resetViewBtn: document.getElementById("resetViewBtn"),
    detailPanel: document.getElementById("detailPanel"),
    closeDetailBtn: document.getElementById("closeDetailBtn"),
    detailSportBadge: document.getElementById("detailSportBadge"),
    detailDistrictBadge: document.getElementById("detailDistrictBadge"),
    detailStatusBadge: document.getElementById("detailStatusBadge"),
    detailTitle: document.getElementById("detailTitle"),
    detailSubTitle: document.getElementById("detailSubTitle"),
    detailAddress: document.getElementById("detailAddress"),
    detailPhone: document.getElementById("detailPhone"),
    detailGoogleMaps: document.getElementById("detailGoogleMaps"),
    bookedSectionTitle: document.getElementById("bookedSectionTitle"),
    bookedRatioChip: document.getElementById("bookedRatioChip"),
    bookedChipsContainer: document.getElementById("bookedChipsContainer"),
    hidePastCheckbox: document.getElementById("hidePastCheckbox"),
    facilitiesTimeline: document.getElementById("facilitiesTimeline")
  };

  // Initialize Leaflet Map
  const map = L.map("map", {
    center: HK_CENTER,
    zoom: HK_DEFAULT_ZOOM,
    minZoom: 10,
    maxZoom: 19,
    zoomControl: true
  });

  const basemapGroup = L.layerGroup().addTo(map);
  const markerLayer = L.layerGroup().addTo(map);
  const markersById = new Map();

  function setBasemap(key) {
    const cfg = BASEMAPS[key] || BASEMAPS.landsd;
    basemapGroup.clearLayers();
    for (const def of cfg.layers) {
      L.tileLayer(def.url, def.options).addTo(basemapGroup);
    }
  }

  setBasemap("landsd");

  // Helper: Check if a slot falls in selected time period
  function slotMatchesPeriod(slot, period, isToday, nowTimeHK) {
    if (period === "all") return true;
    if (period === "now") {
      if (!isToday) return true;
      // Match currently ongoing slot, or if late night/between slots, match upcoming slots within next 2 hours
      return slot.start <= nowTimeHK && nowTimeHK < slot.end;
    }
    const hour = parseInt(slot.start.split(":")[0], 10);
    if (period === "morning") return hour < 12;
    if (period === "afternoon") return hour >= 12 && hour < 18;
    if (period === "evening") return hour >= 18;
    return true;
  }

  // Compute period-aware stats for a venue
  function computeVenuePeriodView(venue) {
    const isToday = Boolean(appState.payload?.isToday);
    const nowTimeHK = appState.payload?.nowTimeHK || "00:00";
    const period = appState.period;

    let totalSlots = 0;
    let bookedSlots = 0;
    let availableSlots = 0;

    for (const fac of venue.facilities) {
      for (const s of fac.slots) {
        if (!slotMatchesPeriod(s, period, isToday, nowTimeHK)) continue;
        totalSlots++;
        if (s.booked) bookedSlots++;
        else availableSlots++;
      }
    }

    const filteredTimeline = venue.timeline.filter((t) =>
      slotMatchesPeriod(t, period, isToday, nowTimeHK)
    );
    const bookedTimes = filteredTimeline
      .filter((t) => t.fullyBooked)
      .map((t) => `${t.start}-${t.end}`);

    let status = "closed";
    if (totalSlots > 0) {
      if (bookedSlots === totalSlots) status = "full";
      else if (bookedSlots / totalSlots >= 0.7) status = "busy";
      else status = "available";
    }

    return {
      venue,
      totalSlots,
      bookedSlots,
      availableSlots,
      bookedRate: totalSlots > 0 ? Math.round((bookedSlots / totalSlots) * 100) : 0,
      status,
      bookedTimes,
      filteredTimeline
    };
  }

  function formatDatePill(dateStr, todayHK) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
    const wd = weekdays[dt.getUTCDay()];
    if (dateStr === todayHK) {
      return `今日 (${m}/${d})`;
    }
    return `${m}/${d} (週${wd})`;
  }

  function formatRelativeUpdate(lastUpdatedObj) {
    const times = [lastUpdatedObj?.basketball, lastUpdatedObj?.soccer]
      .filter(Boolean)
      .map((iso) => new Date(iso).getTime());
    if (!times.length) return "未有數據";
    const latest = new Date(Math.max(...times));
    return latest.toLocaleTimeString("zh-HK", {
      timeZone: "Asia/Hong_Kong",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function statusLabel(status) {
    if (status === "full") return "已被 Book 滿";
    if (status === "busy") return "大部分已訂";
    if (status === "available") return "仍有空場";
    return "該時段無場次";
  }

  function renderDatePills() {
    const dates = appState.payload?.availableDates || [];
    const todayHK = appState.payload?.todayHK || "";
    const selected = appState.payload?.selectedDate || "";

    el.datePills.innerHTML = dates
      .map(
        (d) => `
      <button class="date-pill ${d === selected ? "active" : ""}" data-date="${d}">
        ${formatDatePill(d, todayHK)}
      </button>
    `
      )
      .join("");

    el.datePills.querySelectorAll(".date-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const d = btn.getAttribute("data-date");
        if (d && d !== appState.selectedDate) {
          appState.selectedDate = d;
          loadData(d, false);
        }
      });
    });
  }

  function populateDistricts() {
    const venues = appState.payload?.venues || [];
    const prev = appState.district;
    const districts = Array.from(new Set(venues.map((v) => v.districtTC).filter(Boolean))).sort(
      (a, b) => a.localeCompare(b, "zh-HK")
    );
    el.districtSelect.innerHTML =
      `<option value="all">全港 18 區 (${districts.length})</option>` +
      districts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
    if (districts.includes(prev)) {
      el.districtSelect.value = prev;
    } else {
      appState.district = "all";
      el.districtSelect.value = "all";
    }
  }

  function updateStatusUI() {
    const p = appState.payload;
    if (!p) return;

    el.statusBadge.classList.remove("status-loading", "status-live", "status-cache", "status-error");
    const updatedClock = formatRelativeUpdate(p.lastUpdated);

    if (!p.ok) {
      el.statusBadge.classList.add("status-error");
      el.statusText.textContent = "無法連線 SmartPLAY";
      el.alertBanner.className = "alert-banner error";
      el.alertBanner.innerHTML = `
        <strong>暫時無法從康文署 SmartPLAY 讀取數據</strong><br/>
        上游伺服器回傳：${escapeHtml((p.errors || []).join("；") || "連線逾時或限流")}。<br/>
        請稍候 1–2 分鐘再按右上角「更新」重試。
      `;
      return;
    }

    if (p.source === "cache" || (p.errors && p.errors.length > 0)) {
      el.statusBadge.classList.add("status-cache");
      el.statusText.textContent = `快取 ${updatedClock} (HKT ${p.nowTimeHK})`;
      el.alertBanner.className = "alert-banner";
      el.alertBanner.innerHTML = `部分實時數據暫時未能更新（${escapeHtml(p.errors.join("；"))}），現正顯示最近一次成功緩存嘅資料。`;
    } else {
      el.statusBadge.classList.add("status-live");
      el.statusText.textContent = `實時 ${updatedClock}・現時 ${p.nowTimeHK}`;
      el.alertBanner.className = "alert-banner hidden";
      el.alertBanner.innerHTML = "";
    }
  }

  function getFilteredViews() {
    const venues = appState.payload?.venues || [];
    const q = appState.search.trim().toLowerCase();

    const views = venues
      .map(computeVenuePeriodView)
      .filter((item) => {
        const v = item.venue;
        if (appState.sport !== "all" && v.sport !== appState.sport) return false;
        if (appState.district !== "all" && v.districtTC !== appState.district) return false;
        if (q) {
          const hay = `${v.venueNameTC} ${v.venueNameEN} ${v.districtTC} ${v.addressTC} ${v.addressEN}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (appState.statusFilter === "hasBooked" && item.bookedSlots === 0) return false;
        if (appState.statusFilter === "full" && item.status !== "full") return false;
        if (appState.statusFilter === "available" && item.availableSlots === 0) return false;
        return true;
      });

    views.sort((a, b) => {
      if (appState.sortBy === "bookedRateDesc") {
        return b.bookedRate - a.bookedRate || b.bookedSlots - a.bookedSlots || a.venue.venueNameTC.localeCompare(b.venue.venueNameTC, "zh-HK");
      }
      if (appState.sortBy === "bookedDesc") {
        return b.bookedSlots - a.bookedSlots || a.venue.venueNameTC.localeCompare(b.venue.venueNameTC, "zh-HK");
      }
      if (appState.sortBy === "availDesc") {
        return b.availableSlots - a.availableSlots || a.venue.venueNameTC.localeCompare(b.venue.venueNameTC, "zh-HK");
      }
      return a.venue.venueNameTC.localeCompare(b.venue.venueNameTC, "zh-HK");
    });

    return views;
  }

  function createMarkerIcon(item, isSelected) {
    const emoji = item.venue.sport === "basketball" ? "🏀" : "⚽";
    const label =
      item.totalSlots === 0
        ? "休"
        : item.status === "full"
        ? "滿"
        : `${item.bookedSlots}/${item.totalSlots}`;

    return L.divIcon({
      className: "court-marker",
      html: `<div class="court-pin status-${item.status} ${isSelected ? "selected" : ""}">
        <span>${emoji}</span><span>${label}</span>
      </div>`,
      iconSize: [52, 26],
      iconAnchor: [26, 13]
    });
  }

  function renderMapAndList() {
    const views = getFilteredViews();

    // Update KPIs
    let totalBooked = 0;
    let totalAvail = 0;
    for (const item of views) {
      totalBooked += item.bookedSlots;
      totalAvail += item.availableSlots;
    }
    el.kpiVenues.textContent = views.length.toLocaleString();
    el.kpiBooked.textContent = totalBooked.toLocaleString();
    el.kpiAvail.textContent = totalAvail.toLocaleString();
    el.listCountText.textContent = `搵到 ${views.length} 個場地`;

    // Render Map Markers
    markerLayer.clearLayers();
    markersById.clear();

    for (const item of views) {
      const v = item.venue;
      const isSelected = v.id === appState.selectedVenueId;
      const marker = L.marker([v.lat, v.lng], {
        icon: createMarkerIcon(item, isSelected),
        zIndexOffset: isSelected ? 1000 : item.status === "full" ? 300 : 100
      });

      const bookedSummary =
        item.totalSlots === 0
          ? "該時段無開放場次"
          : `已 Book ${item.bookedSlots}/${item.totalSlots} 節・剩 ${item.availableSlots} 節有位`;

      marker.bindTooltip(
        `<strong>${escapeHtml(v.venueNameTC)}</strong><br/>${v.sportLabelTC}・${escapeHtml(v.districtTC)}<br/>${bookedSummary}`,
        { direction: "top", offset: [0, -14], className: "court-tooltip" }
      );

      marker.on("click", () => selectVenue(v.id, false));
      marker.addTo(markerLayer);
      markersById.set(v.id, { marker, item });
    }

    // Render Sidebar List
    if (!appState.payload?.ok) {
      el.venueList.innerHTML = `
        <div class="empty-state">
          <p>暫時未能載入場地資料，請稍候按右上角「更新」重試。</p>
        </div>
      `;
      return;
    }

    if (views.length === 0) {
      const extraHint =
        appState.period === "now"
          ? "<br/><small>（如現時為深夜非開放時間，請切換「全日」或選取其他日期查看）</small>"
          : "";
      el.venueList.innerHTML = `
        <div class="empty-state">
          <p>冇符合條件嘅場地${extraHint}</p>
        </div>
      `;
      return;
    }

    el.venueList.innerHTML = views
      .map((item) => {
        const v = item.venue;
        const isSelected = v.id === appState.selectedVenueId;
        const icon = v.sport === "basketball" ? "🏀" : "⚽";

        let chipsHtml = "";
        if (item.totalSlots === 0) {
          chipsHtml = `<span class="mini-chip more">該時段無開放場次</span>`;
        } else if (item.bookedTimes.length === 0) {
          chipsHtml = `<span class="mini-chip all-free">所有時段暫時有空位</span>`;
        } else {
          const shown = item.bookedTimes.slice(0, 4);
          chipsHtml = shown.map((t) => `<span class="mini-chip">${t}</span>`).join("");
          if (item.bookedTimes.length > 4) {
            chipsHtml += `<span class="mini-chip more">+${item.bookedTimes.length - 4} 節已滿</span>`;
          }
        }

        const nowBadge =
          appState.payload.isToday && v.nowSlot
            ? `<span class="mini-chip now-tag">而家 ${v.nowSlot.start}: ${v.nowSlot.fullyBooked ? "已Book" : `剩${v.nowSlot.availableCourts}場`}</span>`
            : "";

        return `
          <article class="venue-card ${isSelected ? "selected" : ""}" data-id="${escapeHtml(v.id)}">
            <div class="vc-top">
              <div class="vc-name-wrap">
                <span class="vc-sport-icon">${icon}</span>
                <h3 class="vc-name">${escapeHtml(v.venueNameTC)}</h3>
              </div>
              <span class="vc-district">${escapeHtml(v.districtTC)}</span>
            </div>
            <div class="vc-progress-row">
              <div class="vc-bar">
                <div class="vc-bar-fill ${item.status}" style="width:${item.bookedRate}%"></div>
              </div>
              <span class="vc-stat-text ${item.status}">
                已Book ${item.bookedSlots}/${item.totalSlots} (${item.bookedRate}%)
              </span>
            </div>
            <div class="vc-booked-preview">
              ${nowBadge}${chipsHtml}
            </div>
          </article>
        `;
      })
      .join("");

    el.venueList.querySelectorAll(".venue-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-id");
        selectVenue(id, true);
        if (window.innerWidth <= 900) {
          el.sidebar.classList.remove("open");
        }
      });
    });

    // If a venue is currently open in detail panel, refresh its contents too
    if (appState.selectedVenueId) {
      const stillExists = (appState.payload?.venues || []).find((v) => v.id === appState.selectedVenueId);
      if (stillExists) {
        renderDetailPanel(stillExists);
      } else {
        closeDetailPanel();
      }
    }
  }

  function selectVenue(venueId, flyTo) {
    appState.selectedVenueId = venueId;
    const venue = (appState.payload?.venues || []).find((v) => v.id === venueId);
    if (!venue) return;

    // Update marker highlight without full re-render flicker
    for (const [id, entry] of markersById.entries()) {
      const selected = id === venueId;
      entry.marker.setIcon(createMarkerIcon(entry.item, selected));
      entry.marker.setZIndexOffset(selected ? 1000 : entry.item.status === "full" ? 300 : 100);
    }

    // Highlight sidebar card
    el.venueList.querySelectorAll(".venue-card").forEach((card) => {
      const match = card.getAttribute("data-id") === venueId;
      card.classList.toggle("selected", match);
      if (match && !flyTo) {
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });

    if (flyTo) {
      map.flyTo([venue.lat, venue.lng], Math.max(map.getZoom(), 15), {
        duration: 0.55
      });
    }

    renderDetailPanel(venue);
  }

  function closeDetailPanel() {
    appState.selectedVenueId = null;
    el.detailPanel.classList.add("hidden");
    for (const [, entry] of markersById.entries()) {
      entry.marker.setIcon(createMarkerIcon(entry.item, false));
      entry.marker.setZIndexOffset(entry.item.status === "full" ? 300 : 100);
    }
    el.venueList.querySelectorAll(".venue-card.selected").forEach((c) => c.classList.remove("selected"));
  }

  function renderDetailPanel(venue) {
    const isToday = Boolean(appState.payload?.isToday);
    const nowTimeHK = appState.payload?.nowTimeHK || "00:00";
    const selectedDate = appState.payload?.selectedDate || "";

    el.detailSportBadge.className = `badge ${venue.sport === "basketball" ? "badge-basketball" : "badge-soccer"}`;
    el.detailSportBadge.textContent = venue.sport === "basketball" ? "🏀 籃球場" : "⚽ 草地足球場";
    el.detailDistrictBadge.textContent = venue.districtTC;
    el.detailStatusBadge.className = `badge badge-${venue.status}`;
    el.detailStatusBadge.textContent = statusLabel(venue.status);

    el.detailTitle.textContent = venue.venueNameTC;
    el.detailSubTitle.textContent = venue.venueNameEN;
    el.detailAddress.textContent = `📍 ${venue.addressTC || venue.addressEN || "—"}${venue.coordsApprox ? "（地圖位置為該區大約座標）" : ""}`;
    el.detailPhone.textContent = venue.phone ? `📞 ${venue.phone}` : "";

    const mapsQuery = encodeURIComponent(`${venue.venueNameTC} ${venue.addressTC || "Hong Kong"}`);
    el.detailGoogleMaps.href = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;

    // Booked Highlight Chips
    const bookedTimelineSlots = venue.timeline.filter((t) => t.fullyBooked);
    el.bookedSectionTitle.textContent = `🔴 ${isToday ? "即日" : selectedDate} 已被 Book 滿時段`;
    el.bookedRatioChip.textContent = `已Book ${venue.bookedSlots} / ${venue.totalSlots} 節 (${venue.bookedRate}%)`;

    if (bookedTimelineSlots.length === 0) {
      el.bookedChipsContainer.innerHTML = `<span class="booked-none">✅ 全日各時段暫時都有空場！</span>`;
    } else {
      el.bookedChipsContainer.innerHTML = bookedTimelineSlots
        .map(
          (t) => `
          <span class="booked-chip ${t.isNow ? "is-now" : ""}">
            ${t.start}-${t.end}${t.isNow ? " (而家)" : ""}
          </span>
        `
        )
        .join("");
    }

    // Full Per-Facility Timeline
    el.facilitiesTimeline.innerHTML = venue.facilities
      .map((fac) => {
        const visibleSlots = fac.slots.filter((s) => {
          if (appState.hidePast && isToday && s.end <= nowTimeHK) return false;
          return true;
        });

        const facBooked = fac.slots.filter((s) => s.booked).length;
        const slotsHtml =
          visibleSlots.length === 0
            ? `<div style="font-size:12px;color:#64748b;padding:4px 0;">今日所有時段已過</div>`
            : `<div class="slots-grid">${visibleSlots
                .map((s) => {
                  const isNow = isToday && s.start <= nowTimeHK && nowTimeHK < s.end;
                  const isPast = isToday && s.end <= nowTimeHK;
                  const stateText = s.booked ? "已 Book" : `剩 ${s.available} 場`;
                  return `
                    <div class="slot-cell ${s.booked ? "booked" : "available"} ${isPast ? "is-past" : ""} ${isNow ? "is-now" : ""}">
                      <span class="slot-time">${s.start}-${s.end}</span>
                      <span class="slot-state">${isNow ? "⚡" : ""}${stateText}</span>
                    </div>
                  `;
                })
                .join("")}</div>`;

        return `
          <div class="facility-block">
            <div class="facility-title">
              <span>${escapeHtml(fac.locationTC || fac.facilityTypeTC)}</span>
              <span class="facility-sub">${escapeHtml(fac.facilityTypeTC)}・已Book ${facBooked}/${fac.slots.length}</span>
            </div>
            ${slotsHtml}
          </div>
        `;
      })
      .join("");

    el.detailPanel.classList.remove("hidden");
  }

  function getLiveHKClock() {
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

  function hydrateLiveClock(payload) {
    if (!payload || !Array.isArray(payload.venues)) return payload;
    const { todayHK, nowTimeHK } = getLiveHKClock();
    const isToday = payload.selectedDate === todayHK;
    payload.todayHK = todayHK;
    payload.nowTimeHK = nowTimeHK;
    payload.isToday = isToday;
    for (const v of payload.venues) {
      if (Array.isArray(v.timeline)) {
        for (const t of v.timeline) {
          t.isNow = isToday && t.start <= nowTimeHK && nowTimeHK < t.end;
          t.isPast = isToday && t.end <= nowTimeHK;
        }
        v.nowSlot = v.timeline.find((t) => t.isNow) || null;
        v.nextSlot = !v.nowSlot && isToday ? v.timeline.find((t) => t.start > nowTimeHK) || null : null;
      }
    }
    return payload;
  }

  function isLocalServerMode() {
    return (
      (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
      window.location.protocol !== "file:"
    );
  }

  async function fetchStaticData(dateStr = "") {
    const bust = `t=${Date.now()}`;
    const idxRes = await fetch(`./data/index.json?${bust}`);
    if (!idxRes.ok) throw new Error(`無法讀取靜態索引 (HTTP ${idxRes.status})`);
    const manifest = await idxRes.json();
    const dates = manifest.availableDates || [];
    const { todayHK } = getLiveHKClock();
    const targetDate =
      dateStr && dates.includes(dateStr)
        ? dateStr
        : dates.includes(todayHK)
        ? todayHK
        : dates[0];
    if (!targetDate) throw new Error("暫未有可用場地日期資料");

    const dayRes = await fetch(`./data/${targetDate}.json?${bust}`);
    if (!dayRes.ok) throw new Error(`無法讀取 ${targetDate} 場地資料 (HTTP ${dayRes.status})`);
    const payload = await dayRes.json();
    payload.availableDates = dates;
    payload.lastUpdated = manifest.lastUpdated || payload.lastUpdated;
    return hydrateLiveClock(payload);
  }

  async function loadData(dateStr = "", forceRefresh = false) {
    el.refreshBtn.classList.add("loading");
    el.refreshBtn.disabled = true;
    try {
      let data;
      if (isLocalServerMode()) {
        try {
          const qs = new URLSearchParams();
          if (dateStr) qs.set("date", dateStr);
          const endpoint = forceRefresh ? `/api/refresh?${qs.toString()}` : `/api/courts?${qs.toString()}`;
          const res = await fetch(endpoint, { method: forceRefresh ? "POST" : "GET" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          data = hydrateLiveClock(await res.json());
        } catch {
          data = await fetchStaticData(dateStr);
        }
      } else {
        data = await fetchStaticData(dateStr);
      }

      appState.payload = data;
      appState.selectedDate = data.selectedDate;

      updateStatusUI();
      renderDatePills();
      populateDistricts();
      renderMapAndList();
    } catch (err) {
      el.statusBadge.className = "status-badge status-error";
      el.statusText.textContent = "載入失敗";
      el.alertBanner.className = "alert-banner error";
      el.alertBanner.textContent = `載入數據失敗：${err.message}`;
    } finally {
      el.refreshBtn.classList.remove("loading");
      el.refreshBtn.disabled = false;
    }
  }

  // Event Listeners
  el.basemapSelect.addEventListener("change", (e) => setBasemap(e.target.value));
  el.refreshBtn.addEventListener("click", () => loadData(appState.selectedDate, true));

  el.searchInput.addEventListener("input", (e) => {
    appState.search = e.target.value;
    renderMapAndList();
  });

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      appState.sport = btn.getAttribute("data-sport");
      renderMapAndList();
    });
  });

  document.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".pill-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      appState.period = btn.getAttribute("data-period");
      renderMapAndList();
    });
  });

  el.districtSelect.addEventListener("change", (e) => {
    appState.district = e.target.value;
    renderMapAndList();
    // Auto fit map bounds to filtered district
    if (appState.district !== "all") {
      const views = getFilteredViews();
      if (views.length > 0) {
        const bounds = L.latLngBounds(views.map((v) => [v.venue.lat, v.venue.lng]));
        map.fitBounds(bounds.pad(0.25), { maxZoom: 15 });
      }
    }
  });

  el.statusFilterSelect.addEventListener("change", (e) => {
    appState.statusFilter = e.target.value;
    renderMapAndList();
  });

  el.sortSelect.addEventListener("change", (e) => {
    appState.sortBy = e.target.value;
    renderMapAndList();
  });

  el.closeDetailBtn.addEventListener("click", closeDetailPanel);

  el.hidePastCheckbox.addEventListener("change", (e) => {
    appState.hidePast = e.target.checked;
    if (appState.selectedVenueId) {
      const v = (appState.payload?.venues || []).find((x) => x.id === appState.selectedVenueId);
      if (v) renderDetailPanel(v);
    }
  });

  el.resetViewBtn.addEventListener("click", () => {
    map.flyTo(HK_CENTER, HK_DEFAULT_ZOOM, { duration: 0.5 });
  });

  el.locateBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
      alert("瀏覽器唔支援定位功能");
      return;
    }
    el.locateBtn.textContent = "📍 定位中...";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        el.locateBtn.textContent = "📍 附近球場";
        const { latitude, longitude } = pos.coords;
        if (appState.userLocationMarker) {
          map.removeLayer(appState.userLocationMarker);
        }
        appState.userLocationMarker = L.circleMarker([latitude, longitude], {
          radius: 8,
          fillColor: "#2563eb",
          color: "#ffffff",
          weight: 3,
          fillOpacity: 1
        })
          .bindTooltip("你嘅位置", { direction: "top" })
          .addTo(map);
        map.flyTo([latitude, longitude], 14, { duration: 0.6 });
      },
      () => {
        el.locateBtn.textContent = "📍 附近球場";
        alert("無法取得你嘅位置，請檢查瀏覽器定位權限。");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  el.mobileSidebarToggle.addEventListener("click", () => {
    el.sidebar.classList.toggle("open");
  });

  map.on("click", () => {
    if (window.innerWidth <= 900) {
      el.sidebar.classList.remove("open");
    }
  });

  // Initial load + gentle 5-min auto-refresh
  loadData("", false);
  setInterval(() => loadData(appState.selectedDate, false), 5 * 60 * 1000);
})();
