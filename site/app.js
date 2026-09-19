// ============================================================
// BADLÄGET — app.js
// Läser data.json (skrivet av backend-scrapern var ~10:e minut)
// och ritar upp sidan. Ingen direkt API-trafik härifrån längre.
// ============================================================

const BEACH_META = [
  { id: "saltillo",     name: "Playa del Saltillo",    town: "Torremolinos" },
  { id: "carihuela",    name: "La Carihuela",          town: "Torremolinos" },
  { id: "jose",         name: "Playa José",            town: "Torremolinos" },
  { id: "fuentesalud",  name: "Fuente de la Salud",    town: "Benalmádena" },
  { id: "santaana",     name: "Santa Ana",             town: "Benalmádena" },
  { id: "malapesquera", name: "Malapesquera",          town: "Benalmádena" },
  { id: "torreblanca",  name: "Playa de Torreblanca",  town: "Fuengirola" },
];
const PICKER_ITEMS = [
  { id: "hefner", name: "La casa del Hefner" },
  { id: "ehrborg", name: "La casa del Ehrborg" },
  ...BEACH_META.map((b) => ({ id: b.id, name: b.name })),
];
const HOME_NOTES = {
  hefner: "Medelvärde av Playa del Saltillo, La Carihuela, Playa José och Fuente de la Salud.",
  ehrborg: "Data för Playa de Torreblanca, närmaste strand från Calle las Tórtolas.",
};
const DEFAULT_BEACH_ID = "hefner";
const DATA_URL = "data.json";
const POLL_INTERVAL_MS = 3 * 60 * 1000;

let latestData = null;

// --- 1. Datahämtning -----------------------------------------------------
async function fetchData() {
  const res = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`data.json ${res.status}`);
  const data = await res.json();
  localStorage.setItem("badapp:data", JSON.stringify(data));
  return data;
}

async function loadData({ silent } = {}) {
  try {
    latestData = await fetchData();
    return latestData;
  } catch (err) {
    console.error(err);
    const cached = localStorage.getItem("badapp:data");
    if (cached) {
      latestData = JSON.parse(cached);
      return latestData;
    }
    if (!silent) {
      document.getElementById("heroSub").textContent = "Kunde inte hämta data just nu.";
    }
    return null;
  }
}

const ICON_ATTRS = 'viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const SUN = '<circle cx="12" cy="12" r="4"></circle><path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.5 1.5M18.3 18.3l1.5 1.5M2.5 12h2M19.5 12h2M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5"></path>';
const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.3 1.6A3.3 3.3 0 0 0 7 18z"></path>';
const CLOUD_HI = '<path d="M7 16h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.3 1.6A3.3 3.3 0 0 0 7 16z"></path>';
const WEATHER_PATHS = {
  sun: SUN,
  partly: '<path d="M8 2.5V4M2.5 8H4M4.1 4.1l1.1 1.1M12 4.1l-1.1 1.1"></path><path d="M5.5 11.5A3.5 3.5 0 0 1 11 8"></path><path d="M9 20h8.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.5 1.5A2.8 2.8 0 0 0 9 20z"></path>',
  cloud: CLOUD,
  fog: CLOUD_HI + '<path d="M5 20h14M7 23h10"></path>',
  drizzle: CLOUD_HI + '<path d="M9 20v1M13 20v1M17 20v1"></path>',
  rain: CLOUD_HI + '<path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"></path>',
  snow: CLOUD_HI + '<path d="M8 20h.01M12 20h.01M16 20h.01M10 22h.01M14 22h.01"></path>',
  storm: CLOUD_HI + '<path d="M13 15l-2 4h3l-2 4"></path>',
};
function weatherKind(code) {
  if (code === 0) return "sun";
  if ([1, 2].includes(code)) return "partly";
  if (code === 3) return "cloud";
  if ([45, 48].includes(code)) return "fog";
  if ([51, 53, 55, 56, 57].includes(code)) return "drizzle";
  if ([61, 63, 65, 80, 81, 82].includes(code)) return "rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "storm";
  return "cloud";
}
function weatherIcon(code) {
  return `<svg ${ICON_ATTRS} class="weather-icon">${WEATHER_PATHS[weatherKind(code)]}</svg>`;
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
}

function joinParts(...parts) { return parts.filter(Boolean).join(" · "); }

