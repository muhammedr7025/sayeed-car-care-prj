export interface NpsResponseInput {
  /** 0-10, "how likely are you to recommend us". */
  score: number;
}

export interface NpsScoreResult {
  promoters: number;
  passives: number;
  detractors: number;
  /** `%promoters − %detractors`, range −100 to 100. `0` (not `NaN`) for an
   *  empty response set — nothing to score yet, not a neutral score. */
  npsScore: number;
}

/**
 * Standard NPS bucketing and scoring (NPS-1, PRD §11.7's "NPS tracking" KPI
 * — the PRD names the metric but not the methodology, so this is a stated
 * product decision, not a spec transcription): 9–10 promoter, 7–8 passive,
 * 0–6 detractor; `score = %promoters − %detractors`.
 */
export function computeNpsScore(responses: readonly NpsResponseInput[]): NpsScoreResult {
  let promoters = 0;
  let passives = 0;
  let detractors = 0;

  for (const { score } of responses) {
    if (score >= 9) promoters += 1;
    else if (score >= 7) passives += 1;
    else detractors += 1;
  }

  const total = responses.length;
  const npsScore = total === 0 ? 0 : Math.round(((promoters - detractors) / total) * 100);

  return { promoters, passives, detractors, npsScore };
}
