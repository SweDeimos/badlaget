#!/usr/bin/env python3
"""
Badlaget scraper — polls Open-Meteo (weather + marine) and oceanaria.es
(real lifeguard-reported flag/jellyfish/algae/foam, where available) and
writes a single static data.json that the frontend polls.

Stdlib only — no pip installs, keeps the container tiny.
"""
import json
import os
import re
import sys
import time
import urllib.request
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

UA = "Mozilla/5.0 (compatible; BadlagetBot/1.0; +https://github.com/)"
INTERVAL_SECONDS = int(os.environ.get("SCRAPE_INTERVAL_SECONDS", "600"))
OUT_PATH = os.environ.get("DATA_OUT_PATH", "/data/data.json")
TIMEOUT = 20

# --- 1. Beaches -------------------------------------------------------
# oceanaria: nearest real oceanaria.es beach entry, picked by actual
# distance between marker coordinates and our lat/lon (see scrape notes
# below) — several of our beaches share the same nearest oceanaria entry
# since oceanaria only tracks a handful of named beaches per town.
BEACHES = [
    {"id": "saltillo",     "name": "Playa del Saltillo",   "town": "Torremolinos", "lat": 36.6025, "lon": -4.5135,
     "oceanaria": {"city": "benalmadena", "id": 235}},
    {"id": "carihuela",    "name": "La Carihuela",         "town": "Torremolinos", "lat": 36.6076, "lon": -4.5046,
     "oceanaria": {"city": "torremolinos", "id": 236}},
    {"id": "jose",         "name": "Playa José",           "town": "Torremolinos", "lat": 36.6018, "lon": -4.5084,
     "oceanaria": {"city": "benalmadena", "id": 235}},
    {"id": "fuentesalud",  "name": "Fuente de la Salud",   "town": "Benalmádena",  "lat": 36.5990, "lon": -4.5101,
     "oceanaria": {"city": "benalmadena", "id": 235}},
    {"id": "santaana",     "name": "Santa Ana",            "town": "Benalmádena",  "lat": 36.5921, "lon": -4.5230,
     "oceanaria": {"city": "benalmadena", "id": 231}},
    {"id": "malapesquera", "name": "Malapesquera",         "town": "Benalmádena",  "lat": 36.5965, "lon": -4.5171,
     "oceanaria": {"city": "benalmadena", "id": 233}},
    {"id": "torreblanca",  "name": "Playa de Torreblanca", "town": "Fuengirola",   "lat": 36.5688, "lon": -4.5936,
     "oceanaria": {"city": "fuengirola", "id": 213}},
]
HEFNER_MEMBER_IDS = ["saltillo", "carihuela", "jose", "fuentesalud"]
EHRBORG_MEMBER_IDS = ["torreblanca"]
HOME = {"name": "Västerås", "lat": 59.6099, "lon": 16.5448}


# --- 2. HTTP helpers ----------------------------------------------------
def http_get(url, timeout=TIMEOUT, retries=2):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "ignore")
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(2 * (attempt + 1))
                continue
            raise


def http_get_json(url, timeout=TIMEOUT):
    return json.loads(http_get(url, timeout))


def html_unescape(s):
    return (s.replace("&quot;", '"').replace("&#x27;", "'")
             .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">"))


# --- 3. Open-Meteo ------------------------------------------------------
def marine_url(lat, lon):
    return (
        f"https://marine-api.open-meteo.com/v1/marine?latitude={lat}&longitude={lon}"
        "&current=wave_height,sea_surface_temperature,wave_direction,wave_period,"
        "swell_wave_height,swell_wave_period,swell_wave_direction"
        "&hourly=wave_height"
        "&daily=wave_height_max"
        "&timezone=auto&forecast_days=6"
    )


def weather_url(lat, lon):
    return (
        f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
        "&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code,precipitation"
        "&minutely_15=precipitation"
        "&hourly=temperature_2m,weather_code,precipitation_probability"
        "&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,weather_code"
        "&timezone=auto&forecast_days=6"
    )


def fetch_weather_marine(lat, lon):
    weather = http_get_json(weather_url(lat, lon))
    marine = http_get_json(marine_url(lat, lon))
    return weather, marine


