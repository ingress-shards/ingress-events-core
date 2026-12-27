import { describe, it, expect } from "vitest";
import { renderWaveTooltip, createWaveTooltipResolver } from "./WaveTooltip.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteState } from "../../sites/Site.js";
import type { WaveState } from "../../sites/Wave.js";

const createSiteConfig = (waveCount = 2, hasTargets = false): SiteConfig => ({
    seasonId: "season-1",
    geocode: {
        id: "site-1",
        name: "London",
        eventType: "SKIRMISH",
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
            return {
                waveNumber,
                start,
                end: start + 1_800_000,
                expectedShards: 5,
            };
        }),
        ...(hasTargets && {
            targets: [{ waveNumber: 1, start: 1_780_315_200_000, end: 1_780_317_000_000 }],
        }),
    },
});

describe("renderWaveTooltip", () => {
    it("renders wave summary, jump counts, and extended duration warning for multi-wave sites", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                { windowNumber: 1, scheduledStart: 1_780_315_200_000, actualEnd: 1_780_315_275_000, actionCount: 6 },
                { windowNumber: 2, scheduledStart: 1_780_315_500_000, actualEnd: 1_780_315_525_000, actionCount: 3 },
                { windowNumber: 3, scheduledStart: 1_780_315_800_000, actualEnd: 1_780_315_800_000, actionCount: 0 },
            ],
            statistics: { telemetry: { shards: { moving: 5, nonMoving: 0 }, links: 4, paths: 2, targets: 0 } },
        };

        const html = renderWaveTooltip({ siteConfig: createSiteConfig(), waveNum: 1, waveState });
        expect(html).toContain("<strong>Wave 1 Summary</strong>");
        expect(html).toContain("Shards: 5");
        expect(html).toContain("<th>Duration</th>");
        expect(html).toContain('<td class="tooltip-mismatch">1m 15s</td>');
        expect(html).toContain("<td>25s</td>");
        expect(html).toContain("<td>-</td>");
    });

    it("renders Jump Summary heading for single-wave sites", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                { windowNumber: 1, scheduledStart: 1_780_315_200_000, actualEnd: 1_780_315_210_000, actionCount: 3 },
            ],
            statistics: { telemetry: { shards: { moving: 3, nonMoving: 0 }, links: 2, paths: 1, targets: 0 } },
        };

        const html = renderWaveTooltip({ siteConfig: createSiteConfig(1), waveNum: 1, waveState });
        expect(html).toContain("<strong>Jump Summary</strong>");
        expect(html).not.toContain("Wave 1 Summary");
        expect(html).toContain("<th>Duration</th>");
        expect(html).toContain("<td>10s</td>");
    });

    it("omits Duration column when grouped by jumpGroupSize", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                { windowNumber: 1, scheduledStart: 1_780_315_200_000, actualEnd: 1_780_315_275_000, actionCount: 6 },
                { windowNumber: 2, scheduledStart: 1_780_315_500_000, actualEnd: 1_780_315_525_000, actionCount: 4 },
            ],
            statistics: { telemetry: { shards: { moving: 4, nonMoving: 0 }, links: 4, paths: 2, targets: 0 } },
        };

        const html = renderWaveTooltip({ siteConfig: createSiteConfig(), waveNum: 1, waveState, jumpGroupSize: 2 });
        expect(html).toContain("J1-2");
        expect(html).not.toContain("<th>Duration</th>");
    });

    it("renders empty-state row instead of empty tbody for pre-Jump-1 waves with no jump windows", () => {
        const waveState: WaveState = {
            shardJumpWindows: [],
            statistics: { telemetry: { shards: { moving: 0, nonMoving: 0 }, links: 0, paths: 0, targets: 8 } },
        };

        const html = renderWaveTooltip({ siteConfig: createSiteConfig(2, true), waveNum: 1, waveState });
        expect(html).toContain("<strong>Wave 1 Summary</strong>");
        expect(html).toContain("Shards: 0 / Targets: 8");
        expect(html).not.toContain("<th>Duration</th>");
        expect(html).toContain('<tr><td colspan="2">No jumps recorded</td></tr>');
        expect(html).not.toMatch(/<tbody\b[^>]*>\s*<\/tbody>/i);
    });
});

describe("createWaveTooltipResolver", () => {
    const siteConfig = createSiteConfig();
    const mockRegistry = {
        getSiteConfig: (siteId: string) => (siteId === "site-1" ? siteConfig : undefined),
        getSeasonEvent: (siteId: string) =>
            siteId === "site-1"
                ? { eventType: "SKIRMISH", mechanics: { shards: { jumpGroupSize: 2, scoring: {} } } }
                : undefined,
    } as unknown as ConfigRegistry;

    const siteState: SiteState = {
        metadata: { siteId: "site-1", seasonId: "season-1", lastUpdated: 0 },
        analysis: {
            waves: {
                1: {
                    shardJumpWindows: [
                        { windowNumber: 1, scheduledStart: 1_780_315_200_000, actualEnd: 1_780_315_210_000, actionCount: 2 },
                        { windowNumber: 2, scheduledStart: 1_780_315_500_000, actualEnd: 1_780_315_510_000, actionCount: 3 },
                    ],
                    statistics: { telemetry: { shards: { moving: 3, nonMoving: 0 }, links: 1, paths: 1, targets: 0 } },
                },
            },
        },
    };

    it("resolves rendered wave tooltip HTML for matching site and wave using event jumpGroupSize", async () => {
        const resolve = createWaveTooltipResolver(mockRegistry, (id) => Promise.resolve(id === "site-1" ? siteState : undefined));
        const trigger = { dataset: { siteId: "site-1", wave: "1" } } as unknown as HTMLElement;

        const html = await resolve(trigger);
        expect(html).toContain("Wave 1 Summary");
        expect(html).toContain("Shards: 3");
        expect(html).toContain("J1-2");
    });

    it("returns undefined when dataset, config, or wave state is missing", async () => {
        const resolve = createWaveTooltipResolver(mockRegistry, (id) => (id === "site-1" ? siteState : undefined));

        expect(await resolve({ dataset: { siteId: "site-1", wave: "bad" } } as unknown as HTMLElement)).toBeUndefined();
        expect(await resolve({ dataset: { siteId: "unknown", wave: "1" } } as unknown as HTMLElement)).toBeUndefined();
        expect(await resolve({ dataset: { siteId: "site-1", wave: "9" } } as unknown as HTMLElement)).toBeUndefined();
    });
});
