import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { InstallCard } from "@/components/pwa";

const ERRORS: Record<string, string> = {
  access_denied: "You cancelled the Strava authorization.",
  bad_state: "Login session expired or was tampered with — please try again.",
  missing_code: "Strava didn't return an authorization code — please try again.",
  scope: "Criterium Lab needs permission to read your activities. Please tick “View data about your activities” on Strava's consent screen.",
  token_exchange: "Couldn't complete login with Strava. If this app is still in Strava's single-player mode, only its owner can connect.",
  session_expired: "Your Strava connection expired or was revoked. Connect again to continue.",
};

const FEATURES = [
  ["Gradient analysis", "Time, speed, power and VAM in each grade band, plus automatic climb detection."],
  ["Power without a meter", "Physics-based virtual power (gravity, rolling, aero, kinetic) tuned to your mass and CdA."],
  ["FTP & load", "NP, IF, TSS, power curve and a 20-min FTP signal on every ride."],
  ["Pacing", "Distance splits, Pw:HR decoupling and climb pacing variability."],
];

export default async function Home({ searchParams }: PageProps<"/">) {
  const session = await getSession();
  if (session) redirect("/dashboard");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] ?? "Something went wrong." : null;
  const disconnected = sp.disconnected === "1";

  return (
    <>
      <header className="topbar">
        <div className="container">
          <span className="brand">
            <span className="brand-dot" /> Criterium Lab
          </span>
        </div>
      </header>
      <main className="hero">
        <div className="container">
          {error && <div className="callout error" style={{ marginBottom: 24 }}>{error}</div>}
          {disconnected && (
            <div className="callout ok" style={{ marginBottom: 24 }}>
              Disconnected. Criterium Lab no longer has access to your Strava data.
            </div>
          )}
          <h1>
            Race-grade analytics
            <br />
            for every climb and crit.
          </h1>
          <p>
            Connect Strava to see gradient, power, FTP and pacing analysis of your rides — no power
            meter required.
          </p>
          <div style={{ marginTop: 28 }}>
            {/* Strava brand guidelines: swap this for the official “Connect with Strava” button asset in /public. */}
            <Link href="/api/auth/login" className="btn btn-strava" prefetch={false}>
              Connect with Strava
            </Link>
          </div>
          <div style={{ marginTop: 24, maxWidth: 560 }}>
            <InstallCard />
          </div>
          <div className="feature-list" style={{ marginTop: 16 }}>
            {FEATURES.map(([t, d]) => (
              <div key={t} className="panel">
                <h3>{t}</h3>
                <p className="sub" style={{ fontSize: "0.88rem" }}>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
