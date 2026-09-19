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

function weatherEmoji(code) {
  if (code === 0) return "☀️";
  if ([1, 2].includes(code)) return "🌤️";
  if (code === 3) return "☁️";
  if ([45, 48].includes(code)) return "🌫️";
  if ([51, 53, 55, 56, 57].includes(code)) return "🌦️";
  if ([61, 63, 65, 80, 81, 82].includes(code)) return "🌧️";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "🌨️";
  if ([95, 96, 99].includes(code)) return "⛈️";
  return "🌡️";
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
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
  const cloth = document.getElementById("flagCloth");
  cloth.classList.remove("flag-yellow", "flag-red");
  if (entry.flag.level === "yellow") cloth.classList.add("flag-yellow");
  if (entry.flag.level === "red") cloth.classList.add("flag-red");
  document.getElementById("flagLabel").textContent =
    entry.flag.level === "green" ? "Grön" : entry.flag.level === "yellow" ? "Gul" : "Röd";

  const windForWave = entry.wind_kmh ?? 10;
  const waveIntensity = Math.min(Math.max(windForWave / 20, 0.6), 2.8);
  const waveDuration = Math.min(Math.max(4.2 - windForWave / 15, 1.1), 4.2);
  cloth.style.setProperty("--wave-intensity", waveIntensity.toFixed(2));
  cloth.style.setProperty("--wave-duration", `${waveDuration.toFixed(2)}s`);

  const sourceBadge = document.getElementById("flagSourceBadge");
  sourceBadge.textContent = entry.flag.source === "lifeguard" ? "Rapporterad av livräddare" : "Uppskattad";

  document.getElementById("heroBeachName").textContent = beachTitle(entry);
  document.getElementById("heroSub").textContent = entry.flag.text;

  document.getElementById("flagDisclaimer").textContent =
    entry.flag.source === "lifeguard"
      ? "🧭 Rapporterad av livräddare på plats — mest tillförlitliga källan som finns."
      : "🧭 Ingen livräddarrapport just nu (utanför säsong eller inte inrapporterat) — uppskattad från våghöjd & vind istället. Se alltid flaggan på plats innan du badar.";

  const links = document.getElementById("flagLinks");
  links.innerHTML = entry.oceanaria_url
    ? `<a href="${entry.oceanaria_url}" target="_blank" rel="noopener">Se på oceanaria.es ↗</a>`
    : "";

  // --- Rapport-chips (manet/alger/skum, om livräddare rapporterat) ---
  const chipRow = document.getElementById("reportChips");
  chipRow.innerHTML = "";
  if (entry.lifeguard_notes) {
    const labels = { jellyfish: "🪼 Maneter", algae: "🌿 Alger", foam: "🫧 Skum" };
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
  if (entry.best_window_today) {
    bestWindowEl.textContent = `☀️ Bästa badtiden idag: runt ${entry.best_window_today.hour}`;
    bestWindowEl.style.display = "block";
  } else {
    bestWindowEl.style.display = "none";
  }

  // --- Regn-banner ---
  document.getElementById("rainBanner").hidden = !entry.rain_next_hour;

  // --- Värdekorten ---
  document.getElementById("statWave").textContent = entry.wave_height_m != null ? `${entry.wave_height_m.toFixed(1)} m` : "–";
  document.getElementById("statWaterTemp").textContent = entry.water_temp_c != null ? `${entry.water_temp_c.toFixed(1)}°` : "–";
  document.getElementById("statAirTemp").textContent = entry.air_temp_c != null ? `${Math.round(entry.air_temp_c)}°` : "–";
  document.getElementById("statAirFeels").textContent = entry.feels_like_c != null ? `Känns som ${Math.round(entry.feels_like_c)}°` : "";
  document.getElementById("statAirMax").textContent = entry.max_temp_today_c != null ? `Max idag ${Math.round(entry.max_temp_today_c)}°` : "";
  document.getElementById("statWind").textContent = entry.wind_kmh != null ? `${Math.round(entry.wind_kmh)} km/h` : "–";
  document.getElementById("statUv").textContent = entry.uv_index_today != null ? entry.uv_index_today.toFixed(0) : "–";
  document.getElementById("statSun").textContent =
    entry.sunrise && entry.sunset ? `${formatTime(entry.sunrise)}–${formatTime(entry.sunset)}` : "–";

  const swell = entry.swell || {};
  document.getElementById("statSwell").textContent =
    swell.swell_height_m != null ? `${swell.swell_height_m.toFixed(1)} m` : "–";
  const compass = document.getElementById("swellCompass");
  if (swell.swell_direction_deg != null) {
    compass.style.setProperty("--deg", `${swell.swell_direction_deg}deg`);
  }

  document.getElementById("statJellyfish").textContent =
    entry.jellyfish_probability_pct != null ? `${entry.jellyfish_probability_pct.toFixed(0)}%` : "–";

  // --- Hem-not ---
  const note = document.getElementById("hefnerNote");
  if (entry.is_home) {
    note.textContent = HOME_NOTES[id] ?? "";
    note.style.display = "block";
  } else {
    note.style.display = "none";
  }

  renderHourly(entry, "hourlyRow");
  renderForecast(entry, "forecastRow");

  document.getElementById("lastUpdated").textContent =
    `Uppdaterad ${new Date(latestData.generated_at).toLocaleString("sv-SE", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}`;

  animateAllStatValues();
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
      <div class="stat-icon">${weatherEmoji(code)}</div>
      <div class="day-temp">${tMax != null ? Math.round(tMax) : "–"}°/${tMin != null ? Math.round(tMin) : "–"}°</div>
      ${wave != null ? `<div class="day-wave">🌊 ${wave.toFixed(1)} m</div>` : ""}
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
    const hourLabel = idx === 0 ? "Nu" : t.slice(11, 13);

    const el = document.createElement("div");
    el.className = "hour-card";
    el.innerHTML = `
      <span class="hour-label">${hourLabel}</span>
      <span class="hour-icon">${weatherEmoji(code)}</span>
      <span class="hour-temp">${temp != null ? Math.round(temp) + "°" : "–"}</span>
    `;
    row.appendChild(el);
  });
}