// Vart är vågorna på väg de närmaste ~8 timmarna?
function waveTrend(entry) {
  const now = entry.wave_height_m;
  const times = entry.hourly?.time ?? [];
  const waves = entry.hourly?.wave_height ?? [];
  if (now == null || !entry.current_time || waves.length === 0) return "";
  let i = times.findIndex((t) => t >= entry.current_time.slice(0, 13));
  if (i === -1) return "";
  const later = waves.slice(i + 1, i + 9).filter((w) => w != null);
  if (later.length === 0) return "";
  const end = later[later.length - 1];
  if (Math.abs(end - now) < 0.15) return "stabilt de närmaste timmarna";
  return `${end < now ? "sjunker" : "ökar"} till ${end.toFixed(1)} m de närmaste timmarna`;
}

function beachTitle(entry) {
  return entry.town ? `${entry.name}, ${entry.town}` : entry.name;
}

// --- 2. Rendera vald strand -----------------------------------------------
function renderBeach(id) {
  if (!latestData) return;
  const entry = latestData.beaches[id];
  if (!entry) return;

  // --- Flaggan ---
  document.getElementById("flagCard").dataset.level = entry.flag.level;
  document.getElementById("flagLabel").textContent =
    { green: "Grön flagg", yellow: "Gul flagg", red: "Röd flagg" }[entry.flag.level] ?? "Okänt";

  const sourceBadge = document.getElementById("flagSourceBadge");
  sourceBadge.textContent = entry.flag.source === "lifeguard" ? "Livräddare" : "Uppskattad";

  document.getElementById("heroBeachName").textContent = beachTitle(entry);
  document.getElementById("heroSub").textContent = entry.flag.text;

  document.getElementById("flagDisclaimer").textContent =
    entry.flag.source === "lifeguard"
      ? "Rapporterad av livräddare på plats — mest tillförlitliga källan som finns."
      : "Ingen livräddarrapport just nu (utanför säsong eller inte inrapporterat) — uppskattad från våghöjd & vind istället. Se alltid flaggan på plats innan du badar.";

  const links = document.getElementById("flagLinks");
  links.innerHTML = entry.oceanaria_url
    ? `<a href="${entry.oceanaria_url}" target="_blank" rel="noopener">Se på oceanaria.es ↗</a>`
    : "";

  // --- Rapport-chips (manet/alger/skum, om livräddare rapporterat) ---
  const chipRow = document.getElementById("reportChips");
  chipRow.innerHTML = "";
  if (entry.lifeguard_notes) {
    const labels = { jellyfish: "Maneter", algae: "Alger", foam: "Skum" };
    Object.entries(entry.lifeguard_notes).forEach(([key, val]) => {
      if (val) {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = `${labels[key]}: ${val}`;
        chipRow.appendChild(chip);
      }
    });
  }

  // --- Bästa badtiden idag ---
  const bestWindowEl = document.getElementById("bestWindow");
  bestWindowEl.hidden = !entry.best_window_today;
  if (entry.best_window_today) {
    bestWindowEl.innerHTML = `Bästa badtiden idag: <b>${entry.best_window_today.hour}</b>`;
  }

  // --- Regn-banner ---
  document.getElementById("rainBanner").hidden = !entry.rain_next_hour;

  // --- Värdekorten ---
  document.getElementById("statWave").innerHTML = entry.wave_height_m != null ? `${entry.wave_height_m.toFixed(1)}<small>m</small>` : "–";
  document.getElementById("statWaveSub").textContent = waveTrend(entry);
  document.getElementById("statWaterTemp").innerHTML = entry.water_temp_c != null ? `${entry.water_temp_c.toFixed(1)}<small>°</small>` : "–";
  document.getElementById("statAirFeels").textContent = joinParts(
    entry.air_temp_c != null && `Luft ${Math.round(entry.air_temp_c)}°`,
    entry.feels_like_c != null && `känns ${Math.round(entry.feels_like_c)}°`,
  );
  document.getElementById("statWind").innerHTML = entry.wind_kmh != null ? `${Math.round(entry.wind_kmh)} <small>km/h</small>` : "–";
  const uv = entry.uv_index_today;
  const uvEl = document.getElementById("statUv");
  uvEl.textContent = uv != null ? uv.toFixed(0) : "–";
  uvEl.className = "stat-small-value" + (uv >= 8 ? " uv-vhigh" : uv >= 6 ? " uv-high" : "");
  document.getElementById("statSunrise").textContent = entry.sunrise ? formatTime(entry.sunrise) : "–";
  document.getElementById("statSunset").textContent = entry.sunset ? formatTime(entry.sunset) : "–";

  const swell = entry.swell || {};
  document.getElementById("statSwell").innerHTML =
    swell.swell_height_m != null ? `${swell.swell_height_m.toFixed(1)} <small>m</small>` : "–";
  const compass = document.getElementById("swellCompass");
  if (swell.swell_direction_deg != null) {
    compass.style.setProperty("--deg", `${swell.swell_direction_deg}deg`);
  }

  document.getElementById("statJellyfish").innerHTML =
    entry.jellyfish_probability_pct != null ? `${entry.jellyfish_probability_pct.toFixed(0)} <small>%</small>` : "–";

  // --- Hem-not ---
  const note = document.getElementById("hefnerNote");
  note.hidden = !entry.is_home;
  note.textContent = entry.is_home ? HOME_NOTES[id] ?? "" : "";

  renderHourly(entry, "hourlyRow");
  renderForecast(entry, "forecastRow");

  document.getElementById("lastUpdated").textContent =
    `Uppdaterad ${new Date(latestData.generated_at).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`;
}

