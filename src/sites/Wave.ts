import type { FactionId } from "../common/Alignment.js";
import type { FactionCounts, PointsSummary, TargetGoalDetail } from "./Scoring.js";
import type { WaveStatistics } from "./Statistics.js";

export interface WaveState {
    shardJumpWindows: ShardJumpWindow[];
    /** Operational telemetry metrics for this wave (optional) */
    statistics?: WaveStatistics;
    points?: PointsSummary;
}

/**
 * Returns true when a wave has observed jump windows or pre-jump shard/target telemetry.
 */
export const isWaveObserved = (waveState?: WaveState): boolean => {
    if (!waveState) return false;
    if (waveState.shardJumpWindows.length > 0) return true;

    const telemetry = waveState.statistics?.telemetry;
    if (!telemetry) return false;

    return telemetry.shards.moving > 0
        || telemetry.shards.nonMoving > 0
        || (telemetry.targets ?? 0) > 0;
};

/**
 * Scoring breakdown and alignment-mismatch diagnostics scoped to a single shard jump window.
 */
export interface ShardJumpWindowScoring {
    /** Scored link-jump rule occurrence counts keyed by faction (e.g. { RES: { jump_rule: 2 } }) */
    jumpsBreakdown?: Partial<Record<FactionId, Record<string, number>>>;
    /** Target portal scoring details keyed by faction */
    goalsBreakdown?: Partial<Record<FactionId, TargetGoalDetail[]>>;
    /** Count of scored shard jumps with portal alignment mismatches in this window */
    mismatchedJumps?: FactionCounts;
}

export interface ShardJumpWindow {
    /** Epoch time of scheduled jump window start (ms) */
    scheduledStart: number;
    /** Epoch time of the latest shard movement observed in this window (ms) */
    actualEnd: number;
    /** Sequential jump window number within the wave (1, 2, 3...) */
    windowNumber: number;
    /** Total number of shard movements or actions observed in this window */
    actionCount: number;
    /** Physical link-based shard jumps per faction in this window (all non-neutral link moves; omitted when 0) */
    jumps?: FactionCounts;
    /** Scoring totals and breakdowns for this jump window (omitted when unscored or 0 rules matched) */
    scoring?: ShardJumpWindowScoring;
}

/**
 * A logical collection of discrete ShardJumpWindows for presentation grouping.
 * All metrics (timestamps, points, desyncs) are derived from the constituent windows.
 */
export interface ShardJumpGroup {
    groupIndex: number;
    label: string;
    windows: ShardJumpWindow[];
}
