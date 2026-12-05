import { getSession } from "@/lib/session";
import { loadHistory } from "@/lib/history";
import { PageIntro, StravaErrorPanel } from "@/components/ui";
import { Predictor } from "@/components/predictor";

export default async function PredictPage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadHistory(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  return (
    <>
      <PageIntro
        title="Speed & time predictor"
        what="Enter a distance, elevation gain and a target heart rate or power to predict your average speed and finishing time — learned from your own rides, with an honest uncertainty range."
        how={[
          "Pick the heart-rate model or the power model. The HR model is usually more trustworthy without a power meter.",
          "The big number is the most likely time. The 68% range is where about two out of three rides would land; the 95% range covers almost all of them.",
          "The chart shows how predicted speed rises with effort for the climbing rate you entered; dots are your real rides with similar terrain.",
          "Predictions are for outdoor rides. Wind, traffic, stops and riding in a group move real results around — that is what the band captures.",
          "For a specific saved route, use the Routes tab, which simulates every climb and descent.",
        ]}
        terms={["regression", "recency", "predBand", "r2", "rmse", "climbRate", "stravaPower"]}
      />
      <Predictor rides={ctx.records} riderMass={ctx.model.riderMass} />
    </>
  );
}
