import { describe, it, expect } from "vitest";
import { renderLinkScoringTooltip, createLinkScoringTooltipResolver } from "./LinkScoringTooltip.js";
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

describe("renderLinkScoringTooltip", () => {
    it("renders rule breakdown and mismatched jumps row", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 3,
                    scoring: {
                        jumpsBreakdown: { RES: { jump_any_1p: 2 } },
                        mismatchedJumps: { RES: 1, ENL: 0 },
                    },
                },
            ],
        };

        const html = renderLinkScoringTooltip({
            siteConfig,
            waveState,
            faction: "RES",
            linkRules: { jump_any_1p: { label: "Jump", points: 1 } },
        });
        expect(html).toContain("Jump (1pt)");
        expect(html).toContain("2 pts");
        expect(html).toContain("Mismatched Jumps");
        expect(html).toContain('class="tooltip-mismatch"');
    });

    it("renders No links scored when linkRules is empty", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 3,
                    jumps: { RES: 2, ENL: 0 },
                },
            ],
        };

        const html = renderLinkScoringTooltip({
            siteConfig,
            waveState,
            faction: "RES",
            linkRules: {},
        });
        expect(html).toContain("<th>Rule</th>");
        expect(html).toContain("<th>Points</th>");
        expect(html).toContain("No links scored");
    });

    it("escapes HTML characters in rule labels", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 2,
                    scoring: {
                        jumpsBreakdown: {
                            RES: { investigation_jump_500: 1, anomaly_zone_arrival_499_5: 1 },
                        },
                    },
                },
            ],
        };

        const html = renderLinkScoringTooltip({
            siteConfig,
            waveState,
            faction: "RES",
            linkRules: {
                investigation_jump_500: { label: "Jump (<500m)", points: 5 },
                anomaly_zone_arrival_499_5: { label: "Jump > 499.5m to Zone Portal", points: 1 },
            },
        });
        expect(html).toContain("Jump (&lt;500m) (5pt)");
        expect(html).toContain("Jump &gt; 499.5m to Zone Portal (1pt)");
        expect(html).not.toContain("Jump (<500m)");
    });
});

describe("createLinkScoringTooltipResolver", () => {
    const mockRegistry = {
        blueprints: { linkScoringRules: { jump_any_1p: { label: "Jump", points: 1 } } },
        getSiteConfig: (siteId: string) => (siteId === "site-1" ? siteConfig : undefined),
        getSeasonEvent: (siteId: string) =>
            siteId === "site-1"
                ? { eventType: "SKIRMISH", mechanics: { shards: { jumpGroupSize: 2, scoring: { linkRules: ["jump_any_1p"] } } } }
                : undefined,
    } as unknown as ConfigRegistry;

    const siteState: SiteState = {
        metadata: { siteId: "site-1", seasonId: "season-1", lastUpdated: 0 },
        analysis: {
            waves: {
                1: {
                    shardJumpWindows: [
                        {
                            windowNumber: 1,
                            scheduledStart: 1_780_315_200_000,
                            actualEnd: 1_780_315_200_000,
                            actionCount: 3,
                            scoring: {
                                jumpsBreakdown: { RES: { jump_any_1p: 2 } },
                            },
                        },
                        {
                            windowNumber: 2,
                            scheduledStart: 1_780_315_500_000,
                            actualEnd: 1_780_315_500_000,
                            actionCount: 1,
                            scoring: {
                                jumpsBreakdown: { RES: { jump_any_1p: 1 } },
                            },
                        },
                    ],
                },
            },
        },
    };

    it("extracts link rules and jumpGroupSize to resolve link scoring HTML", async () => {
        const resolve = createLinkScoringTooltipResolver(mockRegistry, (id) => Promise.resolve(id === "site-1" ? siteState : undefined));
        const trigger = { dataset: { siteId: "site-1", wave: "1", faction: "RES" } } as unknown as HTMLElement;

        const html = await resolve(trigger);
        expect(html).toContain("Jump (1pt)");
        expect(html).toContain("3 pts");
        expect(html).toContain("J1-2");
    });

    it("returns undefined when faction or wave state is missing", async () => {
        const resolve = createLinkScoringTooltipResolver(mockRegistry, (id) => (id === "site-1" ? siteState : undefined));

        expect(await resolve({ dataset: { siteId: "site-1", wave: "1" } } as unknown as HTMLElement)).toBeUndefined();
        expect(await resolve({ dataset: { siteId: "site-1", wave: "99", faction: "RES" } } as unknown as HTMLElement)).toBeUndefined();
    });
});