function renderForecast(entry, rowId) {
  const row = document.getElementById(rowId);
  if (!row) return;
  row.innerHTML = "";
  const daily = entry.daily || {};
  const days = daily.time ?? [];
  for (let i = 1; i < Math.min(6, days.length); i++) {
    const date = new Date(days[i]);
    const dayName = date.toLocaleDateString("sv-SE", { weekday: "short" });
    const tMax = daily.temperature_2m_max?.[i];
    const tMin = daily.temperature_2m_min?.[i];
    const code = daily.weather_code?.[i];
    const wave = daily.wave_height_max?.[i];

    const el = document.createElement("div");
    el.className = "forecast-day";
    el.innerHTML = `
      <div class="day-name">${dayName}</div>
      ${weatherIcon(code)}
      <div class="day-temp">${tMax != null ? Math.round(tMax) : "–"}°/${tMin != null ? Math.round(tMin) : "–"}°</div>
      ${wave != null ? `<div class="day-wave">${wave.toFixed(1)} m</div>` : ""}
    `;
    row.appendChild(el);
  }
}

function renderHourly(entry, rowId) {
  const row = document.getElementById(rowId);
  if (!row) return;
  row.innerHTML = "";

  const hourly = entry.hourly || {};
  const times = hourly.time ?? [];
  const temps = hourly.temperature_2m ?? [];
  const codes = hourly.weather_code ?? [];
  const waves = hourly.wave_height ?? [];
  const nowIso = entry.current_time;

  if (!nowIso || times.length === 0) {
    row.innerHTML = '<p class="hourly-empty">Ingen timprognos tillgänglig just nu.</p>';
    return;
  }

  const nowPrefix = nowIso.slice(0, 13);
  let startIdx = times.findIndex((t) => t >= nowPrefix);
  if (startIdx === -1) startIdx = 0;

  const hoursToShow = times.slice(startIdx, startIdx + 24);
  if (hoursToShow.length === 0) {
    row.innerHTML = '<p class="hourly-empty">Ingen timprognos tillgänglig just nu.</p>';
    return;
  }

  hoursToShow.forEach((t, idx) => {
    const i = startIdx + idx;
    const temp = temps[i];
    const code = codes[i];
    const wave = waves[i];
    const hourLabel = idx === 0 ? "Nu" : t.slice(11, 13);

    const el = document.createElement("div");
    el.className = "hour-card" + (idx === 0 ? " now" : "");
    el.innerHTML = `
      <span class="hour-label">${hourLabel}</span>
      ${weatherIcon(code)}
      <span class="hour-temp">${temp != null ? Math.round(temp) + "°" : "–"}</span>
      ${wave != null ? `<span class="hour-wave">${wave.toFixed(1)} m</span>` : ""}
    `;
    row.appendChild(el);
  });
}

