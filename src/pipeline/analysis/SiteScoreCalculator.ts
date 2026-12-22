import { FACTION_IDS, type FactionId } from "../../common/Alignment.js";
import { roundToDecimalPlaces } from "../../common/Math.js";
import { createFactionPoints, sumFactionTotals, type FactionPoints, type SiteScores } from "../../sites/Scoring.js";
import type { WaveState } from "../../sites/Wave.js";
import type { ShardScoringConfig } from "../../types/config/Manifest.js";

export class SiteScoreCalculator {
    private aggregateWaveGroups(
        waveStates: Record<number, WaveState>,
        groups: number[][],
    ): { raw: FactionPoints; contributingWaves?: Partial<Record<FactionId, number[]>> } {
        const groupTotals: FactionPoints[] = [];
        let contributingWaves: Partial<Record<FactionId, number[]>> | undefined;

        for (const group of groups) {
            const groupMax = createFactionPoints();

            for (const faction of FACTION_IDS) {
                let maxPoints = 0;
                let bestWaveNumber: number | undefined;

                for (const waveNumber of group) {
                    const points = waveStates[waveNumber]?.points?.total?.[faction] ?? 0;
                    if (points > maxPoints) {
                        maxPoints = points;
                        bestWaveNumber = waveNumber;
                    }
                }

                if (bestWaveNumber !== undefined) {
                    groupMax[faction] = maxPoints;
                    contributingWaves ??= {};
                    (contributingWaves[faction] ??= []).push(bestWaveNumber);
                }
            }

            groupTotals.push(groupMax);
        }

        return {
            raw: sumFactionTotals(groupTotals),
            contributingWaves,
        };
    }

    public calculate(
        waveStates: Record<number, WaveState>,
        config: ShardScoringConfig = {},
    ): SiteScores | undefined {
        const observedWaves = Object.values(waveStates).filter(
            (waveState) => waveState.shardJumpWindows.length > 0,
        );
        if (observedWaves.every((waveState) => waveState.points === undefined)) {
            return undefined;
        }

        const aggregated = config.wavePointAggregation && config.wavePointAggregation.length > 0
            ? this.aggregateWaveGroups(waveStates, config.wavePointAggregation)
            : {
                raw: sumFactionTotals(
                    Object.values(waveStates).map((waveState) => waveState.points?.total),
                ),
            };
        const { raw, contributingWaves } = aggregated;

        let season: FactionPoints | undefined;
        if (config.seasonPointsPool !== undefined && config.awardsSeasonPoints !== false) {
            season = createFactionPoints();
            const totalRaw = raw.RES + raw.ENL;
            if (totalRaw > 0) {
                season.RES = roundToDecimalPlaces((config.seasonPointsPool * raw.RES) / totalRaw, 1);
                season.ENL = roundToDecimalPlaces((config.seasonPointsPool * raw.ENL) / totalRaw, 1);
            }
        }

        return {
            raw,
            season,
            contributingWaves,
        };
    }
}
