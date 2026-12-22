import type { Shard } from "../../sites/Shard.js";
import type { ObservedPortal } from "../../sites/Portal.js";
import type { PortalId } from "../../common/Identifiers.js";
import type { FactionId } from "../../common/Alignment.js";
import type { ShardGoalScoringRule } from "../../types/index.js";
import { createFactionPoints, type FactionPoints, type TargetGoalDetail } from "../../sites/Scoring.js";
import type { SiteTimeline } from "../../config/SiteConfig.js";
import { roundToDecimalPlaces } from "../../common/Math.js";

export interface JumpWindowGoalResult {
    jumpWindowPoints?: FactionPoints;
    goalsBreakdown?: Partial<Record<FactionId, TargetGoalDetail[]>>;
}

export class TargetScoringEngine {
    private readonly shardsOnTarget = new Map<PortalId, Set<number>>();
    private shardArrivals;

    constructor(
        private readonly rules: Record<string, ShardGoalScoringRule>,
        private readonly timeline: SiteTimeline | undefined,
        private readonly portals: Record<PortalId, ObservedPortal>,
        shards: Map<number, Shard>
    ) {
        this.shardArrivals = [...shards]
            .flatMap(([shardId, shard]) =>
                shard.history
                    .filter((telemetryEntry) =>
                        (telemetryEntry.action === "jump" || telemetryEntry.action === "link") &&
                        telemetryEntry.dest !== undefined
                    )
                    .map((telemetryEntry) => ({ shardId, telemetryEntry }))
            )
            .sort((a, b) => a.telemetryEntry.moveTime - b.telemetryEntry.moveTime);
    }

    public scoreJumpWindow(scheduledStart: number, actualEnd: number): JumpWindowGoalResult | undefined {
        const targetWave = this.timeline?.targets?.find(tw => scheduledStart >= tw.start && scheduledStart <= tw.end);
        const targetRule = Object.values(this.rules)[0];
        if (!targetWave || !targetRule) return undefined;
        
        let jumpWindowPoints: FactionPoints | undefined;
        let goalsBreakdown: Partial<Record<FactionId, TargetGoalDetail[]>> | undefined;

        const jumpWindowShardArrivals = this.shardArrivals
        .filter((sa) => sa.telemetryEntry.moveTime >= scheduledStart && sa.telemetryEntry.moveTime <= actualEnd);
        
        for (const { shardId, telemetryEntry } of jumpWindowShardArrivals) {
            const destinationPortalId: PortalId = telemetryEntry.dest!;
            const activeTarget = this.portals[destinationPortalId]?.history?.find(h =>
                h.type === "target" && h.timestamp >= targetWave.start && h.timestamp <= targetWave.end
            );
            if (activeTarget?.type !== "target") continue;

            let targetOwner: FactionId | undefined;
            if (activeTarget.ornId === "targetres") {
                targetOwner = "RES";
            } else if (activeTarget.ornId === "targetenl") {
                targetOwner = "ENL";
            }
            if (!targetOwner) continue;

            if (!this.shardsOnTarget.has(destinationPortalId)) {
                this.shardsOnTarget.set(destinationPortalId, new Set());
            }

            let hasShardScored = false;
            const maxShardsPerPortal = targetRule.conditions?.maxScoringShardsPerPortal;
            const targetShards = this.shardsOnTarget.get(destinationPortalId)!;
            if (!targetShards.has(shardId) && (maxShardsPerPortal === undefined || targetShards.size < maxShardsPerPortal)) {
                hasShardScored = true;
            }
            targetShards.add(shardId);

            goalsBreakdown ??= {};
            goalsBreakdown[targetOwner] ??= [];
            let targetGoalDetail = goalsBreakdown[targetOwner]?.find((g) => g.portalId === destinationPortalId);
            if (!targetGoalDetail) {
                targetGoalDetail = {
                    portalId: destinationPortalId
                };
                goalsBreakdown[targetOwner]?.push(targetGoalDetail);
            }

            if (hasShardScored) {
                jumpWindowPoints ??= createFactionPoints();
                jumpWindowPoints[targetOwner] = roundToDecimalPlaces((jumpWindowPoints[targetOwner] ?? 0) + targetRule.points, 1);
                targetGoalDetail.scoredCount = (targetGoalDetail.scoredCount ?? 0) + 1;
            } else {
                targetGoalDetail.unscoredCount = (targetGoalDetail.unscoredCount ?? 0) + 1;
            }
        }

        if(!jumpWindowPoints && !goalsBreakdown) return undefined;
        return { jumpWindowPoints, goalsBreakdown };
    }
}
