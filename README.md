# Criterium Lab

Gradient, power, FTP and pacing analytics for Strava rides — built for riders without a power meter.

Any athlete signs in with Strava and gets these pages (every page opens with a plain-language "How to read this page" panel that defines its metrics):

| Tab | What it does |
|---|---|
| **Overview** | 28-day load, 12-week volume, recent rides |
| **Rides** | Every ride since 1 Jan last year; sort, filter (outdoor / indoor / races), search |
| **Ride detail** | Virtual power (physics model when there's no power meter), NP / IF / TSS, power curve, gradient bands, climb detection with pacing score, splits, Pw:HR decoupling, time in zones |
| **Stats** | Pick a range (30 d … all, or custom) and a metric; totals plus per-ride mean, median, σ and IQR by week / month / year |
| **Predictor** | Speed & finishing time from target HR or power, distance and climbing. Recency-weighted regression on your own rides with ±1σ / ±2σ prediction bands, R², RMSE, predicted-vs-actual |
| **Routes** | Pick a saved Strava route → physics simulation at a chosen power (presets from FTP), climb splits, checkpoints, sensitivity range, and a cross-check against your history models |
| **Heat** | Temperature / feels-like vs HR, speed and efficiency; heat effect adjusted for speed and terrain, with 95% CI. Uses device temperature or Open-Meteo hourly reanalysis |
| **Racing** | Races (Strava tag, auto-detected, or set by you): IF, VI, surges/hour, finishing strength, time above FTP, race vs endurance power curve |
| **Endurance** | Efficiency factor trend, Pw:HR drift, Zone 2 share, weekly volume |
| **Performance → Profile** | Coggan power profile, rider type, rule-based strengths / weaknesses / what to train, climbing vs flat |
| **Performance → Power** | Best-power curves by year and last 90 days, year-on-year table (best, mean ± σ, median), monthly trend, CP / W′ |
| **Performance → VO₂max** | Estimates from hard 5-min efforts (Sitko 2021; ACSM for comparison), trend, monthly mean ± σ |
| **Performance → Fitness** | CTL / ATL / TSB (fitness, fatigue, form) from power TSS, hrTSS fallback |
| **Plan → Segments** | Starred segments: every attempt, trend, estimated power, VAM |
| **Rider model** | Weight, FTP, CdA, Crr, etc. (cookie); Strava weight/FTP used when not set |

## Ride analysis cache (Phase 2)

The Racing, Endurance and Performance pages need each ride's full data. Fetching ~200 rides on every page view would blow through Strava's rate limits, so the app keeps a compact per-ride summary (power/HR curves, histograms, surges, quality flags — ~1–2 KB each) in **Upstash Redis** for **6 days** (Strava's policy allows at most 7), and refills it in the background:

- Each page view schedules a sync (Next.js `after`) of up to 30 missing rides, pausing when Strava's app-wide read usage passes 70 / 15 min or 800 / day. Pages show progress and auto-refresh; "Sync now" runs a batch on demand.
- Changing weight / CdA / Crr re-analyses rides (modelled power depends on them); changing FTP does not.
- Disconnecting deletes the athlete's cached entries.

**Setup (once):** Vercel → your project → **Storage** → **Create** → **Upstash for Redis** (free plan: 500K commands/month, 250 MB) → connect it to the project. Vercel adds the `KV_REST_API_URL` / `KV_REST_API_TOKEN` env vars (`UPSTASH_REDIS_REST_URL` / `_TOKEN` also work). Redeploy. Without it the app still works; those pages show a setup notice.

## Install on a phone (for you and friends)

Criterium Lab is an installable web app (PWA): no app store needed, and every `git push` updates everyone's installed copy.

1. Send friends your Vercel URL (e.g. `https://criterium-lab.vercel.app`).
2. **iPhone / iPad:** open it in **Safari** → Share → **Add to Home Screen**.
   **Android:** open it in **Chrome** → tap **Install** on the banner (or ⋮ → *Install app*).
3. Open the app from the home screen, tap **Connect with Strava**, approve.
4. On the **Rider model** tab, set weight and FTP if Strava doesn't have them.

Before inviting anyone: raise the Strava app's athlete capacity from 1 to 10 at strava.com/settings/api (self-serve; more than 10 needs Strava review).

The service worker caches only the app shell (build assets, icons, offline page). Ride data is never cached on the phone.

## Stack

Next.js 16 (App Router, Turbopack) · TypeScript · Recharts · iron-session (encrypted cookie) · Vitest. No database: the session lives in an encrypted httpOnly cookie, and Strava responses are cached in Next's data cache, tagged per athlete.

```
src/
  proxy.ts                  guards /dashboard, refreshes Strava tokens (6 h expiry)
  app/api/auth/*            login → Strava consent → callback → session; logout / disconnect
  app/dashboard/            overview, activity/[id], settings
  lib/strava.ts             OAuth + API client, caching, rate-limit errors
  lib/analytics/            pure, unit-tested analysis (resample, power, metrics, terrain, pacing)
  components/               charts (client) and UI pieces
```

## Local setup

1. **Create a Strava API app** at <https://www.strava.com/settings/api>.
   Set *Authorization Callback Domain* to `localhost`.
2. **Configure env**
   ```bash
   cp .env.example .env.local
   # fill STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET
   # SESSION_SECRET: openssl rand -base64 32
   ```
3. **Run**
   ```bash
   npm install
   npm run dev        # http://localhost:3000
   npm test           # analytics unit tests
   npm run typecheck && npm run lint
   ```

## Deploy to Vercel

1. Import the GitHub repo in Vercel (framework auto-detected).
2. Add environment variables (Production + Preview): `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `SESSION_SECRET`, `APP_URL` (e.g. `https://criterium-lab.vercel.app`).
3. In the Strava API settings, change *Authorization Callback Domain* to your Vercel domain (e.g. `criterium-lab.vercel.app`). Strava allows **one** callback domain per app — `localhost` is always allowed in addition, so local dev keeps working.

Secrets never go in the repo — `.env*` is git-ignored (except `.env.example`).

## Strava limits you will hit

| Limit | Default | After Strava "configuration" | Beyond |
|---|---|---|---|
| Athlete capacity | **1** (single-player: only you) | 10 | submit app for review |
| Read requests | 100 / 15 min, 1,000 / day | 200 / 15 min, 2,000 / day | via review |

- Until capacity is raised, other athletes who try to connect get an error at the callback — this is expected.
- One ride view = up to 4 API calls (activity, streams, athlete, zones); the overview = 1–3. Responses are cached (streams/details 24 h, lists 10 min), so repeat views are free.
- A 429 shows a friendly "rate limit reached" panel with the current usage.

## Strava compliance notes

- **Caching:** Strava's API Policy (effective 1 June 2026, §6.2) caps cached Strava data at **7 days** and §5.5 forbids persistent storage. This app keeps no database; Strava responses live in Next's data cache for 10 min – 24 h, tagged per athlete and purged on disconnect.
- **Analytics wording:** Policy §5.4 restricts using Strava data "for the purposes of analytics, analyses". It doesn't explicitly carve out showing an athlete their own analysis. Before opening the app to other athletes, confirm with developers@strava.com (Agreement §2.2 invites this).
- **Developer subscription:** since June 2026, Standard-tier apps require the developer to hold an active Strava subscription.
- **Scopes:** `read_all` (private saved routes), `activity:read_all`, `profile:read_all`. Users who connected before routes were added must reconnect once to see private routes.
- **Weather:** Open-Meteo (free tier is non-commercial; attribution CC BY 4.0 shown on the Heat page).

- Shows "Powered by Strava" and "View on Strava" links, as the brand guidelines require. Before going public, replace the text "Connect with Strava" button with the official button asset from Strava's brand guidelines page.
- The app name must not include "Strava".
- **Disconnect** (Rider model page) calls `POST /oauth/revoke` and purges this athlete's cached data.
- Strava's API agreement prohibits using Strava data to train AI/ML models. All analysis here is per-athlete, at request time.

## Modelling caveats

Virtual power assumes still air and no drafting, so it is most trustworthy on steady climbs where gravity dominates. In group rides and crits it **overestimates** (drafting) and is sensitive to wind. Tune CdA/Crr on a solo climb against a known effort. The 20-min FTP signal is a lower bound unless the ride contained a maximal 20-minute effort.

## Roadmap ideas

- Strava webhooks to analyse new rides the moment they're uploaded.
- Per-ride FTP history (TSS currently uses today's FTP for all rides).
- Virtual-elevation (Chung) CdA/Crr calibration from a solo ride.

## License

MIT
