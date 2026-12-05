import { getSession } from "@/lib/session";
import { loadHistory } from "@/lib/history";
import { PageIntro, StravaErrorPanel } from "@/components/ui";
import { ConditionsView } from "@/components/conditions-view";

export default async function ConditionsPage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadHistory(session, { weather: true });
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  return (
    <>
      <PageIntro
        title="Heat & performance"
        what="How temperature and humidity affect your heart rate and speed, measured across your outdoor rides since the start of last year."
        how={[
          "The two headline numbers are adjusted: they compare rides at the same speed (or the same heart rate) and terrain, so they show the effect of heat itself rather than 'I happened to ride harder on hot days'.",
          "Feels-like temperature includes humidity and usually explains heat stress better than air temperature in humid climates; switch between the two at the top.",
          "Bars show the mean in each temperature band with ±1σ whiskers; the table adds medians.",
          "A '95% CI' that includes zero means the data can't yet separate a real effect from noise — more rides will sharpen it.",
        ]}
        terms={["tempEffect", "tempSource", "feelsLike", "ef", "std"]}
      />
      <ConditionsView rides={ctx.records} />
      <p className="panel-note" style={{ marginTop: 16 }}>
        Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo.com</a> (CC BY 4.0).
      </p>
    </>
  );
}