# --- 4. oceanaria.es scraping --------------------------------------------
# "Estado actual" = self-reported by lifeguards (empty outside the manned
# lifeguard season, roughly June-September) — real data when present.
# The small forecast table further down always has a model-based jellyfish
# probability %, independent of lifeguard reporting.
ESTADO_RE = re.compile(
    r"proporcionada por los socorristas.*?<tbody>(.*?)</tbody>", re.DOTALL
)
TD_RE = re.compile(r"<td[^>]*>(.*?)</td>", re.DOTALL)
TAG_RE = re.compile(r"<[^>]+>")
MEDUSA_FORECAST_RE = re.compile(
    r'alt="ícono medusas".*?<span>([\d.,]+)</span>', re.DOTALL
)

FLAG_TEXT_TO_LEVEL = {
    "verde": "green",
    "amarilla": "yellow",
    "roja": "red",
    "negra": "red",
}


def clean_text(html_fragment):
    return TAG_RE.sub("", html_fragment).strip()


def fetch_oceanaria(city, beach_id):
    url = f"https://oceanaria.es/malaga/{city}/playas/{beach_id}/"
    try:
        html = html_unescape(http_get(url))
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        print(f"[oceanaria] {url} failed: {e}", file=sys.stderr)
        return {"available": False, "url": url}

    result = {"available": False, "url": url}

    m = ESTADO_RE.search(html)
    if m:
        cells = [clean_text(td) for td in TD_RE.findall(m.group(1))]
        if len(cells) >= 4:
            flag_text, jelly_text, algae_text, foam_text = cells[:4]
            flag_level = FLAG_TEXT_TO_LEVEL.get(flag_text.strip().lower())
            if flag_level:
                result["available"] = True
                result["flag_level"] = flag_level
                result["flag_text_raw"] = flag_text
                result["jellyfish_reported"] = jelly_text if jelly_text != "No hay información" else None
                result["algae_reported"] = algae_text if algae_text != "No hay información" else None
                result["foam_reported"] = foam_text if foam_text != "No hay información" else None

    jm = MEDUSA_FORECAST_RE.search(html)
    if jm:
        try:
            result["jellyfish_probability_pct"] = float(jm.group(1).replace(",", "."))
        except ValueError:
            pass

    return result


# --- 5. Flag estimate (fallback when oceanaria has nothing reported) ----
def estimate_flag(wave_height_m, wind_kmh):
    if wave_height_m is None:
        return {"level": "yellow", "text": "Okänt läge"}
    if wave_height_m > 2.0 or (wind_kmh or 0) > 45:
        return {"level": "red", "text": "Avrådes — höga vågor/hård vind"}
    if wave_height_m > 1.0 or (wind_kmh or 0) > 25:
        return {"level": "yellow", "text": "Bada med försiktighet"}
    return {"level": "green", "text": "Bra badläge"}


FLAG_TEXT_BY_LEVEL = {
    "green": "Grön flagg — bra badläge",
    "yellow": "Gul flagg — bada med försiktighet",
    "red": "Röd flagg — avrådes",
}


# --- 6. Best-swim-window: score each remaining daylight hour today ------
def best_window_today(hourly_times, hourly_temp, hourly_wave, now_iso, sunrise_iso, sunset_iso):
    """Pick the best remaining hour today, from now (or sunrise, whichever is
    later) to sunset. Score favors warm air and low wave height.
    """
    if not hourly_times:
        return None
    today = hourly_times[0][:10]
    now_hm = now_iso[11:16] if now_iso else "00:00"
    sunrise_h = sunrise_iso[11:16] if sunrise_iso else "08:00"
    sunset_h = sunset_iso[11:16] if sunset_iso else "20:00"
    start_h = max(now_hm, sunrise_h)

    candidates = []
    for i, t in enumerate(hourly_times):
        if t[:10] != today:
            continue
        hm = t[11:16]
        if hm < start_h or hm > sunset_h:
            continue
        temp = hourly_temp[i] if i < len(hourly_temp) else None
        wave = hourly_wave[i] if i < len(hourly_wave) else None
        if temp is None:
            continue
        wave_penalty = (wave * 6) if wave is not None else 0
        score = temp - wave_penalty
        candidates.append((score, t))

    if not candidates:
        return None
    candidates.sort(reverse=True)
    best_hour = candidates[0][1][11:16]
    return {"hour": best_hour}


# --- 7. Build one beach's normalized entry -------------------------------
def build_beach_entry(beach):
    weather, marine = fetch_weather_marine(beach["lat"], beach["lon"])
    ocean = None
    if beach.get("oceanaria"):
        ocean = fetch_oceanaria(beach["oceanaria"]["city"], beach["oceanaria"]["id"])
    return assemble_entry(beach["name"], beach.get("town", ""), weather, marine, ocean)


