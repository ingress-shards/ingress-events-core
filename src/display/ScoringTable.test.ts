import { describe, it, expect } from "vitest";
import { renderScoringTable } from "./ScoringTable.js";
import type { SiteConfig } from "../config/SiteConfig.js";
import type { SiteState } from "../sites/Site.js";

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

describe("renderScoringTable", () => {
    it("returns empty string when siteState or first wave jump windows are missing", () => {
        const config = createSiteConfig();
        expect(renderScoringTable(config)).toBe("");
        expect(
            renderScoringTable(config, {
                metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
                analysis: { waves: { 1: { points: {}, shardJumpWindows: [] } } },
            }),
        ).toBe("");
    });

    it("renders compact single-wave layout with Score tooltip cell and no total row", () => {
        const config = createSiteConfig({ waveCount: 1 });
        const state: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                waves: {
                    1: {
                        points: { links: { ENL: 5, RES: 20 }, total: { ENL: 5, RES: 20 } },
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 3 }],
                    },
                },
            },
        };

        const html = renderScoringTable(config, state);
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

        const jumpCountHtml = renderScoringTable(config, state, { linkRules: ["default_jump"] });
        expect(jumpCountHtml).toContain('<span class="scoring-clickable">Total Jumps</span>');
        expect(jumpCountHtml).not.toContain(">Score<");
    });

    it("renders single-row Wave, ENL, RES header (omitting Jumps) with Score total row for multi-wave simple-sum sites", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const state: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                waves: {
                    1: {
                        points: { links: { ENL: 2, RES: 0 }, total: { ENL: 2, RES: 0 } },
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 2 }],
                    },
                    2: {
                        points: { links: { ENL: 1, RES: 3 }, total: { ENL: 1, RES: 3 } },
                        shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, jumpNumber: 1, actionCount: 2 }],
                    },
                },
            },
        };

        const html = renderScoringTable(config, state);
        expect(html).toContain('<table class="scoring-table">');
        expect(html).not.toContain("scoring-table-single-wave");
        expect(html).toContain('<col style="width: 34%;" /><col class="faction-enl-bg" style="width: 33%;" /><col class="faction-res-bg" style="width: 33%;" />');
        expect(html.replace(/\s+/g, " ")).toContain('<tr><th>Wave</th> <th class="faction-enl">ENL</th> <th class="faction-res">RES</th> </tr>');
        expect(html).not.toContain(">Jumps<");
        expect(html).not.toContain(">Goal<");
        expect(html).not.toContain(">Points<");
        expect(html).toContain("<tfoot>");
        expect(html).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="3"></td></tr>');
        expect(html).toContain("</tfoot>");
        expect(html).toContain('<td colspan="1">Score</td>');
        expect(html).toContain('<td class="faction-enl font-bold">3</td>');
        expect(html).toContain('<td class="faction-res font-bold">3</td>');
    });

    it("renders Total Jumps footer label when scoring only uses default_jump", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const state: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                waves: {
                    1: {
                        points: { links: { ENL: 4, RES: 2 }, total: { ENL: 4, RES: 2 } },
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 2 }],
                    },
                },
            },
        };

        const html = renderScoringTable(config, state, { linkRules: ["default_jump"] });
        expect(html).toContain("<tfoot>");
        expect(html).toContain('<td colspan="1">Total Jumps</td>');
        expect(html).not.toContain(">Score<");
    });

    it("applies contributing-wave highlight to Jumps cells and renders Score + Season Points footer when site has no goals", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const state: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                seasonPointsResult: {
                    points: { ENL: 60, RES: 40 },
                    contributingWaves: { ENL: [1], RES: [1] },
                },
                waves: {
                    1: {
                        points: { links: { ENL: 3, RES: 2 }, total: { ENL: 3, RES: 2 } },
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 3 }],
                    },
                },
            },
        };

        const html = renderScoringTable(config, state);
        expect(html).not.toContain(">Points<");
        expect(html).toContain('class="scoring-contributor-enl" data-tooltip-type="links" data-site-id="site-london" data-wave="1" data-faction="ENL"');
        expect(html).toContain('class="scoring-contributor-res" data-tooltip-type="links" data-site-id="site-london" data-wave="1" data-faction="RES"');
        expect(html).toContain("<tfoot>");
        expect(html).toContain('<td colspan="1">Score</td>');
        expect(html).toContain('<td colspan="1">Season Points</td>');
    });

    it("renders Goal columns, aggregation group dividers, Score subtotal, and Season Points footer", () => {
        const config = createSiteConfig({
            waveCount: 4,
            hasTargets: true,
        });
        const state: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                seasonPointsResult: {
                    points: { ENL: 35.5, RES: 64.5 },
                    contributingWaves: { ENL: [1, 3], RES: [2, 3] },
                },
                waves: {
                    1: {
                        points: { goals: { ENL: 5, RES: 0 }, links: { ENL: 1, RES: 1 }, total: { ENL: 6, RES: 1 } },
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, jumpNumber: 1, actionCount: 3 }],
                    },
                    2: {
                        points: { goals: { ENL: 0, RES: 10 }, links: { ENL: 1, RES: 2 }, total: { ENL: 1, RES: 12 } },
                        shardJumpWindows: [{ scheduledStart: 2000, actualEnd: 3000, jumpNumber: 1, actionCount: 3 }],
                    },
                    3: {
                        points: { goals: { ENL: 5, RES: 10 }, links: { ENL: 2, RES: 2 }, total: { ENL: 7, RES: 12 } },
                        shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, jumpNumber: 1, actionCount: 3 }],
                    },
                },
            },
        };

        const html = renderScoringTable(config, state, { wavePointAggregation: [[1, 2], [3, 4]] });
        expect(html).toContain(">Goal<");
        expect(html).toContain(">Jumps<");
        expect(html).toContain(">Points<");
        expect(html).toContain('data-tooltip-type="goals" data-site-id="site-london" data-wave="1" data-faction="ENL"');
        expect(html).toContain('<td class="scoring-contributor-res">12</td>');
        expect(html).toContain('<tr class="scoring-group-divider">');
        expect(html).toContain("<tfoot>");
        expect(html).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="7"></td></tr>');
        expect(html).toContain('<td colspan="5">Score</td>');
        expect(html).toContain('<td class="faction-enl font-bold">13</td>');
        expect(html).toContain('<td class="faction-res font-bold">24</td>');
        expect(html).toContain('<td colspan="5">Season Points</td>');
        expect(html).toContain("35.5");
        expect(html).toContain("64.5");
    });
});
