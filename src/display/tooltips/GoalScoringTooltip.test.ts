import { describe, it, expect } from "vitest";
import { renderGoalScoringTooltip, createGoalScoringTooltipResolver } from "./GoalScoringTooltip.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteState } from "../../sites/Site.js";
import type { WaveState } from "../../sites/Wave.js";

const siteConfig: SiteConfig = {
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
        end: 1_780_317_000_000,
        activeDurationMinutes: 30,
        shards: [],
    },
};

describe("renderGoalScoringTooltip", () => {
    it("renders scored and unscored target portal counts", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 2,
                    scoring: {
                        goalsBreakdown: { ENL: [{ portalId: 101, scoredCount: 2, unscoredCount: 1 }] },
                    },
                },
            ],
        };

        const html = renderGoalScoringTooltip({
            siteConfig,
            waveState,
            faction: "ENL",
            portals: { 101: { title: "Big Ben", latE6: 0, lngE6: 0 } },
            goalRules: [{ label: "Target Goal", points: 5 }],
        });
        expect(html).toContain("Target Portal (5pt)");
        expect(html).toContain("Big Ben");
        expect(html).toContain("2 (1)");
    });

    it("escapes quotes, ampersands, and angle brackets in portal names", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 1,
                    scoring: {
                        goalsBreakdown: { ENL: [{ portalId: 102, scoredCount: 1 }] },
                    },
                },
            ],
        };

        const html = renderGoalScoringTooltip({
            siteConfig,
            waveState,
            faction: "ENL",
            portals: { 102: { title: `St. Mary's "Old" Hall & <Park>`, latE6: 0, lngE6: 0 } },
        });
        expect(html).toContain('title="St. Mary&#39;s &quot;Old&quot; Hall &amp; &lt;Park&gt;"');
        expect(html).toContain(">St. Mary&#39;s &quot;Old&quot; Hall &amp; &lt;Park&gt;</td>");
        expect(html).not.toContain("<Park>");
    });
});

describe("createGoalScoringTooltipResolver", () => {
    const mockRegistry = {
        blueprints: { goalScoringRules: { goal_rule: { label: "Target Goal", points: 5 } } },
        getSiteConfig: (siteId: string) => (siteId === "site-1" ? siteConfig : undefined),
        getSeasonEvent: (siteId: string) =>
            siteId === "site-1"
                ? { eventType: "SKIRMISH", mechanics: { shards: { jumpGroupSize: 2, scoring: { goalRules: ["goal_rule"] } } } }
                : undefined,
    } as unknown as ConfigRegistry;

    const siteState: SiteState = {
        metadata: { siteId: "site-1", seasonId: "season-1", lastUpdated: 0 },
        telemetry: { portals: { 101: { title: "Big Ben", latE6: 0, lngE6: 0 } } },
        analysis: {
            waves: {
                1: {
                    shardJumpWindows: [
                        {
                            windowNumber: 1,
                            scheduledStart: 1_780_315_200_000,
                            actualEnd: 1_780_315_200_000,
                            actionCount: 2,
                            scoring: {
                                goalsBreakdown: { ENL: [{ portalId: 101, scoredCount: 2, unscoredCount: 1 }] },
                            },
                        },
                        {
                            windowNumber: 2,
                            scheduledStart: 1_780_315_500_000,
                            actualEnd: 1_780_315_500_000,
                            actionCount: 1,
                            scoring: {
                                goalsBreakdown: { ENL: [] },
                            },
                        },
                    ],
                },
            },
        },
    };

    it("extracts goal rules, jumpGroupSize, and portals to resolve goal scoring HTML", async () => {
        const resolve = createGoalScoringTooltipResolver(mockRegistry, (id) => Promise.resolve(id === "site-1" ? siteState : undefined));
        const trigger = { dataset: { siteId: "site-1", wave: "1", faction: "ENL" } } as unknown as HTMLElement;

        const html = await resolve(trigger);
        expect(html).toContain("Target Portal (5pt)");
        expect(html).toContain("Big Ben");
        expect(html).toContain("J1-2");
    });

    it("returns undefined when faction or state is missing", async () => {
        const resolve = createGoalScoringTooltipResolver(mockRegistry, (id) => (id === "site-1" ? siteState : undefined));

        expect(await resolve({ dataset: { siteId: "site-1", wave: "1" } } as unknown as HTMLElement)).toBeUndefined();
        expect(await resolve({ dataset: { siteId: "missing", wave: "1", faction: "ENL" } } as unknown as HTMLElement)).toBeUndefined();
    });
});
