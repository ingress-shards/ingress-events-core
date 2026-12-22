import { describe, it, expect } from "vitest";
import { renderSiteJumpsTable } from "./SiteJumpsTable.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteAnalysis } from "../../sites/Site.js";

const createSiteConfig = (waveCount: number): SiteConfig => ({
    seasonId: "2024-sharedmem",
    geocode: {
        id: "site-london",
        name: "London",
        eventType: "ANOMALY",
        latE6: 51_500_000,
        lngE6: -100_000,
        startTime: "2024-06-01T14:00:00Z[UTC]",
        timeZone: "UTC",
        countryCode: "GB",
    },
    timeline: {
        start: 1_717_250_400_000,
        preEventCutoff: 1_717_243_200_000,
        end: 1_717_250_400_000 + waveCount * 1_800_000,
        activeDurationMinutes: waveCount * 30,
        shards: Array.from({ length: waveCount }, (_, index) => {
            const waveNumber = index + 1;
            const start = 1_717_250_400_000 + index * 1_800_000;
            return { waveNumber, start, end: start + 1_800_000, expectedShards: 13 };
        }),
    },
});

describe("renderSiteJumpsTable", () => {
    it("renders compact single-wave table with Total Jumps label and jumps tooltips", () => {
        const config = createSiteConfig(1);
        const analysis: SiteAnalysis = {
            waves: {
                1: {
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 5 }],
                    statistics: { telemetry: { shards: { moving: 4, nonMoving: 0 }, links: 4, paths: 3, jumps: { ENL: 3, RES: 1 } } },
                },
            },
            statistics: { telemetry: { shards: { moving: 4, nonMoving: 0 }, links: 4, paths: 3, jumps: { ENL: 3, RES: 1 } } },
        };

        const html = renderSiteJumpsTable(config, analysis);
        expect(html).toContain('<table class="scoring-table scoring-table-single-wave">');
        expect(html).toContain('<span class="scoring-clickable">Total Jumps</span>');
        expect(html).toContain('data-tooltip-type="jumps" data-site-id="site-london" data-wave="1" data-faction="ENL"');
        expect(html).toContain('data-tooltip-type="jumps" data-site-id="site-london" data-wave="1" data-faction="RES"');
        expect(html).not.toContain("<tfoot>");
    });

    it("renders multi-wave rows and Total Jumps footer from physical telemetry", () => {
        const config = createSiteConfig(2);
        const analysis: SiteAnalysis = {
            waves: {
                1: {
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 4 }],
                    statistics: { telemetry: { shards: { moving: 3, nonMoving: 0 }, links: 3, paths: 2, jumps: { ENL: 2, RES: 1 } } },
                },
                2: {
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 3 }],
                    statistics: { telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 2, paths: 2, jumps: { ENL: 0, RES: 2 } } },
                },
            },
            statistics: { telemetry: { shards: { moving: 5, nonMoving: 0 }, links: 5, paths: 4, jumps: { ENL: 2, RES: 3 } } },
        };

        const html = renderSiteJumpsTable(config, analysis);
        expect(html).toContain("<th>Wave</th>");
        expect(html).toContain('data-tooltip-type="jumps" data-site-id="site-london" data-wave="1" data-faction="ENL"');
        expect(html).toContain('data-tooltip-type="jumps" data-site-id="site-london" data-wave="2" data-faction="RES"');
        expect(html).toContain('<td colspan="1">Total Jumps</td>');
        expect(html).toContain('<td class="faction-enl font-bold">2</td>');
        expect(html).toContain('<td class="faction-res font-bold">3</td>');
        expect(html).not.toContain(">Score<");
    });

    it("renders conditional MAC column for single-wave unscored site with MAC jumps", () => {
        const config = createSiteConfig(1);
        const analysis: SiteAnalysis = {
            waves: {
                1: {
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 5 }],
                    statistics: { telemetry: { shards: { moving: 4, nonMoving: 0 }, links: 4, paths: 3, jumps: { ENL: 2, RES: 1, MAC: 1 } } },
                },
            },
            statistics: { telemetry: { shards: { moving: 4, nonMoving: 0 }, links: 4, paths: 3, jumps: { ENL: 2, RES: 1, MAC: 1 } } },
        };

        const html = renderSiteJumpsTable(config, analysis);
        expect(html).toContain('<col class="faction-mac-bg" style="width: 25%;" />');
        expect(html).toContain('<th class="faction-mac">MAC</th>');
        expect(html).toContain('data-tooltip-type="jumps" data-site-id="site-london" data-wave="1" data-faction="MAC"');
    });

    it("renders conditional MAC column and footer total for multi-wave unscored site with MAC jumps", () => {
        const config = createSiteConfig(2);
        const analysis: SiteAnalysis = {
            waves: {
                1: {
                    shardJumpWindows: [{ scheduledStart: 1000, actualEnd: 2000, windowNumber: 1, actionCount: 4 }],
                    statistics: { telemetry: { shards: { moving: 3, nonMoving: 0 }, links: 3, paths: 2, jumps: { ENL: 2, RES: 1, MAC: 1 } } },
                },
                2: {
                    shardJumpWindows: [{ scheduledStart: 3000, actualEnd: 4000, windowNumber: 1, actionCount: 3 }],
                    statistics: { telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 2, paths: 2, jumps: { ENL: 0, RES: 2 } } },
                },
            },
            statistics: { telemetry: { shards: { moving: 5, nonMoving: 0 }, links: 5, paths: 4, jumps: { ENL: 2, RES: 3, MAC: 1 } } },
        };

        const html = renderSiteJumpsTable(config, analysis);
        expect(html).toContain('<th class="faction-mac">MAC</th>');
        expect(html).toContain('<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="4"></td></tr>');
        expect(html).toContain('data-tooltip-type="jumps" data-site-id="site-london" data-wave="1" data-faction="MAC"');
        expect(html).toContain('<td class="faction-mac font-bold">1</td>');
    });
});
