import { describe, it, expect } from "vitest";
import {
    createSiteSummaryTooltipResolvers,
    renderSiteSummaryTable,
} from "./SiteSummaryTable.js";
import { createMockConfigRegistry } from "../../../test/fixtures/MockConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteState } from "../../sites/Site.js";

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

describe("renderSiteSummaryTable", () => {
    it("returns empty string when siteState or all waves are unobserved", () => {
        const config = createSiteConfig();
        expect(renderSiteSummaryTable(config)).toBe("");
        expect(
            renderSiteSummaryTable(config, {
                metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
                analysis: { waves: { 1: { shardJumpWindows: [] } } },
            }),
        ).toBe("");
    });

    it("renders Wave 2+ telemetry even when Wave 1 is missing (W1)", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const state: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                scores: { raw: { ENL: 2, RES: 3 } },
                waves: {
                    2: {
                        points: { jumps: { ENL: 2, RES: 3 }, total: { ENL: 2, RES: 3 } },
                        shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 2 }],
                    },
                },
            },
        };

        const html = renderSiteSummaryTable(config, state);
        expect(html).toContain('data-tooltip-type="wave" data-site-id="site-london" data-wave="2"');
        expect(html).toContain('<td colspan="1">Score</td>');
    });

    it("routes pre-Jump-1 spawned waves to SiteScoresTable when scored and SiteJumpsTable when unscored", () => {
        const config = createSiteConfig({ waveCount: 1 });
        const preJumpState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                waves: {
                    1: {
                        shardJumpWindows: [],
                        statistics: { telemetry: { shards: { moving: 0, nonMoving: 5 }, links: 0, paths: 0 } },
                    },
                },
            },
        };

        const scoredHtml = renderSiteSummaryTable(config, preJumpState, { linkRules: ["jump_any_1p"] });
        expect(scoredHtml).toContain('<span class="scoring-clickable">Score</span>');
        expect(scoredHtml).toContain('data-tooltip-type="wave" data-site-id="site-london" data-wave="1"');
        expect(scoredHtml).not.toContain('data-tooltip-type="links"');
        expect(scoredHtml).not.toContain('data-tooltip-type="jumps"');

        const unscoredHtml = renderSiteSummaryTable(config, preJumpState);
        expect(unscoredHtml).toContain('<span class="scoring-clickable">Total Jumps</span>');
        expect(unscoredHtml).toContain('data-tooltip-type="wave" data-site-id="site-london" data-wave="1"');
        expect(unscoredHtml).not.toContain(">Score<");
    });

    it("routes scored events to SiteScoresTable and unscored events to SiteJumpsTable", () => {
        const config = createSiteConfig({ waveCount: 2 });
        const scoredState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                scores: { raw: { ENL: 2, RES: 1 } },
                waves: {
                    1: {
                        points: { jumps: { ENL: 2, RES: 1 }, total: { ENL: 2, RES: 1 } },
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 2 }],
                    },
                },
            },
        };
        const scoredHtml = renderSiteSummaryTable(config, scoredState);
        expect(scoredHtml).toContain('<td colspan="1">Score</td>');
        expect(scoredHtml).toContain('data-tooltip-type="links"');

        const unscoredState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "2026-test", lastUpdated: 0 },
            analysis: {
                statistics: { telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 5, paths: 4, jumps: { ENL: 3, RES: 2 } } },
                waves: {
                    1: {
                        shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 2 }],
                        statistics: { telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 5, paths: 4, jumps: { ENL: 3, RES: 2 } } },
                    },
                },
            },
        };
        const unscoredHtml = renderSiteSummaryTable(config, unscoredState);
        expect(unscoredHtml).toContain('<td colspan="1">Total Jumps</td>');
        expect(unscoredHtml).toContain('data-tooltip-type="jumps"');
        expect(unscoredHtml).not.toContain(">Score<");
    });
});

describe("createSiteSummaryTooltipResolvers", () => {
    it("registers wave, goals, links, and jumps resolvers", () => {
        const mockRegistry = createMockConfigRegistry();
        const resolvers = createSiteSummaryTooltipResolvers(mockRegistry, () => undefined);
        expect(Object.keys(resolvers).sort((a, b) => a.localeCompare(b))).toEqual(["goals", "jumps", "links", "wave"]);
    });
});
