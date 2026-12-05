export const dynamic = "force-static";

export default function Offline() {
  return (
    <main className="hero">
      <div className="container" style={{ textAlign: "center" }}>
        <h1 style={{ fontSize: "1.8rem" }}>You&apos;re offline</h1>
        <p className="sub" style={{ margin: "12px auto" }}>
          Criterium Lab needs a connection to fetch your rides from Strava. Reconnect and try again.
        </p>
        <a href="/dashboard" className="btn">Retry</a>
      </div>
    </main>
  );
}
