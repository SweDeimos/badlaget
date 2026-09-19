# Badläget v2 — självhostad

Omskriven version av [vg1414/Bad](https://vg1414.github.io/Bad/) (David Hefners badläges-PWA).
Samma syfte — badläge för Torremolinos/Benalmádena/Fuengirola + väder i Västerås —
men med riktig flaggdata, fler funktioner och egen backend istället för att
ringa Open-Meteo direkt från varje besökares webbläsare.

## Vad är nytt jämfört med originalet

- **Riktig flagga när den finns.** Ett backend-script skrapar `oceanaria.es`
  (livräddarrapporterad flagga/maneter/alger/skum) och faller tillbaka på den
  gamla våg+vind-uppskattningen när inget är inrapporterat. **Observera:**
  livräddarsäsongen verkar ha slutat för i år (alla 13 testade stränder visade
  "No hay información" den 19 sep 2026) — funktionen aktiverar sig själv nästa
  gång säsongen är igång, ingen kodändring behövs då.
- **Riktig manetrisk** (%) — också från oceanaria.es, en modellprognos som
  fanns tillgänglig året runt i mina tester, oberoende av livräddarsäsongen.
- **Sväll**: riktning + höjd, med en liten roterande kompass-ikon.
- **Regn-nowcast**: banner om regn väntas inom en timme.
- **"Bästa badtiden idag"**: enkel poängsättning av kommande dagtimmar.
- **Jämför-läge**: rutnät med alla stränder samtidigt, flaggfärg + mini-stats.
- **Dela-knapp** (Web Share API, med clipboard-fallback).
- **Pushnotiser** när Hefner/Ehrborg-flaggan blir grön.
- **Mörkt/ljust/auto-läge**, ny "liquid glass"-design.
- **Live auto-uppdatering**: sidan pollar `data.json` var 3:e minut, ingen
  knapptryckning behövs. Backend skriver om filen var 10:e minut (justerbart).
- **Statisk frontend**: sidan gör inga API-anrop längre — den läser bara
  `data.json`, som en bakgrundsprocess skriver om regelbundet. All tyngd
  (skrapning, medelvärden, flagglogik) ligger i backend, en gång för alla
  besökare istället för en gång per besökare.

## Arkitektur

```
badlaget/
├── Dockerfile
├── docker-compose.yml
├── scraper/
│   ├── scrape.py       # hämtar Open-Meteo + oceanaria.es, skriver data.json
│   ├── server.py        # kör scrape.py i bakgrunden + serverar site/ + push-API
│   └── requirements.txt # bara pywebpush (+ dess beroenden)
└── site/                 # statisk frontend (HTML/CSS/JS, inget bygge)
```

En enda container: en bakgrundstråd skrapar var `SCRAPE_INTERVAL_SECONDS`
(default 600s) och skriver `/data/data.json` atomiskt. Samma process serverar
`site/` som statiska filer plus två API-endpoints för pushnotiser. `/data`
monteras som volym så VAPID-nycklar och prenumerationer överlever omstarter.

## Testat lokalt (utan Docker — ingen docker-grupp/root i den här sessionen)

- `scrape.py` kört fritt mot riktiga Open-Meteo + oceanaria.es — verifierat
  att flagga/manet/sväll/regn/bästa-tid fylls i korrekt.
- `server.py` kört och testat: `/api/push/vapid-public-key`, `/api/push/subscribe`,
  statisk filservering, `data.json`-servering, allt fungerade.
- Frontend körd headless (jsdom) mot riktig `index.html` + skrapad `data.json`
  — inga JS-fel, alla fält renderas, jämför-läge/tema-toggle/platsval testat.
- **Inte testat:** `docker build`/`docker compose up` själva (den här maskinen
  saknar docker-gruppmedlemskap), och pushnotiser end-to-end i en riktig
  webbläsare (kräver HTTPS + en riktig prenumeration). Kör en första
  `docker compose up --build` på Apps VM:n och testa push där.

## Deploy på Apps VM (192.168.1.101)

1. Kopiera hela `badlaget/`-mappen till `~/badlaget/` på Apps VM.
2. Öppna `docker-compose.yml` och byt `VAPID_CONTACT_EMAIL` till en riktig
   mailadress (krävs av Web Push-spec, används bara om en push-tjänst
   behöver nå dig vid problem — visas aldrig för användare).
3. `cd ~/badlaget && docker compose up -d --build`
4. Verifiera: `curl http://192.168.1.101:8080/data.json`
5. Lägg till en publik route i Cloudflare Zero Trust-dashboarden mot
   `192.168.1.101:8080` (görs inte i compose, per er konvention).
6. Testa pushnotiser i en riktig webbläsare via den publika HTTPS-adressen
   — tryck "Aktivera notiser", godkänn, och vänta på att flaggan blir grön
   (eller trigga manuellt genom att tillfälligt redigera `scrape.py`s
   flagg-estimat för att testa).

## Kända begränsningar / vidare arbete

- oceanaria.es-mappningen (vilken av deras stränder som representerar
  Saltillo/José/Torreblanca) är vald efter faktiskt avstånd mellan
  kartkoordinater, se `BEACHES` i `scrape.py` — rimlig men inte officiell.
- Om oceanaria.es ändrar sin HTML-struktur går regex-parsningen i
  `fetch_oceanaria()` sönder tyst (fångas, loggas, faller tillbaka på
  uppskattningen) — värt att kika på loggarna då och då i säsong.
- Mataffärernas öppettider är oförändrade från originalet — Mercadonas
  tider var redan flaggade som overifierade där.
- Pushnotiser skickas bara vid grön-övergång för Hefner/Ehrborg, inte för
  enskilda stränder — enkelt att utöka i `check_flag_transitions()` i
  `server.py` om ni vill ha fler.

---
Vidareutvecklad från David Hefners original (`vg1414/Bad`).