def assemble_entry(name, town, weather, marine, ocean):
    wave_now = (marine.get("current") or {}).get("wave_height")
    wind_now = (weather.get("current") or {}).get("wind_speed_10m")

    estimate = estimate_flag(wave_now, wind_now)
    flag = {"source": "estimate", "level": estimate["level"], "text": estimate["text"]}
    jellyfish_pct = None
    lifeguard_notes = None

    if ocean and ocean.get("available"):
        flag = {
            "source": "lifeguard",
            "level": ocean["flag_level"],
            "text": FLAG_TEXT_BY_LEVEL.get(ocean["flag_level"], estimate["text"]),
        }
        lifeguard_notes = {
            "jellyfish": ocean.get("jellyfish_reported"),
            "algae": ocean.get("algae_reported"),
            "foam": ocean.get("foam_reported"),
        }
    if ocean:
        jellyfish_pct = ocean.get("jellyfish_probability_pct")

    hourly_times = (weather.get("hourly") or {}).get("time", [])
    hourly_temp = (weather.get("hourly") or {}).get("temperature_2m", [])
    hourly_code = (weather.get("hourly") or {}).get("weather_code", [])
    hourly_precip_prob = (weather.get("hourly") or {}).get("precipitation_probability", [])
    hourly_wave = (marine.get("hourly") or {}).get("wave_height", [])

    daily = weather.get("daily") or {}
    sunrise0 = (daily.get("sunrise") or [None])[0]
    sunset0 = (daily.get("sunset") or [None])[0]

    minutely_times = (weather.get("minutely_15") or {}).get("time", [])
    minutely_precip = (weather.get("minutely_15") or {}).get("precipitation", [])
    rain_next_hour = any(p and p > 0 for p in minutely_precip[:4])

    return {
        "name": name,
        "town": town,
        "flag": flag,
        "oceanaria_url": (ocean or {}).get("url"),
        "jellyfish_probability_pct": jellyfish_pct,
        "lifeguard_notes": lifeguard_notes,
        "wave_height_m": wave_now,
        "water_temp_c": (marine.get("current") or {}).get("sea_surface_temperature"),
        "swell": {
            "wave_direction_deg": (marine.get("current") or {}).get("wave_direction"),
            "wave_period_s": (marine.get("current") or {}).get("wave_period"),
            "swell_height_m": (marine.get("current") or {}).get("swell_wave_height"),
            "swell_period_s": (marine.get("current") or {}).get("swell_wave_period"),
            "swell_direction_deg": (marine.get("current") or {}).get("swell_wave_direction"),
        },
        "air_temp_c": (weather.get("current") or {}).get("temperature_2m"),
        "feels_like_c": (weather.get("current") or {}).get("apparent_temperature"),
        "max_temp_today_c": (daily.get("temperature_2m_max") or [None])[0],
        "wind_kmh": wind_now,
        "uv_index_today": (daily.get("uv_index_max") or [None])[0],
        "sunrise": sunrise0,
        "sunset": sunset0,
        "rain_next_hour": rain_next_hour,
        "current_time": (weather.get("current") or {}).get("time"),
        "hourly": {
            "time": hourly_times,
            "temperature_2m": hourly_temp,
            "weather_code": hourly_code,
            "precipitation_probability": hourly_precip_prob,
            "wave_height": hourly_wave,
        },
        "daily": {
            "time": daily.get("time", []),
            "temperature_2m_max": daily.get("temperature_2m_max", []),
            "temperature_2m_min": daily.get("temperature_2m_min", []),
            "weather_code": daily.get("weather_code", []),
            "wave_height_max": (marine.get("daily") or {}).get("wave_height_max", []),
        },
        "best_window_today": best_window_today(
            hourly_times, hourly_temp, hourly_wave,
            (weather.get("current") or {}).get("time"), sunrise0, sunset0
        ),
    }