// --- 3. Hemma i Västerås ---------------------------------------------------
function renderHome() {
  if (!latestData) return;
  const h = latestData.home_weather;
  document.getElementById("homeTemp").textContent = h.air_temp_c != null ? `${Math.round(h.air_temp_c)}°` : "–";
  document.getElementById("homeFeels").textContent = h.feels_like_c != null ? `Känns som ${Math.round(h.feels_like_c)}°` : "";
  document.getElementById("homeMax").textContent = h.max_temp_today_c != null ? `Max idag ${Math.round(h.max_temp_today_c)}°` : "";
  document.getElementById("homeWind").textContent = h.wind_kmh != null ? `${Math.round(h.wind_kmh)} km/h` : "–";
  document.getElementById("homeCond").textContent = weatherEmoji(h.weather_code);
  renderHourly({ hourly: h.hourly, current_time: h.current_time }, "homeHourlyRow");
  renderForecast({ daily: h.daily }, "homeForecastRow");
  animateAllStatValues();
}

// --- 4. Jämför-läge ---------------------------------------------------------
function renderCompareGrid() {
  const grid = document.getElementById("compareGrid");
  if (!grid || !latestData) return;
  grid.innerHTML = "";
  PICKER_ITEMS.forEach((item) => {
    const entry = latestData.beaches[item.id];
    if (!entry) return;
    const card = document.createElement("button");
    card.className = "compare-card glass";
    card.innerHTML = `
      <span class="compare-flag-dot ${entry.flag.level}"></span>
      <span>
        <span class="compare-card-name">${item.name}</span><br>
        <span class="compare-card-meta">${entry.flag.source === "lifeguard" ? "Livräddare" : "Uppskattat"}</span>
      </span>
      <span class="compare-card-stats">
        ${entry.wave_height_m != null ? entry.wave_height_m.toFixed(1) + " m" : "–"}<br>
        ${entry.water_temp_c != null ? entry.water_temp_c.toFixed(1) + "°" : "–"}
      </span>
    `;
    card.addEventListener("click", () => {
      selectBeach(item.id);
      hideCompareView();
    });
    grid.appendChild(card);
  });
}

function showCompareView() {
  renderCompareGrid();
  document.getElementById("compareView").hidden = false;
  document.body.classList.add("picking-location");
}
function hideCompareView() {
  document.getElementById("compareView").hidden = true;
  document.body.classList.remove("picking-location");
}

// --- 5. Animationer / interaktioner (oförändrat i grunden) -----------------
function initScrollReveal() {
  const targets = document.querySelectorAll(".stat-grid, .hourly, .forecast, .stores, .transport, .home-card, .push-card");
  targets.forEach((el) => el.classList.add("reveal"));
  if (!("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("in-view"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        observer.unobserve(entry.target);
      }
    }),
    { threshold: 0.15 }
  );
  targets.forEach((el) => observer.observe(el));
}

function initHeroParallax() {
  const bg = document.getElementById("heroPhotoBg");
  const hero = document.getElementById("flagHero");
  if (!bg || !hero) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const strength = window.matchMedia("(max-width: 560px)").matches ? 0.15 : 0.35;
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const rect = hero.getBoundingClientRect();
      bg.style.transform = `translateY(${(rect.top * strength).toFixed(1)}px)`;
      ticking = false;
    });
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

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

