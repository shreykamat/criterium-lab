/** Plain-language metric definitions shown in each page's "How to read this page" panel. */
export const GLOSSARY = {
  modelledPower:
    "Power estimated from speed, gradient and your rider model (weight, bike, CdA, Crr) using cycling physics. Most reliable on steady solo climbs; overestimates when drafting and is sensitive to wind.",
  stravaPower:
    "When you ride without a power meter, Strava estimates average power from speed and elevation. Shown with an asterisk (*). It is an estimate, not a measurement.",
  np: "Normalized Power (NP): the steady power that would cost your body the same as this ride's variable power. Surges count extra, so NP ≥ average power.",
  vi: "NP ÷ average power. 1.00–1.05 is steady (time trial, solo climb); 1.1+ is surgy (crits, group rides).",
  ftp: "Functional Threshold Power (FTP): the highest power you can hold for about an hour. Anchors zones, IF and TSS.",
  if: "NP ÷ FTP. 0.65–0.75 endurance, 0.85–0.95 tempo/threshold, >1.0 race-level effort under an hour.",
  tss: "Training Stress Score (TSS): load of a ride combining duration and intensity. One hour at FTP = 100.",
  hrTss: "hrTSS: the same idea as TSS but from heart rate relative to your threshold HR. Used when power is unreliable.",
  wkg: "Watts per kilogram (W/kg): power divided by body weight. What decides climbing speed.",
  powerCurve: "Power curve: your best average power for each duration (5 s, 1 min, 5 min, 20 min…). Short end = sprint/punch, long end = endurance.",
  vam: "VAM (velocità ascensionale media): metres climbed per hour. ~1000 m/h is strong amateur climbing.",
  gradeBand: "Grade bands group every second of the ride by road steepness, so you can see how your speed and power change from flats to steep ramps.",
  pacingCv: "Pacing variability (CV): how much your 30-second power varies across a climb or a ride. <10% is even pacing; >20% means surging.",
  decoupling: "How much your power per heartbeat drops from the first half to the second half of a steady ride. <5% means good aerobic durability. Not meaningful for rides with big descents or stops.",
  ef: "Efficiency factor (EF): output per heartbeat — power ÷ HR, or speed ÷ HR without a meter. Rising EF at the same HR means improving fitness.",
  zones: "Time in zones: how long you spent in each intensity band. Power zones are set from your FTP (Coggan 7-zone model); HR zones come from Strava.",
  mean: "Mean: the average. Pulled up or down by unusual rides.",
  median: "Median: the middle value when rides are sorted. A better 'typical ride' when a few rides are extreme.",
  std: "Standard deviation (σ): how spread out the values are. About two-thirds of rides fall within ±1σ of the mean, ~95% within ±2σ.",
  iqr: "Interquartile range (p25–p75): the middle half of your rides.",
  regression: "The model is a regression: it learns from your past rides how average speed changes with heart rate (or power) and climbing, then predicts a new ride from those inputs.",
  recency: "Recency weighting: rides from 6 months ago count half as much as today's, because your fitness changes.",
  r2: "R²: share of the ride-to-ride variation in speed the model explains (0–1). Above 0.6 is good for real-world rides; wind, traffic and group riding explain much of the rest.",
  rmse: "RMSE: typical prediction error in km/h on your past rides.",
  predBand: "Prediction band: ±1σ covers about 68% of outcomes, ±2σ about 95%. It includes both day-to-day variation and uncertainty in the model itself.",
  climbRate: "Climbing rate: metres of elevation gain per kilometre. ~5 m/km is flat-ish, 10–15 rolling, 20+ hilly.",
  physicsSim: "Physics simulation: splits the route into 50 m pieces, works out the speed your chosen power produces on each gradient (gravity, rolling resistance, air drag), caps descent speed, and adds up the time.",
  sensitivity: "Sensitivity range: the same simulation with a slightly slower or faster setup (CdA ±0.03, Crr ±0.001). Shows how much the answer depends on the rider-model guesses.",
  tempSource: "Temperature comes from your device if it records one; otherwise from Open-Meteo hourly weather (ERA5 reanalysis, ~25 km grid) at your start location during the ride.",
  feelsLike: "Feels-like (apparent) temperature combines air temperature, humidity and wind. In Goa's humidity it is usually several degrees above air temperature and tracks heat stress better.",
  tempEffect: "Temperature effect: first predicts your HR from speed and climbing (ignoring weather), then checks whether hot days leave you above that prediction. Isolates heat from 'I rode harder that day'.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
