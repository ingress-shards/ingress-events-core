import { describe, it, expect } from "vitest";
import { isWaveObserved } from "./Wave.js";

describe("isWaveObserved", () => {
    it("recognises jump windows, pre-jump shards, and pre-jump targets", () => {
        expect(isWaveObserved(undefined)).toBe(false);
        expect(isWaveObserved({ shardJumpWindows: [] })).toBe(false);
        expect(
            isWaveObserved({
                shardJumpWindows: [{ windowNumber: 1, scheduledStart: 1000, actualEnd: 1000, actionCount: 1 }],
            }),
        ).toBe(true);
        expect(
            isWaveObserved({
                shardJumpWindows: [],
                statistics: { telemetry: { shards: { moving: 0, nonMoving: 3 }, links: 0, paths: 0 } },
            }),
        ).toBe(true);
        expect(
            isWaveObserved({
                shardJumpWindows: [],
                statistics: { telemetry: { shards: { moving: 0, nonMoving: 0 }, links: 0, paths: 0, targets: 2 } },
            }),
        ).toBe(true);
    });
});