// --- 3. Hemma i Västerås ---------------------------------------------------
function renderHome() {
  if (!latestData) return;
  const h = latestData.home_weather;
  document.getElementById("homeTemp").textContent = h.air_temp_c != null ? `${Math.round(h.air_temp_c)}°` : "–";
  document.getElementById("homeFeels").textContent = joinParts(
    h.feels_like_c != null && `Känns ${Math.round(h.feels_like_c)}°`,
    h.max_temp_today_c != null && `max ${Math.round(h.max_temp_today_c)}°`,
  );
  document.getElementById("homeWind").innerHTML = h.wind_kmh != null ? `${Math.round(h.wind_kmh)} <small>km/h</small>` : "–";
  document.getElementById("homeCond").innerHTML = weatherIcon(h.weather_code);
  renderHourly({ hourly: h.hourly, current_time: h.current_time }, "homeHourlyRow");
  renderForecast({ daily: h.daily }, "homeForecastRow");
}

// --- 4. Jämför-läge ---------------------------------------------------------
function renderCompareGrid() {
  const grid = document.getElementById("compareGrid");
  if (!grid || !latestData) return;
  grid.innerHTML = "";
  const rank = { green: 0, yellow: 1, red: 2 };
  const rows = PICKER_ITEMS
    .map((item) => ({ item, entry: latestData.beaches[item.id] }))
    .filter((r) => r.entry)
    .sort((a, b) => (rank[a.entry.flag.level] - rank[b.entry.flag.level]) || ((a.entry.wave_height_m ?? 9) - (b.entry.wave_height_m ?? 9)));
  rows.forEach(({ item, entry }) => {
    const place = entry.town || (entry.member_names?.length > 1 ? `medel av ${entry.member_names.length} stränder` : entry.member_names?.[0]);
    const meta = joinParts(place, entry.flag.source === "lifeguard" && "livräddare");
    const jelly = entry.jellyfish_probability_pct;
    const card = document.createElement("button");
    card.className = "compare-card";
    card.innerHTML = `
      <span class="who">
        <span class="compare-band ${entry.flag.level}"></span>
        <span style="min-width:0">
          <span class="compare-card-name">${item.name}</span><br>
          <span class="compare-card-meta">${meta}</span>
        </span>
      </span>
      <span class="num">${entry.wave_height_m != null ? entry.wave_height_m.toFixed(1) : "–"}</span>
      <span class="num">${entry.water_temp_c != null ? entry.water_temp_c.toFixed(1) + "°" : "–"}</span>
      <span class="num${jelly >= 15 ? " warn" : ""}">${jelly != null ? jelly.toFixed(0) + "%" : "–"}</span>
    `;
    card.addEventListener("click", () => {
      selectBeach(item.id);
      hideCompareView();
    });
    grid.appendChild(card);
  });
}

const OVERLAYS = { locationPicker: "changeLocationBtn", compareView: "compareBtn" };
function showOverlay(id) {
  Object.entries(OVERLAYS).forEach(([overlayId, btnId]) => {
    const on = overlayId === id;
    document.getElementById(overlayId).hidden = !on;
    document.getElementById(btnId).setAttribute("aria-pressed", String(on));
  });
  document.body.classList.toggle("picking-location", Boolean(id));
}
function toggleOverlay(id) {
  showOverlay(document.getElementById(id).hidden ? id : null);
}
function showCompareView() { renderCompareGrid(); showOverlay("compareView"); }
function hideCompareView() { showOverlay(null); }

function initHeroTextToggle() {
  const toggle = document.getElementById("heroTextToggle");
  const details = document.getElementById("heroTextDetails");
  if (!toggle || !details) return;
  toggle.addEventListener("click", () => {
    const expanded = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!expanded));
    details.classList.toggle("expanded", !expanded);
  });
}

// --- 6. Tema (ljus/mörk/auto) -----------------------------------------------
function initTheme() {
  const btn = document.getElementById("themeBtn");
  const labels = { undefined: "Tema: automatiskt", dark: "Tema: mörkt", light: "Tema: ljust" };
  const apply = (theme) => {
    if (theme) {
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("badapp:theme", theme);
    } else {
      delete document.documentElement.dataset.theme;
      localStorage.removeItem("badapp:theme");
    }
    btn.title = labels[theme]; btn.setAttribute("aria-label", labels[theme]);
  };
  apply(localStorage.getItem("badapp:theme") || undefined);
  btn.addEventListener("click", () => {
    const cycle = { undefined: "dark", dark: "light", light: undefined };
    apply(cycle[document.documentElement.dataset.theme]);
  });
}

