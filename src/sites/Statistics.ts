import type { FactionCounts } from "./Scoring.js";

/**
 * Operational physical telemetry metrics common to any scope (a single wave or a whole site).
 */
export interface TelemetryStatistics {
    shards: {
        moving: number;
        nonMoving: number;
    };
    links: number;
    paths: number;
    /** Physical link-based shard jumps per faction (all non-neutral link moves; omitted when 0) */
    jumps?: FactionCounts;
    /** The number of target portals active in this context (optional, omitted if 0) */
    targets?: number;
}

/**
 * Scored link-telemetry metrics (emitted only for events with `linkRules`).
 */
export interface ScoringStatistics {
    links: number;
    paths: number;
    /** Scored link-based shard jumps per faction (omitted when 0) */
    jumps?: FactionCounts;
}

/**
 * Common statistics shape pairing physical telemetry with optional scoring metrics.
 */
export interface BaseStatistics {
    telemetry: TelemetryStatistics;
    scoring?: ScoringStatistics;
}

/**
 * Operational statistics for an individual wave (zero diagnostic anomaly rollups).
 */
export type WaveStatistics = BaseStatistics;

/**
 * Canonical site-wide operational statistics and diagnostic anomaly rollups.
 */
export interface SiteStatistics extends BaseStatistics {
    /** Number of shard movements that experienced faction/portal alignment mismatches */
    mismatchedMoves?: number;
    /** Number of shard jump windows with an observed duration greater than 1 minute (> 60s) */
    extendedJumpWindows?: number;
    /** Number of shard actions executed from an invalid/discontinuous origin portal */
    invalidActions?: number;
}
