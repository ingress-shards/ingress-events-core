import { isMoveMismatched, type Link, type Shard, type ShardTelemetryEntry, type ShardPath } from "../../sites/Shard.js";
import type { ShardJumpWindow, ShardJumpWindowScoring } from "../../sites/Wave.js";
import { createFactionPoints, sumFactionTotals, type FactionCounts, type FactionPoints, type PointsSummary } from "../../sites/Scoring.js";
import type { FactionId } from "../../common/Alignment.js";
import type { ShardWaveTimeline } from "../../config/SiteConfig.js";
import { TargetScoringEngine } from "./TargetScoringEngine.js";
import { roundToDecimalPlaces } from "../../common/Math.js";

export interface WaveJumpWindowsResult {
    shardJumpWindows: ShardJumpWindow[];
    wavePoints?: PointsSummary;
}

interface WindowScoringResult {
    scoring: ShardJumpWindowScoring;
    windowPoints: PointsSummary
}

export class ShardJumpWindowBuilder {
    private allShardMoveTelemetry;
    private scoredLinks;
    
    constructor(
        private readonly shards: Map<number, Shard>,
        private readonly shouldCalculateScore: boolean = false,
        shardPaths?: Record<string, ShardPath>,
        private readonly targetScorer?: TargetScoringEngine,
    ) {
        this.allShardMoveTelemetry = [...shards.values()]
            .flatMap((shard) => shard.history)
            .filter((h) => ["jump", "link", "no move"].includes(h.action));
        this.scoredLinks = Object.values(shardPaths ?? {})
            .flatMap((shardPath) => shardPath.links)
            .filter((link): link is Link & { align: FactionId } => 
                link.align !== "NEU" && link.moves.some((m) => Boolean(m.scoredRules?.length)));
    }

    private calculateJumpWindowScoring(scheduledStart: number, actualEnd: number): WindowScoringResult | undefined {
        const windowScoredMoves = this.scoredLinks.flatMap((link) =>
            link.moves
                .filter((m) =>
                    m.moveTime >= scheduledStart
                    && m.moveTime <= actualEnd
                    && Boolean(m.scoredRules?.length)
                )
                .map((move) => ({ faction: link.align, move }))
        );

        const jumpPoints: FactionPoints = createFactionPoints();
        let jumpsBreakdown: Partial<Record<FactionId, Record<string, number>>> | undefined;
        let mismatchedJumps: FactionCounts | undefined;
        
        for (const { faction, move } of windowScoredMoves) {
            if(move.totalPoints) {
                jumpPoints[faction] = roundToDecimalPlaces((jumpPoints[faction] ?? 0) + move.totalPoints, 1);
            }
            const scoredRules = move.scoredRules ?? [];
            for (const ruleId of scoredRules) {
                jumpsBreakdown ??= {};
                const factionJumpsBreakdown = (jumpsBreakdown[faction] ??= {});
                factionJumpsBreakdown[ruleId] = (factionJumpsBreakdown[ruleId] ?? 0) + 1;
            }
            if (isMoveMismatched(move, this.shards)) {
                mismatchedJumps ??= {};
                mismatchedJumps[faction] = (mismatchedJumps[faction] ?? 0) + 1;
            }
        }

        const goalResult = this.targetScorer?.scoreJumpWindow(scheduledStart, actualEnd);
        if (!goalResult && windowScoredMoves.length === 0) return undefined;

        return {
            scoring: {
                jumpsBreakdown,
                goalsBreakdown: goalResult?.goalsBreakdown,
                mismatchedJumps
            },
            windowPoints: {
                total: sumFactionTotals([jumpPoints, goalResult?.jumpWindowPoints]),
                jumps: windowScoredMoves.length > 0 ? jumpPoints : undefined,
                goals: goalResult?.jumpWindowPoints
            },
        };
    }

    private countJumpsByFaction(jumpEntries: ShardTelemetryEntry[]): FactionCounts | undefined {
        let counts: FactionCounts | undefined;
        for (const entry of jumpEntries) {
            if (!entry.align || entry.align === "NEU") continue;
            counts ??= {};
            counts[entry.align] = (counts[entry.align] ?? 0) + 1;
        }
        return counts;
    }

    public buildWaveJumpWindows(timeline: ShardWaveTimeline): WaveJumpWindowsResult {
        if (!timeline.shardsActions) {
            throw new Error("shardsActions must be provided in the event blueprint.");
        }
        const jumpActions = timeline.shardsActions.filter((action) => action.action === "jump");
        
        if (jumpActions.length > 0) {
            const firstJumpTime = jumpActions[0]!.time;

            const orphanedTelemetry = this.allShardMoveTelemetry
                .filter((telemetryEntry) => 
                    telemetryEntry.moveTime >= timeline.start &&
                    telemetryEntry.moveTime < firstJumpTime
                );
            if (orphanedTelemetry.length > 0) {
                console.warn(`[ShardJumpWindowBuilder] ${orphanedTelemetry.length} orphaned movement telemetry detected before first scheduled jump at ${firstJumpTime}.`);
            }
        }

        const shardJumpWindows: ShardJumpWindow[] = [];

        let wavePoints: PointsSummary | undefined;
        for (const [index, act] of jumpActions.entries()) {
            const nextWindowStart = jumpActions[index + 1]?.time;
            
            const windowActions = this.allShardMoveTelemetry
            .filter((h) => 
                h.moveTime >= act.time &&
                (nextWindowStart === undefined ? h.moveTime <= timeline.end : h.moveTime < nextWindowStart)
            );
            if(windowActions.length === 0) continue;

            let jumps, windowScoringResult;
            const actualEnd = Math.max(...windowActions.map((action) => action.moveTime));
        
            const windowJumpActions = windowActions.filter((h) => h.action === "link");
            if(windowJumpActions.length > 0) {
                jumps = this.countJumpsByFaction(windowJumpActions);
            }
            
            if(this.shouldCalculateScore) {
                windowScoringResult = this.calculateJumpWindowScoring(act.time, actualEnd);
                
                const windowPoints = windowScoringResult?.windowPoints;
                wavePoints ??= { total: createFactionPoints() };
                if(windowPoints?.goals) {
                    wavePoints.goals = sumFactionTotals([wavePoints.goals, windowPoints?.goals])
                }
                if(windowPoints?.jumps) {
                    wavePoints.jumps = sumFactionTotals([wavePoints.jumps, windowPoints?.jumps])
                }
                wavePoints.total = sumFactionTotals([wavePoints.total, windowPoints?.total])
            }
            
            shardJumpWindows.push({
                windowNumber: index + 1,
                scheduledStart: act.time,
                actualEnd,
                actionCount: windowActions.length,
                jumps,
                scoring: windowScoringResult?.scoring
            });
        }

        return {
            shardJumpWindows,
            wavePoints
        };
    }
}