function initCardTilt() {
  if (window.matchMedia && window.matchMedia("(hover: none)").matches) return;
  document.querySelectorAll(".stat-card").forEach((card) => {
    card.addEventListener("mousemove", (e) => {
      const rect = card.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.transform = `perspective(500px) rotateX(${(-py * 8).toFixed(2)}deg) rotateY(${(px * 8).toFixed(2)}deg) translateY(-3px)`;
    });
    card.addEventListener("mouseleave", () => { card.style.transform = ""; });
  });
}

function animateCountUp(el) {
  if (!el || el.dataset.counting === "1") return;
  const text = el.textContent.trim();
  const match = text.match(/-?\d+(\.\d+)?/);
  if (!match) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const target = parseFloat(match[0]);
  const decimals = match[0].includes(".") ? match[0].split(".")[1].length : 0;
  const prefix = text.slice(0, match.index);
  const suffix = text.slice(match.index + match[0].length);

  el.dataset.counting = "1";
  const duration = 700;
  const start = performance.now();
  function frame(now) {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = `${prefix}${(target * eased).toFixed(decimals)}${suffix}`;
    if (t < 1) requestAnimationFrame(frame);
    else { el.textContent = text; el.dataset.counting = "0"; }
  }
  requestAnimationFrame(frame);
}
function animateAllStatValues() {
  document.querySelectorAll(".stat-value, .home-stat .stat-value").forEach(animateCountUp);
}

// --- 6. Tema (ljus/mörk/auto) -----------------------------------------------
function initTheme() {
  const saved = localStorage.getItem("badapp:theme");
  if (saved) document.documentElement.dataset.theme = saved;
  document.getElementById("themeBtn").addEventListener("click", () => {
    const current = document.documentElement.dataset.theme;
    const cycle = { undefined: "dark", dark: "light", light: null };
    const next = cycle[current];
    if (next) {
      document.documentElement.dataset.theme = next;
      localStorage.setItem("badapp:theme", next);
    } else {
      delete document.documentElement.dataset.theme;
      localStorage.removeItem("badapp:theme");
    }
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
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(`${shareData.text} — ${shareData.url}`);
      const btn = document.getElementById("shareBtn");
      const original = btn.textContent;
      btn.textContent = "Kopierat!";
      setTimeout(() => { btn.textContent = original; }, 1800);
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
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    btn.disabled = true;
    btn.textContent = "Notiser stöds inte i den här webbläsaren";
    return;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) btn.textContent = "Notiser aktiverade ✓";
  } catch { /* service worker inte redo än */ }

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

function renderStores(rowId, stores) {
  const row = document.getElementById(rowId);
  if (!row) return;
  row.innerHTML = "";
  const now = new Date();
  const dayKeys = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const todayKey = dayKeys[now.getDay()];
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
        hoursText = nowMin < openMin ? `öppnar ${todayHours.open}` : "öppnar imorgon";
      }
    }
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
    btn.innerHTML = `<span class="location-card-icon">${isHome ? "🏠" : "🏖️"}</span><span class="location-card-name">${item.name}</span>`;
    btn.addEventListener("click", () => onSelect(item.id));
    grid.appendChild(btn);
  });
}
function showLocationPicker() {
  document.getElementById("locationPicker").hidden = false;
  document.body.classList.add("picking-location");
}
function hideLocationPicker() {
  document.getElementById("locationPicker").hidden = true;
  document.body.classList.remove("picking-location");
}

// --- 11. Starta appen ---------------------------------------------------------
const HOME_SECTION_IDS = ["hefnerSection", "ehrborgSection"];

function selectBeach(beachId) {
  localStorage.setItem("badapp:lastBeach", beachId);
  buildLocationGrid(beachId, (id) => { selectBeach(id); hideLocationPicker(); });
  HOME_SECTION_IDS.forEach((sectionId) => {
    const section = document.getElementById(sectionId);
    if (section) section.style.display = sectionId === `${beachId}Section` ? "block" : "none";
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

  document.getElementById("changeLocationBtn").addEventListener("click", showLocationPicker);
  document.getElementById("compareBtn").addEventListener("click", showCompareView);
  document.getElementById("compareCloseBtn").addEventListener("click", hideCompareView);

  renderStores("storesRow", STORES_BY_HOME.hefner);
  renderStores("ehrborgStoresRow", STORES_BY_HOME.ehrborg);

  initTheme();
  initShare();
  initPush();
  initScrollReveal();
  initHeroParallax();
  initCardTilt();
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
