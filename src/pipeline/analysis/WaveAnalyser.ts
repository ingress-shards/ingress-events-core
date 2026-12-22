import { isWaveObserved, type WaveState } from "../../sites/Wave.js";
import type { ShardWaveTimeline } from "../../config/SiteConfig.js";
import type { ShardJumpWindowBuilder } from "./ShardJumpWindowBuilder.js";
import type { StatisticsCalculator } from "./StatisticsCalculator.js";

export class WaveAnalyser {
    constructor(
        private readonly jumpWindowBuilder: ShardJumpWindowBuilder,
        private readonly statisticsCalculator?: StatisticsCalculator
    ) {}

    public analyse(waves?: ShardWaveTimeline[]): Record<number, WaveState> {
        const waveStates: Record<number, WaveState> = {};
        if (!waves) {
            return waveStates;
        }

        for (const wave of waves) {
            const { shardJumpWindows, wavePoints } = this.jumpWindowBuilder.buildWaveJumpWindows(wave);

            const statistics = this.statisticsCalculator?.calculateWaveStatistics(wave);
            const waveState: WaveState = {
                points: wavePoints,
                shardJumpWindows,
                statistics,
            };

            if (isWaveObserved(waveState)) {
                waveStates[wave.waveNumber] = waveState;
            }
        }
        return waveStates;
    }
}
