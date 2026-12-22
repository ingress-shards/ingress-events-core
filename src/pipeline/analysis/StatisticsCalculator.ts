import type { Link, Shard, ShardPath } from "../../sites/Shard.js";
import type { ObservedPortal } from "../../sites/Portal.js";
import type { WaveState } from "../../sites/Wave.js";
import { type FactionCounts } from "../../sites/Scoring.js";
import type { ScoringStatistics, SiteStatistics, TelemetryStatistics, WaveStatistics } from "../../sites/Statistics.js";
import type { PortalId } from "../../common/Identifiers.js";
import type { BaseWaveTimeline } from "../../config/SiteConfig.js";
import { STANDARD_JUMP_WINDOW_DURATION_MS } from "../../common/Date.js";

export class StatisticsCalculator {
    constructor(
        private readonly shards: Map<number, Shard>,
        private readonly portals: Record<PortalId, ObservedPortal>,
        private readonly shardPaths: Record<string, ShardPath>,
        private readonly hasLinkRules: boolean = false,
    ) {}

    private countJumpsFromLinks(links: Link[]): FactionCounts | undefined {
        let jumps: FactionCounts | undefined;
        for (const link of links) {
            if (link.align === "NEU" || link.moves.length === 0) continue;
            jumps ??= {};
            jumps[link.align] = (jumps[link.align] ?? 0) + link.moves.length;
        }
        return jumps;
    }

    private calculateScoringStatistics(scopedPaths: ShardPath[]): ScoringStatistics {
        const scoredLinksByPath = scopedPaths
            .map((shardPath) =>
                shardPath.links
                    .map((link) => ({
                        ...link,
                        moves: link.moves.filter((move) => Boolean(move.scoredRules?.length)),
                    }))
                    .filter((link) => link.moves.length > 0)
            )
            .filter((links) => links.length > 0);
        const scoredLinks = scoredLinksByPath.flat();

        return {
            links: scoredLinks.length,
            paths: scoredLinksByPath.length,
            jumps: this.countJumpsFromLinks(scoredLinks),
        };
    }

    /**
     * Calculates operational telemetry statistics for an individual wave.
     * Contains basic physical metrics (shards, links, paths, jumps, targets); zero diagnostic anomalies.
     */
    public calculateWaveStatistics(wave: BaseWaveTimeline): WaveStatistics {
        const waveShards = [...this.shards.values()]
            .filter(
                s => s.history
                    .some(
                        h => h.action !== "despawn" &&
                        h.moveTime >= wave.start && h.moveTime <= wave.end
                    )
            );

        const movingShards = waveShards.filter(s => s.history
            .some(h => ["jump", "link"].includes(h.action) &&
                h.moveTime >= wave.start && h.moveTime <= wave.end));

        const wavePaths: ShardPath[] = Object.values(this.shardPaths)
            .map((shardPath) => ({
                ...shardPath,
                links: shardPath.links
                    .map((link) => ({
                        ...link,
                        moves: link.moves.filter((m) => m.moveTime >= wave.start && m.moveTime <= wave.end),
                    }))
                    .filter((link) => link.moves.length > 0),
                teleports: shardPath.teleports?.filter((t) => t.moveTime >= wave.start && t.moveTime <= wave.end),
            }))
            .filter((shardPath) => shardPath.links.length > 0 || (shardPath.teleports?.length ?? 0) > 0);
        const waveLinks = wavePaths.flatMap((shardPath) => shardPath.links);

        const targetsCount = Object.values(this.portals)
            .filter((portal) => portal.history?.some((historyEntry) => 
                historyEntry.type === "target" && historyEntry.timestamp >= wave.start && historyEntry.timestamp <= wave.end
            )).length;
        
        let scoring;
        if(this.hasLinkRules) {
            scoring = this.calculateScoringStatistics(wavePaths);
        }
        
        return {
            telemetry: {
                shards: {
                    moving: movingShards.length,
                    nonMoving: waveShards.length - movingShards.length
                },
                paths: wavePaths.length,
                links: waveLinks.length,
                jumps: this.countJumpsFromLinks(waveLinks),
                targets: targetsCount > 0 ? targetsCount : undefined,
            },
            scoring,
        };
    }

    /**
     * Calculates site-wide operational and diagnostic statistics in a single pass.
     * Evaluates shard wave movements and active targets across all timeline waves when present.
     */
    public calculateSiteStatistics(waveStates: WaveState[] = []): SiteStatistics {
        const waveTelemetryStatistics = waveStates.map(ws => ws.statistics?.telemetry)
        .filter(item => item !== undefined)
        .reduce<Pick<TelemetryStatistics, "shards" | "targets">> (
            (accumulator, ts) => {
                accumulator.shards.moving += ts.shards.moving;
                accumulator.shards.nonMoving += ts.shards.nonMoving;
                if (ts.targets) {
                    accumulator.targets = (accumulator.targets ?? 0) + ts.targets;
                }
                return accumulator;
            },
            { shards: { moving: 0, nonMoving: 0 } }
        );
        
        const allPaths = Object.values(this.shardPaths);
        const allLinks = allPaths.flatMap((shardPath) => shardPath.links);
        const jumps = this.countJumpsFromLinks(allLinks);
        
        let scoring;
        if(this.hasLinkRules) {
            scoring = this.calculateScoringStatistics(allPaths);
        }
        
        const allShards = [...this.shards.values()];
        const invalidActions = allShards.flatMap(s => s.history.filter(h => h.invalid === true));
        const mismatchedMoves = allShards.flatMap(s => s.history.filter(h => h.mismatch !== undefined));
        const extendedJumpWindows = waveStates?.flatMap((waveState) => waveState.shardJumpWindows).filter(
            (windowItem) => (windowItem.actualEnd - windowItem.scheduledStart) > STANDARD_JUMP_WINDOW_DURATION_MS
        );

        return {
            telemetry: {
                ...waveTelemetryStatistics,
                jumps,
                links: allLinks.length,
                paths: allPaths.length,
            },
            scoring,
            mismatchedMoves: mismatchedMoves.length > 0 ? mismatchedMoves.length : undefined,
            extendedJumpWindows: extendedJumpWindows.length > 0 ? extendedJumpWindows.length : undefined,
            invalidActions: invalidActions.length > 0 ? invalidActions.length : undefined,
        };
    }
}
