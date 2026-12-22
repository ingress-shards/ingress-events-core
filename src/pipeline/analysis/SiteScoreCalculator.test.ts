import { describe, it, expect } from "vitest";
import { SiteScoreCalculator } from "./SiteScoreCalculator.js";
import type { ShardJumpWindow, WaveState } from "../../sites/Wave.js";

const mockJumpWindow: ShardJumpWindow = {
    windowNumber: 1,
    scheduledStart: 1000,
    actualEnd: 2000,
    actionCount: 1,
};

const createMockWaveState = (
    resistancePoints: number,
    enlightenedPoints: number,
    machinaPoints = 0,
    hasJumpWindow = true,
): WaveState => ({
    points: {
        total: {
            RES: resistancePoints,
            ENL: enlightenedPoints,
            ...(machinaPoints > 0 && { MAC: machinaPoints }),
        },
        jumps: {
            RES: resistancePoints,
            ENL: enlightenedPoints,
            ...(machinaPoints > 0 && { MAC: machinaPoints }),
        },
    },
    shardJumpWindows: hasJumpWindow ? [mockJumpWindow] : [],
});

describe("SiteScoreCalculator", () => {
    it("returns undefined when there are 0 observed jump windows (including pre-jump spawned shards)", () => {
        const calculator = new SiteScoreCalculator();
        expect(calculator.calculate({}, { seasonPointsPool: 100 })).toBeUndefined();

        const preJumpWaves: Record<number, WaveState> = {
            1: createMockWaveState(0, 0, 0, false),
        };
        expect(calculator.calculate(preJumpWaves, { seasonPointsPool: 100 })).toBeUndefined();
    });

    it("returns undefined for unscored waves even when jump windows are observed", () => {
        const calculator = new SiteScoreCalculator();
        const unscoredWaves: Record<number, WaveState> = {
            1: { shardJumpWindows: [mockJumpWindow] },
        };
        expect(calculator.calculate(unscoredWaves, {})).toBeUndefined();
    });

    it("sums raw points across waves to 1dp, preserves MAC > 0, and omits season & contributingWaves", () => {
        const calculator = new SiteScoreCalculator();
        const waveStates: Record<number, WaveState> = {
            1: createMockWaveState(0.7, 1, 2),
            2: createMockWaveState(0.7, 0.5),
            3: createMockWaveState(0.7, 0),
        };

        const result = calculator.calculate(waveStates);
        expect(result).toEqual({
            raw: { RES: 2.1, ENL: 1.5, MAC: 2 },
        });
    });

    it("proportionally distributes season points across RES and ENL while keeping MAC in raw only", () => {
        const calculator = new SiteScoreCalculator();
        const waveStates: Record<number, WaveState> = {
            1: createMockWaveState(10, 0, 5),
            2: createMockWaveState(0, 10),
        };

        const result = calculator.calculate(waveStates, { seasonPointsPool: 6 });
        expect(result).toEqual({
            raw: { RES: 10, ENL: 10, MAC: 5 },
            season: { RES: 3, ENL: 3 },
        });
    });

    it("suppresses season points when awardsSeasonPoints is false even if seasonPointsPool is set", () => {
        const calculator = new SiteScoreCalculator();
        const waveStates: Record<number, WaveState> = {
            1: createMockWaveState(12, 8),
        };

        const result = calculator.calculate(waveStates, {
            seasonPointsPool: 100,
            awardsSeasonPoints: false,
        });
        expect(result).toEqual({
            raw: { RES: 12, ENL: 8 },
        });
        expect(result?.season).toBeUndefined();
    });

    it("handles wavePointAggregation max-rule groups across FACTION_IDS with strict > tie-break and omits empty arrays", () => {
        const calculator = new SiteScoreCalculator();
        const waveStates: Record<number, WaveState> = {
            1: createMockWaveState(5, 2),
            2: createMockWaveState(10, 1), // best RES in group 1 (10)
            3: createMockWaveState(2, 8),
            4: createMockWaveState(1, 8),  // tie with wave 3 for ENL; earlier wave 3 wins
        };

        const result = calculator.calculate(waveStates, {
            seasonPointsPool: 10,
            wavePointAggregation: [[1, 2], [3, 4]],
        });

        expect(result).toEqual({
            raw: { RES: 12, ENL: 10 },
            season: { RES: 5.5, ENL: 4.5 },
            contributingWaves: { RES: [2, 3], ENL: [1, 3] },
        });
    });

    it("omits empty faction arrays from contributingWaves when only one faction scores", () => {
        const calculator = new SiteScoreCalculator();
        const waveStates: Record<number, WaveState> = {
            1: createMockWaveState(10, 0),
        };

        const result = calculator.calculate(waveStates, {
            seasonPointsPool: 100,
            wavePointAggregation: [[1]],
        });

        expect(result).toEqual({
            raw: { RES: 10, ENL: 0 },
            season: { RES: 100, ENL: 0 },
            contributingWaves: { RES: [1] },
        });
    });

    it("returns 0-0 raw (and 0-0 season when pooled) on observed scored sites with 0 points", () => {
        const calculator = new SiteScoreCalculator();
        const waveStates: Record<number, WaveState> = {
            1: createMockWaveState(0, 0),
        };

        expect(calculator.calculate(waveStates)).toEqual({
            raw: { RES: 0, ENL: 0 },
        });

        expect(calculator.calculate(waveStates, { seasonPointsPool: 6, wavePointAggregation: [[1]] })).toEqual({
            raw: { RES: 0, ENL: 0 },
            season: { RES: 0, ENL: 0 },
        });
    });
});
