import { roundToDecimalPlaces } from "../common/Math.js";
import type { FactionId } from "../common/Alignment.js";
import type { PortalId } from "../common/Identifiers.js";
import type { SiteState } from "./Site.js";

/**
 * Points tally mapped by faction. `RES` and `ENL` are always present; `MAC` is omitted when 0.
 */
export interface FactionPoints {
    RES: number;
    ENL: number;
    /** Machina points/counts (omitted when 0) */
    MAC?: number;
}
export const createFactionPoints = (): FactionPoints => ({ RES: 0, ENL: 0 });

/**
 * Event counts mapped by faction (e.g., shard jumps, mismatches).
 */
export type FactionCounts = Partial<Record<FactionId, number>>;

/**
 * Sums an array of optional `FactionPoints` tallies, rounding to 1 decimal place
 * and omitting `MAC` when 0.
 */
export const sumFactionTotals = (pointEntries: (FactionPoints | undefined)[]): FactionPoints => {
    const total = pointEntries
        .filter((entry) => entry !== undefined)
        .reduce<FactionPoints>(
        (accumulator, current) => {
            accumulator.RES += current.RES;
            accumulator.ENL += current.ENL;
            if (current.MAC) {
                accumulator.MAC = (accumulator.MAC ?? 0) + current.MAC;
            }

            return accumulator;
        },
        createFactionPoints()
    );
    total.RES = roundToDecimalPlaces(total.RES, 1);
    total.ENL = roundToDecimalPlaces(total.ENL, 1);
    if (total.MAC) {
        const roundedMac = roundToDecimalPlaces(total.MAC, 1);
        if (roundedMac > 0) {
            total.MAC = roundedMac;
        } else {
            delete total.MAC;
        }
    }

    return total;
};

/**
 * Category rollup of flat points (used on WaveState and wave point aggregation).
 */
export interface PointsSummary {
    total: FactionPoints;
    jumps?: FactionPoints;
    goals?: FactionPoints;
}

/**
 * Detailed target portal scoring actions.
 */
export interface TargetGoalDetail {
    portalId: PortalId;
    scoredCount?: number;
    unscoredCount?: number;
}

/**
 * Canonical site-level score summary derived from observed wave points.
 * Omitted on unscored events or sites with 0 observed jump windows.
 */
export interface SiteScores {
    /** Aggregated raw in-game points across waves (1dp) */
    raw: FactionPoints;
    /** Allocated season points (1dp, RES/ENL) for ratio-scaled events with `seasonPointsPool` */
    season?: FactionPoints;
    /** Wave numbers that directly contributed to `raw` when `wavePointAggregation` is configured, keyed by faction */
    contributingWaves?: Partial<Record<FactionId, number[]>>;
}

/**
 * Returns the canonical headline faction scores for a site (`scores.season` when present,
 * otherwise `scores.raw`), or `undefined` when the site is unscored or has no observed jump windows.
 */
export const getSiteScore = (siteState?: SiteState): FactionPoints | undefined => {
    const scores = siteState?.analysis?.scores;
    if (!scores) return undefined;
    return scores.season ?? scores.raw;
};
