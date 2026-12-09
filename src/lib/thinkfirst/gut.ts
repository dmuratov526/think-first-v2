import { TF } from "./config";
import type { AttemptRecord, Confidence } from "./types";
import { CONFIDENCES } from "./types";
import { historyFor } from "./xp";

export type GutTier = "Learning" | "Steady" | "Sharp";

export type GutScore = {
  levels: Record<Confidence, { n: number; hits: number; rate: number | null }>;
  tier: GutTier;
  insight: string;
  kind: "overconfident" | "underconfident" | "calibrated" | "starting";
};

const pct = (r: number) => Math.round(r * 100);

/** Hit rate at each confidence level over its last 20 calls, the tier from Certain, and one line of advice. */
export function gutScore(attempts: Pick<AttemptRecord, "confidence" | "grade" | "answerType">[]): GutScore {
  const levels = {} as GutScore["levels"];
  for (const c of CONFIDENCES) {
    const h = historyFor(attempts, c);
    levels[c] = { ...h, rate: h.n ? h.hits / h.n : null };
  }
  const min = TF.xp.GATE.MIN_SAMPLES;
  const certain = levels.certain;
  const notSure = levels.not_sure;
  let tier: GutTier = "Learning";
  if (certain.n >= min && certain.rate !== null) {
    if (certain.rate >= TF.xp.GATE.CERTAIN_MIN_HIT) tier = "Sharp";
    else if (certain.rate >= TF.xp.GATE.PRETTY_MIN_HIT) tier = "Steady";
  }
  if (certain.n >= min && certain.rate !== null && certain.rate < TF.xp.GATE.PRETTY_MIN_HIT) {
    return { levels, tier, kind: "overconfident", insight: `Your Certain calls land ${pct(certain.rate)}% of the time. Take a beat on those.` };
  }
  if (notSure.n >= min && notSure.rate !== null && notSure.rate >= TF.xp.GATE.PRETTY_MIN_HIT) {
    return { levels, tier, kind: "underconfident", insight: `You're right ${pct(notSure.rate)}% of the time when you say Not sure. Trust yourself more.` };
  }
  if (certain.n >= min && certain.rate !== null) {
    return { levels, tier, kind: "calibrated", insight: `When you're Certain, you're right ${pct(certain.rate)}% of the time.` };
  }
  return { levels, tier, kind: "starting", insight: "Call your confidence on 5 Certain guesses to unlock your Gut Score." };
}
