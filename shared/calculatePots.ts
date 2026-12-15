import type { PotSlice } from './types';

export interface PotContributor {
  id: string;
  totalHandContribution: number;
  isFolded: boolean;
}

/**
 * Deterministic side-pot calculator.
 *
 * Splits total hand contributions into a Main Pot and zero or more Side Pots.
 * - Folded players' contributions (and any `deadPot` from folded players who left) stay in the pot,
 *   while folded/left players are excluded from `eligiblePlayerIds`.
 * - Consecutive contribution tiers with identical `eligiblePlayerIds` are merged into a single pot.
 */
export function calculatePots(contributors: PotContributor[], deadPot = 0): PotSlice[] {
  const positiveContributors = contributors.filter((c) => c.totalHandContribution > 0);
  if (positiveContributors.length === 0 && deadPot <= 0) {
    return [];
  }

  const levels = Array.from(
    new Set(positiveContributors.map((c) => c.totalHandContribution))
  ).sort((a, b) => a - b);

  interface RawSlice {
    amount: number;
    eligiblePlayerIds: string[];
  }

  const rawSlices: RawSlice[] = [];
  let prevLevel = 0;

  for (const level of levels) {
    const delta = level - prevLevel;
    if (delta <= 0) continue;

    let sliceAmount = 0;
    const eligible: string[] = [];

    for (const c of positiveContributors) {
      if (c.totalHandContribution >= level) {
        sliceAmount += delta;
        if (!c.isFolded) {
          eligible.push(c.id);
        }
      }
    }

    if (sliceAmount > 0) {
      eligible.sort();
      if (eligible.length === 0) {
        if (rawSlices.length > 0) {
          rawSlices[rawSlices.length - 1].amount += sliceAmount;
        } else {
          rawSlices.push({
            amount: sliceAmount,
            eligiblePlayerIds: positiveContributors.map((c) => c.id).sort(),
          });
        }
      } else {
        const last = rawSlices[rawSlices.length - 1];
        if (
          last &&
          last.eligiblePlayerIds.length === eligible.length &&
          last.eligiblePlayerIds.every((id, idx) => id === eligible[idx])
        ) {
          last.amount += sliceAmount;
        } else {
          rawSlices.push({
            amount: sliceAmount,
            eligiblePlayerIds: eligible,
          });
        }
      }
    }

    prevLevel = level;
  }

  if (deadPot > 0) {
    if (rawSlices.length > 0) {
      rawSlices[0].amount += deadPot;
    } else {
      const nonFolded = contributors
        .filter((c) => !c.isFolded)
        .map((c) => c.id)
        .sort();
      rawSlices.push({
        amount: deadPot,
        eligiblePlayerIds: nonFolded,
      });
    }
  }

  return rawSlices.map((slice, index) => ({
    id: index === 0 ? 'main' : `side-${index}`,
    label: index === 0 ? 'Main Pot' : `Side Pot ${index}`,
    amount: slice.amount,
    eligiblePlayerIds: slice.eligiblePlayerIds,
  }));
}

/**
 * Returns pots ordered for sequential host payout: Side Pot N -> ... -> Side Pot 1 -> Main Pot.
 */
export function getPayoutOrder(pots: PotSlice[]): PotSlice[] {
  if (pots.length <= 1) return [...pots];
  const main = pots[0];
  const sidePots = pots.slice(1).reverse();
  return [...sidePots, main];
}
