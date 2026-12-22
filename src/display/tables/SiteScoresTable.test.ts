import { describe, it, expect } from "vitest";
import { renderSiteScoresTable } from "./SiteScoresTable.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteAnalysis } from "../../sites/Site.js";

interface CreateSiteConfigOptions {
    waveCount?: number;
    hasTargets?: boolean;
}

const createSiteConfig = ({
    waveCount = 2,
    hasTargets = false,
}: CreateSiteConfigOptions = {}): SiteConfig => ({
    seasonId: "2026-test",
    geocode: {
        id: "site-london",
        name: "London",
        eventType: "ANOMALY",
        latE6: 51_500_000,
        lngE6: -100_000,
        startTime: "2026-06-01T12:00:00Z[UTC]",
        timeZone: "UTC",
        countryCode: "GB",
    },
    timeline: {
        start: 1_780_315_200_000,
        preEventCutoff: 1_780_308_000_000,
        end: 1_780_315_200_000 + waveCount * 1_800_000,
        activeDurationMinutes: waveCount * 30,
        shards: Array.from({ length: waveCount }, (_, index) => {
            const waveNumber = index + 1;
            const start = 1_780_315_200_000 + index * 1_800_000;
            return { waveNumber, start, end: start + 1_800_000, expectedShards: 5 };
        }),
        ...(hasTargets && {
            targets: [{ waveNumber: 1, start: 1_780_315_200_000, end: 1_780_317_000_000 }],
        }),
    },
});

