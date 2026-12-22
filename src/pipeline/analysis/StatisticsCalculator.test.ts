import { describe, it, expect } from "vitest";
import { StatisticsCalculator } from "./StatisticsCalculator.js";
import type { Shard, ShardPath } from "../../sites/Shard.js";
import type { ObservedPortal } from "../../sites/Portal.js";
import type { WaveState, ShardJumpWindow } from "../../sites/Wave.js";

describe("StatisticsCalculator", () => {
    it("should calculate moving, non-moving, links, paths, and targets for a site", () => {
        const shards = new Map<number, Shard>([
            [
                1,
                {
                    history: [
                        { action: "spawn", moveTime: 1000, portalId: 1 },
                        { action: "jump", moveTime: 1200, portalId: 1, dest: 2 },
                        { action: "link", moveTime: 1200, portalId: 1, dest: 2 }
                    ]
                }
            ],
            [
                2,
                {
                    history: [
                        { action: "spawn", moveTime: 1000, portalId: 1 }
                    ]
                }
            ]
        ]);

        const portals: Record<string, ObservedPortal> = {
            "p-1": {
                title: "Portal 1",
                latE6: 0,
                lngE6: 0,
                history: [
                    { type: "target", timestamp: 1500, ornId: "targetres" }
                ]
            }
        };

        const paths: Record<string, ShardPath> = {
            "p1-p2": {
                distance: 100,
                links: [
                    {
                        linkTime: 1200,
                        align: "RES",
                        moves: [{ origin: 1, dest: 2, moveTime: 1200, shardId: 1 }]
                    }
                ]
            }
        };

        const calculator = new StatisticsCalculator(shards, portals, paths);
        const waveStats = calculator.calculateWaveStatistics({ waveNumber: 1, start: 1000, end: 2000 });
        const stats = calculator.calculateSiteStatistics([{ shardJumpWindows: [], statistics: waveStats }]);

        expect(stats.telemetry.shards.moving).toBe(1);
        expect(stats.telemetry.shards.nonMoving).toBe(1);
        expect(stats.telemetry.links).toBe(1);
        expect(stats.telemetry.paths).toBe(1);
        expect(stats.telemetry.targets).toBe(1);
    });

    it("should count distinct unique links across the site", () => {
        const paths: Record<string, ShardPath> = {
            "1-2": {
                distance: 100,
                links: [
                    {
                        linkTime: 1200,
                        align: "RES",
                        moves: [
                            { origin: 1, dest: 2, moveTime: 1200, shardId: 1 },
                            { origin: 1, dest: 2, moveTime: 1200, shardId: 2 }
                        ]
                    }
                ]
            }
        };

        const calculator = new StatisticsCalculator(new Map(), {}, paths);
        const stats = calculator.calculateSiteStatistics();

        expect(stats.telemetry.links).toBe(1);
        expect(stats.telemetry.paths).toBe(1);
    });

    it("should return populated statistics for single-wave sites via calculateSiteStatistics", () => {
        const waveStates: WaveState[] = [
            {
                shardJumpWindows: [
                    { scheduledStart: 1000, actualEnd: 1030000, windowNumber: 1, actionCount: 5 }
                ]
            }
        ];

        const calculator = new StatisticsCalculator(new Map(), {}, {});
        const stats = calculator.calculateSiteStatistics(waveStates);

        expect(stats).toBeDefined();
        expect(stats.extendedJumpWindows).toBe(1);
    });

    it("should calculate site-wide mismatchedMoves count including NEU links", () => {
        const shards = new Map<number, Shard>([
            [1, {
                history: [
                    { action: "link", moveTime: 1200, portalId: 1, dest: 2, mismatch: { originAlign: "NEU" } },
                    { action: "link", moveTime: 1250, portalId: 1, dest: 2, mismatch: { destAlign: "ENL" } },
                    { action: "link", moveTime: 1300, portalId: 1, dest: 2 }
                ]
            }]
        ]);

        const paths: Record<string, ShardPath> = {
            "1-2": {
                distance: 100,
                links: [
                    {
                        linkTime: 1000,
                        align: "NEU",
                        moves: [{ origin: 1, dest: 2, moveTime: 1200, shardId: 1 }]
                    },
                    {
                        linkTime: 1100,
                        align: "ENL",
                        moves: [{ origin: 1, dest: 2, moveTime: 1250, shardId: 1 }]
                    },
                    {
                        linkTime: 1150,
                        align: "RES",
                        moves: [{ origin: 1, dest: 2, moveTime: 1300, shardId: 1 }]
                    }
                ]
            }
        };

        const calculator = new StatisticsCalculator(shards, {}, paths);
        const stats = calculator.calculateSiteStatistics();

        expect(stats.mismatchedMoves).toBe(2);
    });

    it("should calculate site-wide extendedJumpWindows when duration > 1 minute", () => {
        const windows: ShardJumpWindow[] = [
            { scheduledStart: 1000, actualEnd: 1030000, windowNumber: 1, actionCount: 5 }, // 1029s > 60s -> extended
            { scheduledStart: 2000000, actualEnd: 2000030, windowNumber: 2, actionCount: 2 }, // 30s <= 60s -> not extended
            { scheduledStart: 3000000, actualEnd: 3060001, windowNumber: 3, actionCount: 4 }  // 60.001s > 60s -> extended
        ];
        const waveStates: WaveState[] = [
            { shardJumpWindows: windows }
        ];

        const calculator = new StatisticsCalculator(new Map(), {}, {});
        const stats = calculator.calculateSiteStatistics(waveStates);

        expect(stats.extendedJumpWindows).toBe(2);
    });

    it("should calculate site-wide invalidActions", () => {
        const shards = new Map<number, Shard>([
            [1, {
                history: [
                    { action: "spawn", moveTime: 1000, portalId: 1 },
                    { action: "link", moveTime: 1200, portalId: 1, dest: 2 },
                    { action: "link", moveTime: 1400, portalId: 3, dest: 4, invalid: true }
                ]
            }],
            [2, {
                history: [
                    { action: "spawn", moveTime: 1000, portalId: 1 },
                    { action: "despawn", moveTime: 1500, portalId: 1, invalid: true }
                ]
            }]
        ]);

        const calculator = new StatisticsCalculator(shards, {}, {});
        const stats = calculator.calculateSiteStatistics();

        expect(stats.invalidActions).toBe(2);
    });

    it("should calculate wave statistics with basic metrics and no diagnostic anomalies", () => {
        const shards = new Map<number, Shard>([
            [1, {
                history: [
                    { action: "spawn", moveTime: 1000, portalId: 1 },
                    { action: "link", moveTime: 1200, portalId: 1, dest: 2 }
                ]
            }],
            [2, {
                history: [
                    { action: "spawn", moveTime: 1000, portalId: 1 }
                ]
            }]
        ]);

        const portals: Record<string, ObservedPortal> = {
            "p-1": {
                title: "Portal 1",
                latE6: 0,
                lngE6: 0,
                history: [
                    { type: "target", timestamp: 1500, ornId: "targetres" }
                ]
            }
        };

        const paths: Record<string, ShardPath> = {
            "p1-p2": {
                distance: 100,
                links: [
                    {
                        linkTime: 1200,
                        align: "RES",
                        moves: [{ origin: 1, dest: 2, moveTime: 1200, shardId: 1 }]
                    }
                ]
            }
        };

        const calculator = new StatisticsCalculator(shards, portals, paths);
        const waveStats = calculator.calculateWaveStatistics({
            waveNumber: 1,
            start: 1000,
            end: 2000,
        });

        expect(waveStats.telemetry.shards.moving).toBe(1);
        expect(waveStats.telemetry.shards.nonMoving).toBe(1);
        expect(waveStats.telemetry.links).toBe(1);
        expect(waveStats.telemetry.paths).toBe(1);
        expect(waveStats.telemetry.jumps).toEqual({ RES: 1 });
        expect(waveStats.telemetry.targets).toBe(1);
        // Verify no diagnostic properties on wave stats
        expect("mismatchedMoves" in waveStats).toBe(false);
        expect("invalidActions" in waveStats).toBe(false);
        expect("extendedJumpWindows" in waveStats).toBe(false);
    });

    it("populates scoring statistics separately from physical metrics when hasLinkRules is true", () => {
        const paths: Record<string, ShardPath> = {
            "1-2": {
                distance: 100,
                links: [{
                    linkTime: 1200,
                    align: "RES",
                    moves: [
                        { origin: 1, dest: 2, moveTime: 1200, shardId: 1, scoredRules: ["rule1", "rule2"], totalPoints: 3 },
                        { origin: 1, dest: 2, moveTime: 1200, shardId: 2 }
                    ]
                }]
            },
            "3-4": {
                distance: 50,
                links: [{
                    linkTime: 1200,
                    align: "ENL",
                    moves: [{ origin: 3, dest: 4, moveTime: 1200, shardId: 3 }]
                }]
            }
        };

        const calculator = new StatisticsCalculator(new Map(), {}, paths, true);
        const waveStats = calculator.calculateWaveStatistics({ waveNumber: 1, start: 1000, end: 2000 });
        expect(waveStats.telemetry.links).toBe(2);
        expect(waveStats.telemetry.paths).toBe(2);
        expect(waveStats.telemetry.jumps).toEqual({ RES: 2, ENL: 1 });
        expect(waveStats.scoring).toEqual({ links: 1, paths: 1, jumps: { RES: 1 } });

        const siteStats = calculator.calculateSiteStatistics();
        expect(siteStats.telemetry.links).toBe(2);
        expect(siteStats.telemetry.paths).toBe(2);
        expect(siteStats.telemetry.jumps).toEqual({ RES: 2, ENL: 1 });
        expect(siteStats.scoring).toEqual({ links: 1, paths: 1, jumps: { RES: 1 } });
    });

    it("omits scoring when hasLinkRules is false and emits zeroed scoring counts when no moves score", () => {
        const paths: Record<string, ShardPath> = {
            "1-2": {
                distance: 100,
                links: [{
                    linkTime: 1200,
                    align: "ENL",
                    moves: [{ origin: 1, dest: 2, moveTime: 1200, shardId: 1 }]
                }]
            },
            "3-4": {
                distance: 100,
                links: [{
                    linkTime: 1200,
                    align: "NEU",
                    moves: [{ origin: 3, dest: 4, moveTime: 1200, shardId: 2 }]
                }]
            }
        };

        const unscoredCalculator = new StatisticsCalculator(new Map(), {}, paths, false);
        const windows: ShardJumpWindow[] = [
            { scheduledStart: 1200, actualEnd: 1200, windowNumber: 1, actionCount: 2, jumps: { ENL: 1, RES: 2 } },
            { scheduledStart: 1500, actualEnd: 1500, windowNumber: 2, actionCount: 1, jumps: { ENL: 3, RES: 0 } }
        ];
        const waveStats = unscoredCalculator.calculateWaveStatistics({ waveNumber: 1, start: 1000, end: 2000 });
        expect(waveStats.telemetry.links).toBe(2);
        expect(waveStats.telemetry.paths).toBe(2);
        expect(waveStats.telemetry.jumps).toEqual({ ENL: 1 });
        expect(waveStats.scoring).toBeUndefined();

        const siteStats = unscoredCalculator.calculateSiteStatistics([{
            shardJumpWindows: windows,
            statistics: waveStats,
        }]);
        expect(siteStats.telemetry.links).toBe(2);
        expect(siteStats.telemetry.paths).toBe(2);
        expect(siteStats.telemetry.jumps).toEqual({ ENL: 1 });
        expect(siteStats.scoring).toBeUndefined();

        const emptyScoredCalculator = new StatisticsCalculator(new Map(), {}, paths, true);
        expect(emptyScoredCalculator.calculateWaveStatistics({ waveNumber: 1, start: 1000, end: 2000 }).scoring).toEqual({
            links: 0,
            paths: 0,
        });
    });

    it("includes teleport-only shard paths in wave and site telemetry.paths without counting them as links or scoring paths", () => {
        const paths: Record<string, ShardPath> = {
            "1-2": {
                distance: 100,
                links: [],
                teleports: [{ origin: 1, dest: 2, moveTime: 1200, shardId: 1 }],
            },
        };

        const calculator = new StatisticsCalculator(new Map(), {}, paths, true);
        const waveStats = calculator.calculateWaveStatistics({ waveNumber: 1, start: 1000, end: 2000 });
        expect(waveStats.telemetry.paths).toBe(1);
        expect(waveStats.telemetry.links).toBe(0);
        expect(waveStats.scoring).toEqual({ links: 0, paths: 0 });

        const siteStats = calculator.calculateSiteStatistics([{ shardJumpWindows: [], statistics: waveStats }]);
        expect(siteStats.telemetry.paths).toBe(1);
        expect(siteStats.telemetry.links).toBe(0);
        expect(siteStats.scoring).toEqual({ links: 0, paths: 0 });
    });
});