// --- 7. Dela-knapp -----------------------------------------------------------
function initShare() {
  document.getElementById("shareBtn").addEventListener("click", async () => {
    const beachName = document.getElementById("heroBeachName").textContent;
    const status = document.getElementById("heroSub").textContent;
    const shareData = { title: "Badläget", text: `${beachName}: ${status}`, url: location.href };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch { /* avbrutet av användaren */ }
    } else {
      const label = document.getElementById("shareLabel");
      try {
        await navigator.clipboard.writeText(`${shareData.text} — ${shareData.url}`);
        label.textContent = "Kopierat!";
      } catch {
        label.textContent = "Kunde inte dela";
      }
      setTimeout(() => { label.textContent = "Dela"; }, 1800);
    }
  });
}

// --- 8. Pushnotiser ------------------------------------------------------------
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function initPush() {
  const btn = document.getElementById("pushBtn");
  if (!window.isSecureContext) {
    btn.disabled = true;
    btn.textContent = "Notiser kräver HTTPS";
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    btn.disabled = true;
    btn.textContent = "Notiser stöds inte i den här webbläsaren";
    return;
  }

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      const keyRes = await fetch("/api/push/vapid-public-key");
      if (!keyRes.ok) throw new Error("no push server");
      const { publicKey } = await keyRes.json();

      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("permission denied");

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub),
      });

      btn.textContent = "Notiser aktiverade ✓";
    } catch (err) {
      console.warn("Push-aktivering misslyckades", err);
      btn.textContent = "Kunde inte aktivera notiser just nu";
      btn.disabled = false;
    }
  });

  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) btn.textContent = "Notiser aktiverade ✓";
  } catch { /* service worker inte redo än */ }
}

// --- 9. Mataffärer (oförändrat: manuellt inlagda öppettider) ----------------
const STORES_BY_HOME = {
  hefner: [
    { name: "Dia (DIA Maxi)", short: "DIA", brandBg: "#EE1C25", brandFg: "#ffffff", distance: "~160 m",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Dia+Maxi+Torremolinos&query_place_id=ChIJQ3_Ol378cg0Rh5LY9ZUaSMc",
      hours: { mon: { open: "09:00", close: "21:30" }, tue: { open: "09:00", close: "21:30" }, wed: { open: "09:00", close: "21:30" }, thu: { open: "09:00", close: "21:30" }, fri: { open: "09:00", close: "21:30" }, sat: { open: "09:00", close: "21:30" }, sun: { open: "09:00", close: "15:00" } } },
    { name: "Lidl", short: "LIDL", brandBg: "#0050AA", brandFg: "#FFD100", distance: "~400 m",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Lidl+Torremolinos&query_place_id=ChIJF6BlGHr8cg0RCrq8w6A52K8",
      hours: { mon: { open: "09:00", close: "21:30" }, tue: { open: "09:00", close: "21:30" }, wed: { open: "09:00", close: "21:30" }, thu: { open: "09:00", close: "21:30" }, fri: { open: "09:00", close: "21:30" }, sat: { open: "09:00", close: "21:30" }, sun: { open: "09:00", close: "21:30" } } },
    { name: "Mercadona", short: "Mercadona", brandBg: "#00A65E", brandFg: "#ffffff", distance: "~500 m",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Mercadona+Torremolinos&query_place_id=ChIJXRr-ufD9cg0RRHg-ptLm7Po",
      hours: { mon: { open: "09:00", close: "22:00" }, tue: { open: "09:00", close: "22:00" }, wed: { open: "09:00", close: "22:00" }, thu: { open: "09:00", close: "22:00" }, fri: { open: "09:00", close: "22:00" }, sat: { open: "09:00", close: "22:00" }, sun: { open: "09:00", close: "15:00" } } },
    { name: "Carrefour", short: "Carrefour", brandBg: "#004E9E", brandFg: "#F36F21", distance: "~750 m",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Carrefour+Costasol+Torremolinos&query_place_id=ChIJ_____5v7cg0RMVT4JM99Hnk",
      hours: { mon: { open: "09:00", close: "22:00" }, tue: { open: "09:00", close: "22:00" }, wed: { open: "09:00", close: "22:00" }, thu: { open: "09:00", close: "22:00" }, fri: { open: "09:00", close: "22:00" }, sat: { open: "09:00", close: "22:00" }, sun: { open: "10:00", close: "22:00" } } },
  ],
  ehrborg: [
    { name: "Alsara Express", short: "Alsara", brandBg: "#2E7D32", brandFg: "#ffffff", distance: "~930 m",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Alsara+Express+Fuengirola",
      hours: { mon: { open: "09:30", close: "21:00" }, tue: { open: "09:30", close: "21:00" }, wed: { open: "09:30", close: "21:00" }, thu: { open: "09:30", close: "21:00" }, fri: { open: "09:30", close: "21:00" }, sat: { open: "09:30", close: "21:00" } } },
    { name: "Maxi Market", short: "Maxi Market", brandBg: "#C62828", brandFg: "#ffffff", distance: "~1,1 km",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Maxi+Market+Calle+del+Ficus+Fuengirola",
      hours: { mon: { open: "09:00", close: "20:30" }, tue: { open: "09:00", close: "20:30" }, wed: { open: "09:00", close: "20:30" }, thu: { open: "09:00", close: "20:30" }, fri: { open: "09:00", close: "20:30" }, sat: { open: "09:00", close: "20:30" } } },
    { name: "Covirán", short: "Covirán", brandBg: "#EF6C00", brandFg: "#ffffff", distance: "~1,1 km",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Coviran+Paseo+Maritimo+Rey+de+Espana+Fuengirola",
      hours: { mon: { open: "08:30", close: "22:00" }, tue: { open: "08:30", close: "22:00" }, wed: { open: "08:30", close: "22:00" }, thu: { open: "08:30", close: "22:00" }, fri: { open: "08:30", close: "22:00" }, sat: { open: "08:30", close: "22:00" }, sun: { open: "08:30", close: "22:00" } } },
    { name: "Mercado Virgen del Carmen (Los Boliches)", short: "Mercado Boliches", brandBg: "#00695C", brandFg: "#ffffff", distance: "~2,3 km · med L-5-bussen",
      mapsUrl: "https://www.google.com/maps/search/?api=1&query=Mercado+Virgen+del+Carmen+Los+Boliches+Fuengirola",
      hours: { mon: { open: "08:30", close: "15:00" }, tue: { open: "08:30", close: "15:00" }, wed: { open: "08:30", close: "15:00" }, thu: { open: "08:30", close: "15:00" }, fri: { open: "08:30", close: "15:00" }, sat: { open: "09:00", close: "13:30" } } },
  ],
};

