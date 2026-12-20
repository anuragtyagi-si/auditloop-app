// AuditLoop v2.2 — "Journey checks v2" (eight-check method). ISOLATED and NOT APPROVED.
// Nothing in the app imports a score from this file while CONFIG.journeyV2Approved is false.
// It never reads, rescores or rewrites the six demos or any stored report.
import { CONFIG } from './channel.js';

export const JOURNEY_METHOD = 'journey-v2';
export const JOURNEY_CHECKS = Object.freeze(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8']);
export const JOURNEY_WIDTHS = Object.freeze([390, 1440]);

// observations: { C1: { 390: 'pass'|'fail'|undefined, 1440: ... }, ... }
// A check passes only when every width passed. Any width failing fails the check once, however many
// findings point at it. A check with an unknown or untested width is unverified and suppresses the score.
export function journeyScore(observations, { approved = CONFIG.journeyV2Approved, isNew = true, widths = JOURNEY_WIDTHS } = {}) {
  if (!approved) return { score: null, reason: 'Journey checks v2 is not approved. No score is produced.', passed: null, total: JOURNEY_CHECKS.length };
  if (!isNew) return { score: null, reason: 'Existing reports keep their original method.', passed: null, total: JOURNEY_CHECKS.length };
  const o = observations || {};
  let passed = 0;
  const unverified = [];
  for (const id of JOURNEY_CHECKS) {
    const row = o[id] || {};
    const vals = widths.map((w) => row[w]);
    if (vals.some((v) => v === 'fail')) continue;
    if (vals.every((v) => v === 'pass')) passed += 1;
    else unverified.push(id);
  }
  if (unverified.length) return { score: null, reason: `Unverified: ${unverified.join(', ')}. A score needs every check observed at every width.`, passed: null, total: JOURNEY_CHECKS.length, unverified };
  return { score: Math.round((passed / JOURNEY_CHECKS.length) * 100), reason: `${passed}/${JOURNEY_CHECKS.length} checks passed at every width.`, passed, total: JOURNEY_CHECKS.length, unverified: [] };
}
