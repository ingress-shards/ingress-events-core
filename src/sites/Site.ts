import { instant as nowInstant } from "temporal-polyfill/fns/Now";
import { MS_PER_DAY, MS_PER_MINUTE } from "../common/Date.js";
import type { Shard, ShardPath } from "./Shard.js";
import type { PortalId, ShardId, SiteId, SeasonId } from "../common/Identifiers.js";
import type { ObservedPortal } from "./Portal.js";
import type { Coordinates } from "../common/Geo.js";
import type { SiteScores } from "./Scoring.js";
import type { SiteStatistics } from "./Statistics.js";
import type { WaveState } from "./Wave.js";

/**
 * Represents the current lifecycle phase of an Ingress site.
 */
export enum SitePhase {
    Scheduled = 0, // In the future, no intel (ornaments) yet
    Discovery = 1, // In the future, intel (ornaments) available
    StandBy = 2, // Site is not yet active, but very soon!
    Active = 3, // Site and event elements (shards / battle beacons) are active 
    Processing = 4, // Event finished, but data is missing or incomplete
    Complete = 5, // Event finished and all expected data is available
    NoData = 6, // No data available (can be used for error states too)
}

export interface CalculateSitePhaseParameters {
    /** Event start time in epoch milliseconds */
    startMs: number;
    /** Active gameplay duration of the event in minutes */
    activeDurationMinutes: number;
    /** Shard collection counters */
    shards: { actual: number; expected: number };
    /** True if ornaments are present on map */
    hasOrnaments: boolean;
    /** Current time in epoch milliseconds (defaults to now) */
    nowMs?: number | undefined;
}

/**
 * Determines the lifecycle phase of a site based on timing and shard counts.
 */
export const calculateSitePhase = ({
    startMs,
    activeDurationMinutes,
    shards,
    hasOrnaments,
    nowMs = nowInstant().epochMilliseconds,
}: CalculateSitePhaseParameters): SitePhase => {
    if (nowMs < startMs) {
        const standbyMs = startMs - 15 * MS_PER_MINUTE;
        if (nowMs >= standbyMs) {
            return SitePhase.StandBy;
        }
        return hasOrnaments ? SitePhase.Discovery : SitePhase.Scheduled;
    }

    const endMs = startMs + activeDurationMinutes * MS_PER_MINUTE;
    if (nowMs <= endMs) {
        return SitePhase.Active;
    }
    if (shards.actual >= shards.expected) {
        return SitePhase.Complete;
    }

    const staleMs = endMs + MS_PER_DAY;
    if (shards.actual === 0 && nowMs >= staleMs) {
        return SitePhase.NoData;
    }
    return SitePhase.Processing;
};

/**
 * Unified state of a site.
 * This is the primary storage format for the local IndexedDB.
 */
export interface SiteState {
    metadata: SiteStateMetadata;
    telemetry?: SiteTelemetry;
    analysis?: SiteAnalysis;
}

/**
 * Collection of site states keyed by site ID.
 */
export type SiteStateMap = Record<SiteId, SiteState>;

export interface SiteStateMetadata {
    siteId: SiteId;
    seasonId: SeasonId;
    /** Epoch time in milliseconds */
    lastUpdated: number;
}

export interface SiteTelemetry {
    portals?: Record<PortalId, ObservedPortal>;
    shards?: Record<ShardId, Shard>;
}

export interface SiteAnalysis {
    /** Geographic center point of all portals */
    centroid?: Coordinates;
    /** Canonical site-level scores (raw, optional ratio-scaled season points, and contributing waves); omitted when unscored or 0 jump windows */
    scores?: SiteScores;
    /** Periodic snapshots of shard movements (Waves), keyed by wave number */
    waves: Record<number, WaveState>;
    /** Root-level storage of paths to avoid duplication */
    shardPaths?: Record<string, ShardPath>;
    /** Site-wide aggregated operational telemetry and diagnostic statistics */
    statistics?: SiteStatistics;
}