const MANDATORY_CLOSED_DATES = [[1, 1], [1, 6], [5, 1], [12, 25]];
function isMandatoryClosedToday(now) {
  const m = now.getMonth() + 1, d = now.getDate();
  return MANDATORY_CLOSED_DATES.some(([mm, dd]) => mm === m && dd === d);
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_NAMES = ["sön", "mån", "tis", "ons", "tor", "fre", "lör"];
function nextOpeningText(store, todayIdx) {
  for (let offset = 1; offset <= 7; offset++) {
    const idx = (todayIdx + offset) % 7;
    const h = store.hours[DAY_KEYS[idx]];
    if (h) return offset === 1 ? `öppnar imorgon ${h.open}` : `öppnar ${DAY_NAMES[idx]} ${h.open}`;
  }
  return "";
}

function renderStores(rowId, stores) {
  const row = document.getElementById(rowId);
  if (!row) return;
  row.innerHTML = "";
  // Butikerna ligger i Spanien: räkna öppettider i Madrid-tid, inte besökarens.
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
  const todayKey = DAY_KEYS[now.getDay()];
  const mandatoryClosed = isMandatoryClosedToday(now);

  stores.forEach((store) => {
    const todayHours = store.hours[todayKey];
    let statusClass = "closed", statusText = "Stängt idag", hoursText = "";
    if (mandatoryClosed) {
      statusText = "Stängt (helgdag)";
    } else if (!todayHours) {
      statusText = "Stängt idag";
    } else {
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const [oh, om] = todayHours.open.split(":").map(Number);
      const [ch, cm] = todayHours.close.split(":").map(Number);
      const openMin = oh * 60 + om, closeMin = ch * 60 + cm;
      if (nowMin >= openMin && nowMin < closeMin) {
        statusClass = "open"; statusText = "Öppet nu"; hoursText = `till ${todayHours.close}`;
      } else {
        statusClass = "closed"; statusText = "Stängt nu";
        hoursText = nowMin < openMin ? `öppnar ${todayHours.open}` : nextOpeningText(store, now.getDay());
      }
    }
    if (statusClass === "closed" && !hoursText) hoursText = nextOpeningText(store, now.getDay());
    const el = document.createElement("a");
    el.className = "store-card";
    el.href = store.mapsUrl; el.target = "_blank"; el.rel = "noopener";
    el.innerHTML = `
      <div class="store-badge" style="background:${store.brandBg};color:${store.brandFg}">${store.short}</div>
      <div class="store-dist">${store.distance}</div>
      <div class="store-status ${statusClass}">${statusText}</div>
      <div class="store-hours">${hoursText}</div>
      <div class="store-link-hint">Se på kartan ↗</div>
    `;
    row.appendChild(el);
  });
}

// --- 10. Platsväljaren -------------------------------------------------------
function buildLocationGrid(activeId, onSelect) {
  const grid = document.getElementById("locationGrid");
  if (!grid) return;
  grid.innerHTML = "";
  PICKER_ITEMS.forEach((item) => {
    const btn = document.createElement("button");
    btn.className = "location-card" + (item.id === activeId ? " active" : "");
    const isHome = item.id === "hefner" || item.id === "ehrborg";
    const icon = isHome
      ? '<path d="M3 11.5 12 4l9 7.5"></path><path d="M5.5 10v9a1 1 0 0 0 1 1H10v-5.5h4V20h3.5a1 1 0 0 0 1-1v-9"></path>'
      : '<path d="M2 17c2 0 2.5-2 4.5-2s2.5 2 4.5 2 2.5-2 4.5-2 2.5 2 4.5 2 2-2 2-2"></path><path d="M12 3a7 7 0 0 0-7 7h14a7 7 0 0 0-7-7z"></path><path d="M12 10v5"></path>';
    btn.innerHTML = `<span class="location-card-icon"><svg ${ICON_ATTRS} width="20" height="20">${icon}</svg></span><span class="location-card-name">${item.name}</span>`;
    btn.addEventListener("click", () => onSelect(item.id));
    grid.appendChild(btn);
  });
}
function showLocationPicker() { showOverlay("locationPicker"); }
function hideLocationPicker() { showOverlay(null); }

// --- 11. Starta appen ---------------------------------------------------------
const HOME_SECTION_IDS = ["hefnerSection", "ehrborgSection"];

function selectBeach(beachId) {
  localStorage.setItem("badapp:lastBeach", beachId);
  buildLocationGrid(beachId, (id) => { selectBeach(id); hideLocationPicker(); });
  HOME_SECTION_IDS.forEach((sectionId) => {
    const section = document.getElementById(sectionId);
    if (section) section.hidden = sectionId !== `${beachId}Section`;
  });
  renderBeach(beachId);
}

async function refreshAll({ silent } = {}) {
  await loadData({ silent });
  if (!latestData) return;
  const currentId = localStorage.getItem("badapp:lastBeach") || DEFAULT_BEACH_ID;
  renderBeach(currentId);
  renderHome();
}

async function init() {
  await loadData();
  const savedId = localStorage.getItem("badapp:lastBeach");
  selectBeach(savedId || DEFAULT_BEACH_ID);
  if (!savedId) showLocationPicker();
  renderHome();

  document.getElementById("changeLocationBtn").addEventListener("click", () => toggleOverlay("locationPicker"));
  document.getElementById("compareBtn").addEventListener("click", () => {
    if (document.getElementById("compareView").hidden) showCompareView(); else hideCompareView();
  });
  document.getElementById("compareCloseBtn").addEventListener("click", hideCompareView);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") showOverlay(null); });

  renderStores("storesRow", STORES_BY_HOME.hefner);
  renderStores("ehrborgStoresRow", STORES_BY_HOME.ehrborg);

  initTheme();
  initShare();
  initPush();
  initHeroTextToggle();

  document.getElementById("refreshBtn").addEventListener("click", async () => {
    const btn = document.getElementById("refreshBtn");
    btn.classList.add("spinning");
    btn.disabled = true;
    await refreshAll();
    btn.classList.remove("spinning");
    btn.disabled = false;
  });

  // Live auto-refresh: poll data.json, and re-check on tab refocus.
  setInterval(() => refreshAll({ silent: true }), POLL_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshAll({ silent: true });
  });
}

init();

// --- 12. PWA: registrera service worker --------------------------------------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((err) => console.warn("SW-registrering misslyckades", err));
  });
}