describe("renderSiteScoresTable", () => {
    it("renders compact single-wave layout when no goals or season points exist", () => {
        const config = createSiteConfig({ waveCount: 1 });
        const analysis: SiteAnalysis = {
            scores: { raw: { ENL: 5, RES: 20 } },
            waves: {
                1: {
                    points: { jumps: { ENL: 5, RES: 20 }, total: { ENL: 5, RES: 20 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 3 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis);
        expect(html).toContain('<table class="scoring-table scoring-table-single-wave">');
        expect(html).toContain('<col style="width: 34%;" /><col class="faction-enl-bg" style="width: 33%;" /><col class="faction-res-bg" style="width: 33%;" />');
        expect(html.replace(/\s+/g, " ")).toContain('<tr><th></th> <th class="faction-enl">ENL</th> <th class="faction-res">RES</th> </tr>');
        expect(html).toContain('<td class="font-bold" data-tooltip-type="wave" data-site-id="site-london" data-wave="1">');
        expect(html).toContain('<span class="scoring-clickable">Score</span>');
        expect(html).toContain('data-tooltip-type="links" data-site-id="site-london" data-wave="1" data-faction="ENL"');
        expect(html).not.toContain(">Wave<");
        expect(html).not.toContain(">Jumps<");
        expect(html).not.toContain(">Points<");
        expect(html).not.toContain("<tfoot>");
    });

    it("renders full table with Score + Season Points footer for single-wave event with scores.season", () => {
        const config = createSiteConfig({ waveCount: 1 });
        const analysis: SiteAnalysis = {
            scores: {
                raw: { ENL: 5, RES: 15 },
                season: { ENL: 25, RES: 75 },
            },
            waves: {
                1: {
                    points: { jumps: { ENL: 5, RES: 15 }, total: { ENL: 5, RES: 15 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 3 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis);
        expect(html).not.toContain("scoring-table-single-wave");
        expect(html).toContain("<th>Wave</th>");
        expect(html).toContain("<tfoot>");
        expect(html).toContain('<td colspan="1">Score</td>');
        expect(html).toContain('<td class="faction-enl font-bold">5</td>');
        expect(html).toContain('<td class="faction-res font-bold">15</td>');
        expect(html).toContain('<td colspan="1">Season Points</td>');
        expect(html).toContain('<td class="faction-enl font-bold">25</td>');
        expect(html).toContain('<td class="faction-res font-bold">75</td>');
    });

    it("renders single-row Wave header and Score footer for multi-wave simple-sum sites", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const analysis: SiteAnalysis = {
            scores: { raw: { ENL: 3, RES: 3 } },
            waves: {
                1: {
                    points: { jumps: { ENL: 2, RES: 0 }, total: { ENL: 2, RES: 0 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 2 }],
                },
                2: {
                    points: { jumps: { ENL: 1, RES: 3 }, total: { ENL: 1, RES: 3 } },
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 2 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis);
        expect(html).toContain('<table class="scoring-table">');
        expect(html.replace(/\s+/g, " ")).toContain('<tr><th>Wave</th> <th class="faction-enl">ENL</th> <th class="faction-res">RES</th> </tr>');
        expect(html).toContain('<td colspan="1">Score</td>');
        expect(html).toContain('<td class="faction-enl font-bold">3</td>');
        expect(html).toContain('<td class="faction-res font-bold">3</td>');
        expect(html).not.toContain("Season Points");
    });

    it("renders Goal columns, aggregation group dividers, Score subtotal, and Season Points footer", () => {
        const config = createSiteConfig({ waveCount: 4, hasTargets: true });
        const analysis: SiteAnalysis = {
            scores: {
                raw: { ENL: 13, RES: 24 },
                season: { ENL: 35.5, RES: 64.5 },
                contributingWaves: { ENL: [1, 3], RES: [2, 3] },
            },
            waves: {
                1: {
                    points: { goals: { ENL: 5, RES: 0 }, jumps: { ENL: 1, RES: 1 }, total: { ENL: 6, RES: 1 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 3 }],
                },
                2: {
                    points: { goals: { ENL: 0, RES: 10 }, jumps: { ENL: 1, RES: 2 }, total: { ENL: 1, RES: 12 } },
                    shardJumpWindows: [{ scheduledStart: 2000, actualEnd: 3000, windowNumber: 1, actionCount: 3 }],
                },
                3: {
                    points: { goals: { ENL: 5, RES: 10 }, jumps: { ENL: 2, RES: 2 }, total: { ENL: 7, RES: 12 } },
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 3 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis, { wavePointAggregation: [[1, 2], [3, 4]] });
        expect(html).toContain(">Goal<");
        expect(html).toContain(">Jumps<");
        expect(html).toContain(">Points<");
        expect(html).toContain('data-tooltip-type="goals" data-site-id="site-london" data-wave="1" data-faction="ENL"');
        expect(html).toContain('<td class="scoring-contributor-res">12</td>');
        expect(html).toContain('<tr class="scoring-group-divider">');
        expect(html).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="7"></td></tr>');
        expect(html).toContain('<td colspan="5">Score</td>');
        expect(html).toContain('<td class="faction-enl font-bold">13</td>');
        expect(html).toContain('<td class="faction-res font-bold">24</td>');
        expect(html).toContain('<td colspan="5">Season Points</td>');
        expect(html).toContain("35.5");
        expect(html).toContain("64.5");
    });

    it("renders pre-Jump-1 multi-wave site with 0-0 Score footer when scores is absent", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const analysis: SiteAnalysis = {
            waves: {
                1: {
                    shardJumpWindows: [],
                    statistics: { telemetry: { shards: { moving: 0, nonMoving: 4 }, links: 0, paths: 0 } },
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis, { linkRules: ["jump_any_1p"] });
        expect(html).toContain('data-tooltip-type="wave" data-site-id="site-london" data-wave="1"');
        expect(html).toContain('<td colspan="1">Score</td>');
        expect(html).toContain('<td class="faction-enl font-bold">0</td>');
        expect(html).toContain('<td class="faction-res font-bold">0</td>');
    });

    it("renders conditional MAC column for compact single-wave scored site with MAC points", () => {
        const config = createSiteConfig({ waveCount: 1 });
        const analysis: SiteAnalysis = {
            scores: { raw: { ENL: 5, RES: 20, MAC: 2 } },
            waves: {
                1: {
                    points: { jumps: { ENL: 5, RES: 20, MAC: 2 }, total: { ENL: 5, RES: 20, MAC: 2 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 3 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis);
        expect(html).toContain('<col class="faction-mac-bg" style="width: 25%;" />');
        expect(html).toContain('<th class="faction-mac">MAC</th>');
        expect(html).toContain('data-tooltip-type="links" data-site-id="site-london" data-wave="1" data-faction="MAC"');
    });

    it("renders conditional MAC column for multi-wave simple-sum site with MAC points", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const analysis: SiteAnalysis = {
            scores: { raw: { ENL: 3, RES: 3, MAC: 1.5 } },
            waves: {
                1: {
                    points: { jumps: { ENL: 2, RES: 0, MAC: 1.5 }, total: { ENL: 2, RES: 0, MAC: 1.5 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 2 }],
                },
                2: {
                    points: { jumps: { ENL: 1, RES: 3 }, total: { ENL: 1, RES: 3 } },
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 2 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis);
        expect(html).toContain('<col class="faction-mac-bg" style="width: 25%;" />');
        expect(html).toContain('<th class="faction-mac">MAC</th>');
        expect(html).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="4"></td></tr>');
        expect(html).toContain('data-tooltip-type="links" data-site-id="site-london" data-wave="1" data-faction="MAC"');
        expect(html).toContain('<td class="faction-mac font-bold">1.5</td>');
    });

    it("renders MAC columns for goal-enabled season points site with dash in Season Points row", () => {
        const config = createSiteConfig({ waveCount: 2, hasTargets: true });
        const analysis: SiteAnalysis = {
            scores: {
                raw: { ENL: 10, RES: 10, MAC: 3 },
                season: { ENL: 50, RES: 50 },
                contributingWaves: { ENL: [1], RES: [2], MAC: [1] },
            },
            waves: {
                1: {
                    points: { goals: { ENL: 5, RES: 0, MAC: 1 }, jumps: { ENL: 5, RES: 0, MAC: 2 }, total: { ENL: 10, RES: 0, MAC: 3 } },
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 3 }],
                },
                2: {
                    points: { goals: { ENL: 0, RES: 5 }, jumps: { ENL: 0, RES: 5 }, total: { ENL: 0, RES: 10 } },
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 3 }],
                },
            },
        };

        const html = renderSiteScoresTable(config, analysis, { wavePointAggregation: [[1, 2]] });
        expect(html).toContain('<th colspan="3">Goal</th>');
        expect(html).toContain('<th colspan="3">Jumps</th>');
        expect(html).toContain('<th colspan="3">Points</th>');
        expect(html).toContain('<td class="scoring-contributor-mac">3</td>');
        expect(html).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="10"></td></tr>');
        expect(html).toContain('<td colspan="7">Score</td>');
        expect(html).toContain('<td class="faction-mac font-bold">3</td>');
        expect(html).toContain('<td colspan="7">Season Points</td>');
        expect(html).toContain('<td class="faction-mac font-bold">-</td>');
    });
});