# --- 8. Home averages (Hefner / Ehrborg) ---------------------------------
def average_home(member_entries, display_name):
    def avg(vals):
        vals = [v for v in vals if v is not None]
        return sum(vals) / len(vals) if vals else None

    rep = member_entries[min(2, len(member_entries) - 1)]

    real_flags = [m["flag"] for m in member_entries if m["flag"]["source"] == "lifeguard"]
    if real_flags:
        # Worst real flag among members wins (safety-conservative).
        order = {"green": 0, "yellow": 1, "red": 2}
        worst = max(real_flags, key=lambda f: order.get(f["level"], 1))
        flag = {"source": "lifeguard", "level": worst["level"], "text": FLAG_TEXT_BY_LEVEL[worst["level"]]}
    else:
        wave_avg = avg([m["wave_height_m"] for m in member_entries])
        wind_avg = avg([m["wind_kmh"] for m in member_entries])
        est = estimate_flag(wave_avg, wind_avg)
        flag = {"source": "estimate", "level": est["level"], "text": est["text"]}

    jelly_vals = [m["jellyfish_probability_pct"] for m in member_entries if m["jellyfish_probability_pct"] is not None]

    return {
        "name": display_name,
        "town": "",
        "is_home": True,
        "member_names": [m["name"] for m in member_entries],
        "flag": flag,
        "oceanaria_url": rep["oceanaria_url"],
        "jellyfish_probability_pct": avg(jelly_vals),
        "lifeguard_notes": rep["lifeguard_notes"],
        "wave_height_m": avg([m["wave_height_m"] for m in member_entries]),
        "water_temp_c": avg([m["water_temp_c"] for m in member_entries]),
        "swell": rep["swell"],
        "air_temp_c": avg([m["air_temp_c"] for m in member_entries]),
        "feels_like_c": avg([m["feels_like_c"] for m in member_entries]),
        "max_temp_today_c": avg([m["max_temp_today_c"] for m in member_entries]),
        "wind_kmh": avg([m["wind_kmh"] for m in member_entries]),
        "uv_index_today": avg([m["uv_index_today"] for m in member_entries]),
        "sunrise": rep["sunrise"],
        "sunset": rep["sunset"],
        "rain_next_hour": any(m["rain_next_hour"] for m in member_entries),
        "current_time": rep["current_time"],
        "hourly": rep["hourly"],
        "daily": rep["daily"],
        "best_window_today": rep["best_window_today"],
    }


# --- 9. Main scrape cycle -------------------------------------------------
def run_once():
    with ThreadPoolExecutor(max_workers=8) as pool:
        beach_entries = dict(zip(
            (b["id"] for b in BEACHES),
            pool.map(build_beach_entry, BEACHES),
        ))
        home_weather = pool.submit(lambda: http_get_json(weather_url(HOME["lat"], HOME["lon"]))).result()

    beaches_out = dict(beach_entries)
    beaches_out["hefner"] = average_home([beach_entries[i] for i in HEFNER_MEMBER_IDS], "La casa del Hefner")
    beaches_out["ehrborg"] = average_home([beach_entries[i] for i in EHRBORG_MEMBER_IDS], "La casa del Ehrborg")

    data = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "beaches": beaches_out,
        "home_weather": {
            "name": HOME["name"],
            "air_temp_c": (home_weather.get("current") or {}).get("temperature_2m"),
            "feels_like_c": (home_weather.get("current") or {}).get("apparent_temperature"),
            "max_temp_today_c": (home_weather.get("daily") or {}).get("temperature_2m_max", [None])[0],
            "wind_kmh": (home_weather.get("current") or {}).get("wind_speed_10m"),
            "weather_code": (home_weather.get("current") or {}).get("weather_code"),
            "hourly": {
                "time": (home_weather.get("hourly") or {}).get("time", []),
                "temperature_2m": (home_weather.get("hourly") or {}).get("temperature_2m", []),
                "weather_code": (home_weather.get("hourly") or {}).get("weather_code", []),
            },
            "daily": {
                "time": (home_weather.get("daily") or {}).get("time", []),
                "temperature_2m_max": (home_weather.get("daily") or {}).get("temperature_2m_max", []),
                "temperature_2m_min": (home_weather.get("daily") or {}).get("temperature_2m_min", []),
                "weather_code": (home_weather.get("daily") or {}).get("weather_code", []),
            },
            "current_time": (home_weather.get("current") or {}).get("time"),
        },
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    tmp_path = OUT_PATH + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp_path, OUT_PATH)
    print(f"[scrape] wrote {OUT_PATH} at {data['generated_at']}")


RETRY_SECONDS = 60


def main():
    while True:
        try:
            run_once()
            time.sleep(INTERVAL_SECONDS)
        except Exception as e:
            print(f"[scrape] cycle failed: {e} — retrying in {RETRY_SECONDS}s", file=sys.stderr)
            time.sleep(RETRY_SECONDS)


if __name__ == "__main__":
    main()
