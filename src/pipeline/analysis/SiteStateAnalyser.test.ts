import { describe, it, expect } from "vitest";
import { SiteStateAnalyser } from "./SiteStateAnalyser.js";
import type { SiteState } from "../../sites/Site.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import { createMockConfigRegistry } from "../../../test/fixtures/MockConfigRegistry.js";

describe("SiteStateAnalyser", () => {
    it("should handle state with no telemetry", () => {
        const state: SiteState = {
            metadata: {
                siteId: "test-site",
                seasonId: "test-season",
                lastUpdated: 1000,
            },
        };

        const mockRegistry = createMockConfigRegistry();
        const analyser = new SiteStateAnalyser(mockRegistry);
        const analysis = analyser.analyse(state);
        expect(analysis.centroid).toBeUndefined();
        expect(analysis.waves).toEqual({});
        expect(analysis.shardPaths).toEqual({});
        expect(analysis.statistics).toBeUndefined();
    });

    it("should calculate correct centroid and aggregated statistics when empty config is provided", () => {
        const state: SiteState = {
            metadata: {
                siteId: "test-site",
                seasonId: "test-season",
                lastUpdated: 1000,
            },
            telemetry: {
                portals: {
                    1: { title: "P1", latE6: 10000000, lngE6: 20000000 },
                    2: { title: "P2", latE6: 20000000, lngE6: 40000000 },
                },
                shards: {
                    101: {
                        history: [
                            { action: "spawn", moveTime: 1000, portalId: 1 },
                            { action: "link", moveTime: 2000, portalId: 1, dest: 2, align: "RES" },
                        ],
                    },
                    102: {
                        history: [
                            { action: "spawn", moveTime: 1000, portalId: 2 },
                            { action: "no move", moveTime: 3000, portalId: 2 },
                        ],
                    },
                },
            },
        };

        const mockRegistry = createMockConfigRegistry();
        const analyser = new SiteStateAnalyser(mockRegistry);
        const analysis = analyser.analyse(state);

        // Centroid calculation: avg(10, 20) = 15, avg(20, 40) = 30
        expect(analysis.centroid).toEqual({ latE6: 15000000, lngE6: 30000000 });
        expect(analysis.shardPaths).toBeDefined();
        
        const pathObject = analysis.shardPaths!["1-2"];
        expect(pathObject).toBeDefined();
        expect(pathObject!.links.length).toBe(1);
        expect(pathObject!.links[0]!.align).toBe("RES");
        expect(pathObject!.links[0]!.moves.length).toBe(1);
        expect(pathObject!.links[0]!.moves[0]!.shardId).toBe(101);
    });

    it("should calculate correct wave-by-wave statistics and shardJumpWindows when config is provided", () => {
        const state: SiteState = {
            metadata: {
                siteId: "test-site",
                seasonId: "test-season",
                lastUpdated: 1000,
            },
            telemetry: {
                portals: {
                    1: { title: "P1", latE6: 10000000, lngE6: 20000000 },
                },
                shards: {
                    101: {
                        history: [
                            { action: "spawn", moveTime: 1000, portalId: 1 },
                            { action: "jump", moveTime: 150000, portalId: 1 },
                            { action: "despawn", moveTime: 2000000, portalId: 1 }
                        ],
                    },
                    102: {
                        history: [
                            { action: "spawn", moveTime: 1000, portalId: 1 },
                            { action: "link", moveTime: 2500000, portalId: 1, dest: 2, align: "ENL" }
                        ],
                    },
                },
            },
        };

        const mockConfig = {
            getSiteConfig: (siteId: string) => {
                expect(siteId).toBe("test-site");
                return {
                    seasonId: "test-season",
                    timeline: {
                        start: 1000,
                        preEventCutoff: 0,
                        end: 4000000,
                        activeDurationMinutes: 66,
                        shards: [
                            {
                                waveNumber: 1,
                                start: 121000,
                                end: 181000,
                                shardsActions: [
                                    { action: "spawn", time: 121000 },
                                    { action: "jump", time: 150000 }
                                ]
                            },
                            {
                                waveNumber: 2,
                                start: 1921000,
                                end: 3601000,
                                shardsActions: [
                                    { action: "despawn", time: 2000000 },
                                    { action: "jump", time: 2500000 }
                                ]
                            }
                        ]
                    }
                };
            },
            getSeasonEvent: () => undefined
        };

        const analyser = new SiteStateAnalyser(mockConfig as unknown as ConfigRegistry);
        const analysis = analyser.analyse(state);
        expect(Object.keys(analysis.waves).length).toBe(2);

        // Wave 1 checks:
        const w1 = analysis.waves[1]!;
        expect(w1).toBeDefined();
        expect(w1.shardJumpWindows.length).toBe(1);
        expect(w1.shardJumpWindows[0]!.scheduledStart).toBe(150000);
        expect(w1.shardJumpWindows[0]!.actualEnd).toBe(150000);
        expect(w1.shardJumpWindows[0]!.windowNumber).toBe(1);
        expect(w1.shardJumpWindows[0]!.actionCount).toBe(1);
        expect(w1.statistics).toBeDefined();
        expect(w1.statistics!.telemetry.shards.moving).toBe(1);

        // Wave 2 checks:
        const w2 = analysis.waves[2]!;
        expect(w2).toBeDefined();
        expect(w2.shardJumpWindows.length).toBe(1); // despawn removed, only link at 2500000 remains
        expect(w2.statistics!.telemetry.jumps).toEqual({ ENL: 1 });
        expect(w2.statistics!.scoring).toBeUndefined();
        expect(w2.shardJumpWindows[0]!.scoring).toBeUndefined();

        // Site-wide statistics checks:
        expect(analysis.statistics).toBeDefined();
        expect(analysis.statistics!.telemetry.shards.moving).toBe(2);
        expect(analysis.statistics!.telemetry.links).toBe(1);
        expect(analysis.statistics!.telemetry.paths).toBe(1);
        expect(analysis.statistics!.telemetry.jumps).toEqual({ ENL: 1 });
        expect(analysis.statistics!.scoring).toBeUndefined();
        expect(analysis.scores).toBeUndefined();
    });

    it("populates analysis.scores when scoring rules apply and omits it when 0 jump windows are observed", () => {
        const scoredConfig = {
            blueprints: {
                linkScoringRules: { jump_any_1p: { label: "Jump", points: 1 } },
                goalScoringRules: {},
            },
            getSiteConfig: () => ({
                seasonId: "test-season",
                geocode: { id: "test-site" },
                timeline: {
                    start: 1000,
                    preEventCutoff: 0,
                    end: 300000,
                    activeDurationMinutes: 5,
                    shards: [
                        {
                            waveNumber: 1,
                            start: 1000,
                            end: 300000,
                            shardsActions: [
                                { action: "spawn", time: 1000 },
                                { action: "jump", time: 150000 },
                            ],
                        },
                    ],
                },
            }),
            getSeasonEvent: () => ({
                mechanics: {
                    shards: {
                        scoring: {
                            linkRules: ["jump_any_1p"],
                            seasonPointsPool: 100,
                            wavePointAggregation: [[1]],
                        },
                    },
                },
            }),
        };

        const preJumpState: SiteState = {
            metadata: { siteId: "test-site", seasonId: "test-season", lastUpdated: 1000 },
            telemetry: {
                portals: { 1: { title: "P1", latE6: 10000000, lngE6: 20000000 } },
                shards: { 101: { history: [{ action: "spawn", moveTime: 1000, portalId: 1 }] } },
            },
        };
        const analyser = new SiteStateAnalyser(scoredConfig as unknown as ConfigRegistry);
        const preJumpAnalysis = analyser.analyse(preJumpState);
        expect(preJumpAnalysis.waves[1]).toBeDefined();
        expect(preJumpAnalysis.scores).toBeUndefined();

        const scoredState: SiteState = {
            metadata: { siteId: "test-site", seasonId: "test-season", lastUpdated: 200000 },
            telemetry: {
                portals: {
                    1: { title: "P1", latE6: 10000000, lngE6: 20000000 },
                    2: { title: "P2", latE6: 10010000, lngE6: 20010000 },
                },
                shards: {
                    101: {
                        history: [
                            { action: "spawn", moveTime: 1000, portalId: 1 },
                            { action: "link", moveTime: 150000, portalId: 1, dest: 2, align: "RES" },
                        ],
                    },
                },
            },
        };
        const scoredAnalysis = analyser.analyse(scoredState);
        expect(scoredAnalysis.scores).toEqual({
            raw: { RES: 1, ENL: 0 },
            season: { RES: 100, ENL: 0 },
            contributingWaves: { RES: [1] },
        });
    });
});
