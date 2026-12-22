import type { SiteState, SiteAnalysis } from "../../sites/Site.js";
import type { Shard } from "../../sites/Shard.js";
import { calculateCentroid } from "../../common/Geo.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import { LinkScoringEngine } from "./LinkScoringEngine.js";
import { TargetScoringEngine } from "./TargetScoringEngine.js";
import { ShardPathBuilder } from "./ShardPathBuilder.js";
import { ShardJumpWindowBuilder } from "./ShardJumpWindowBuilder.js";
import { WaveAnalyser } from "./WaveAnalyser.js";
import { SiteScoreCalculator } from "./SiteScoreCalculator.js";
import { StatisticsCalculator } from "./StatisticsCalculator.js";

export class SiteStateAnalyser {
    constructor(private readonly registry: ConfigRegistry) {}

    private resolveRules<T>(ruleIds?: string[], blueprintRules?: Record<string, T>): Record<string, T> {
        if (!ruleIds || !blueprintRules) return {};
        return Object.fromEntries(
            ruleIds.flatMap((ruleId) => {
                const rule = blueprintRules[ruleId];
                return rule ? [[ruleId, rule]] : [];
            }),
        );
    }

    public analyse(state: SiteState): SiteAnalysis {
        console.log(`[Site Observer: Site State Analysis] Analysing site ${state.metadata.siteId}`);
        
        const portals = state.telemetry?.portals ? Object.values(state.telemetry.portals) : [];
        const shards = new Map<number, Shard>(
            state.telemetry?.shards
                ? Object.entries(state.telemetry.shards).map(([id, s]) => [Number(id), s])
                : []
        );
        const portalsMap = state.telemetry?.portals ?? {};

        // 1. Core aggregates
        const centroid = calculateCentroid(portals);

        // 2. Scoring rules & config
        const siteConfig = this.registry?.getSiteConfig(state.metadata.siteId);
        const timeline = siteConfig?.timeline;
        const siteId = siteConfig?.geocode?.id;
        const scoringConfig = siteId ? this.registry?.getSeasonEvent(siteId)?.mechanics?.shards?.scoring : undefined;
        const linkRules = this.resolveRules(scoringConfig?.linkRules, this.registry?.blueprints?.linkScoringRules);
        const goalRules = this.resolveRules(scoringConfig?.goalRules, this.registry?.blueprints?.goalScoringRules);

        // 3. Build overall shard paths & score them when link rules are configured
        const hasLinkRules = Object.keys(linkRules).length > 0;
        const shardPaths = new ShardPathBuilder().build(shards, portalsMap);
        if (timeline && hasLinkRules) {
            new LinkScoringEngine(linkRules, portalsMap, timeline).scorePaths(shardPaths);
        }

        // 4. Instantiate domain services & calculators
        const hasGoalRules = Object.keys(goalRules).length > 0;
        const hasScoringRules = hasLinkRules || hasGoalRules;
        const targetScorer = hasGoalRules
            ? new TargetScoringEngine(goalRules, timeline, portalsMap, shards)
            : undefined;
        const jumpWindowBuilder = new ShardJumpWindowBuilder(shards, hasScoringRules, shardPaths, targetScorer);
        const statisticsCalculator = new StatisticsCalculator(shards, portalsMap, shardPaths, hasLinkRules);

        const waveAnalyser = new WaveAnalyser(jumpWindowBuilder, statisticsCalculator);

        // 5. Calculate Wave Snapshots
        const waveStates = waveAnalyser.analyse(timeline?.shards);

        // 6. Aggregate Wave scores into SiteScores when scoring rules apply
        const scores = hasScoringRules
            ? new SiteScoreCalculator().calculate(waveStates, scoringConfig)
            : undefined;

        // 7. Calculate Site-wide statistics unconditionally when telemetry is present
        const hasTelemetry = portals.length > 0 || shards.size > 0;
        const statistics = hasTelemetry
            ? statisticsCalculator.calculateSiteStatistics(Object.values(waveStates))
            : undefined;

        return {
            ...(centroid && { centroid }),
            waves: waveStates,
            shardPaths,
            ...(statistics && { statistics }),
            ...(scores && { scores }),
        };
    }
}
