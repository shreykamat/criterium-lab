# Criterium Lab

Gradient, power, FTP and pacing analytics for Strava rides — built for riders without a power meter.

Any athlete signs in with Strava and gets:

- **Rides overview** — 28-day load, 12-week volume chart, ride list.
- **Per-ride analysis**
  - **Virtual power** (when there is no power meter) from a physics model: gravity + rolling + aero + kinetic, using your mass, CdA, Crr, air density and drivetrain efficiency.
  - **Load**: NP, VI, IF, TSS, hrTSS, kJ.
  - **Power curve** 5 s → 1 h with W/kg, and a 20-min × 0.95 FTP signal.
  - **Gradient analysis**: time, speed, power, HR and VAM per grade band.
  - **Climb detection** (merges undulating ghats into one climb) with VAM, W/kg and a pacing-variability score.
  - **Pacing**: distance splits, Pw:HR decoupling, half-to-half power change.
  - **Time in zones**: Coggan power zones and your Strava HR zones.
- **Rider model** settings page (weight, FTP, CdA, …) stored in a cookie. Strava weight/FTP are used when you haven't set your own.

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

- Shows "Powered by Strava" and "View on Strava" links, as the brand guidelines require. Before going public, replace the text "Connect with Strava" button with the official button asset from Strava's brand guidelines page.
- The app name must not include "Strava".
- **Disconnect** (Rider model page) calls `POST /oauth/revoke` and purges this athlete's cached data.
- Strava's API agreement prohibits using Strava data to train AI/ML models. All analysis here is per-athlete, at request time.

## Modelling caveats

Virtual power assumes still air and no drafting, so it is most trustworthy on steady climbs where gravity dominates. In group rides and crits it **overestimates** (drafting) and is sensitive to wind. Tune CdA/Crr on a solo climb against a known effort. The 20-min FTP signal is a lower bound unless the ride contained a maximal 20-minute effort.

## Roadmap ideas

- Postgres (Neon/Vercel) for ride history: FTP trend, CTL/ATL/TSB, season power curve.
- Strava webhooks to pre-compute on upload and to handle deauthorization server-side.
- Segment-effort comparison (e.g. every Amboli / Insuli attempt side by side).
- Virtual-elevation (Chung) CdA/Crr calibration from a ride.

## License

MIT
