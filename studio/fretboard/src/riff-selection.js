import { analyzeRiff, riffPassesBasicTrust, styleAnalysisTarget, styleTargetMisses } from "./riff-analysis.js";
import { generateRiff } from "./riff-engine.js";

export function generateBestRiff(options, { attempts = 6 } = {}) {
  return selectRiffCandidate(options, { attempts }).steps;
}

export function selectRiffCandidate(options, { attempts = 6 } = {}) {
  const count = Math.max(1, Math.round(Number(attempts) || 1));
  let best = null;
  const candidates = [];

  for (let index = 0; index < count; index += 1) {
    const steps = generateRiff(options);
    const analysis = analyzeRiff(steps, {
      scale: options.scale,
      root: options.root,
      tuning: options.tuning,
      registerStrings: options.registerStrings
    });
    const target = styleAnalysisTarget(options.profile, options.registerStrings);
    const misses = styleTargetMisses(analysis, target);
    const score = scoreRiffCandidate(analysis, misses, {
      allowOutsideScale: Number(options.dissonance) > 0.7,
      stringMotion: target.stringMotion
    });
    const candidate = { steps, analysis, misses, score, attempt: index + 1 };
    candidates.push(candidate);

    if (!best || score > best.score) best = candidate;
  }

  return {
    steps: best?.steps || [],
    analysis: best?.analysis || null,
    misses: best?.misses || [],
    score: best?.score || 0,
    attempt: best?.attempt || 0,
    attempts: count,
    rejected: candidates
      .filter((candidate) => candidate !== best)
      .map(candidateSummary)
      .sort((a, b) => b.score - a.score)
  };
}

export function scoreRiffCandidate(analysis, misses = [], { allowOutsideScale = false, stringMotion } = {}) {
  let score = 100;
  const trusted = riffPassesBasicTrust(analysis, { allowOutsideScale });

  if (!trusted) score -= 500;
  score -= analysis.outOfTuningNoteCount * 200;
  score -= analysis.outOfRegisterNoteCount * 80;
  if (!allowOutsideScale) score -= analysis.outsideScaleNoteCount * 18;
  score -= misses.length * 12;

  if (stringMotion === "wide-build" || stringMotion === "chug") {
    score += analysis.usedStringCount * 3;
    score += analysis.stringSpread * 2;
  }
  score += Math.min(3, analysis.distinctLeadIntervals || 0) * 2;
  score += Math.min(12, analysis.openNoteRatio * 10);
  score += Math.min(12, analysis.accentRatio * 8);
  score += Math.min(8, analysis.dyadRatio * 20);

  return score;
}

function candidateSummary(candidate) {
  return {
    attempt: candidate.attempt,
    score: candidate.score,
    misses: candidate.misses,
    usedStringCount: candidate.analysis.usedStringCount,
    stringSpread: candidate.analysis.stringSpread,
    dyadRatio: candidate.analysis.dyadRatio,
    restRatio: candidate.analysis.restRatio,
    outsideScaleNoteCount: candidate.analysis.outsideScaleNoteCount,
    outOfRegisterNoteCount: candidate.analysis.outOfRegisterNoteCount,
    outOfTuningNoteCount: candidate.analysis.outOfTuningNoteCount,
    pitchMismatchCount: candidate.analysis.pitchMismatchCount
  };
}
