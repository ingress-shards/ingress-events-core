import { describe, it, expect } from "vitest";
import { createJumpsTooltipResolver, renderJumpsTooltip } from "./JumpsTooltip.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteState } from "../../sites/Site.js";
import type { WaveState } from "../../sites/Wave.js";

const siteConfig: SiteConfig = {
    seasonId: "season-1",
    geocode: {
        id: "site-1",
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
        end: 1_780_317_000_000,
        activeDurationMinutes: 30,
        shards: [],
    },
};

describe("renderJumpsTooltip", () => {
    it("renders per-group physical jump counts and total without points or mismatches", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 3,
                    jumps: { RES: 2, ENL: 0 },
                },
                {
                    windowNumber: 2,
                    scheduledStart: 1_780_315_800_000,
                    actualEnd: 1_780_315_800_000,
                    actionCount: 1,
                    jumps: { RES: 1, ENL: 0 },
                },
            ],
        };

        const html = renderJumpsTooltip({
            siteConfig,
            waveState,
            faction: "RES",
        });
        expect(html).toContain('class="tooltip tooltip-jumps faction-res"');
        expect(html).toContain("<th>Total</th>");
        expect(html).toContain("<td>Jumps</td>");
        expect(html).toContain("<td>2</td>");
        expect(html).toContain("<td>1</td>");
        expect(html).toContain('<td class="faction-res font-bold">3</td>');
        expect(html).not.toContain("Mismatched Jumps");
        expect(html).not.toContain("pts");
        expect(html).not.toContain("1pt");
    });

    it("renders No jumps recorded when faction has 0 jumps in wave", () => {
        const waveState: WaveState = {
            shardJumpWindows: [
                {
                    windowNumber: 1,
                    scheduledStart: 1_780_315_200_000,
                    actualEnd: 1_780_315_200_000,
                    actionCount: 2,
                    jumps: { RES: 2 },
                },
            ],
        };

        const html = renderJumpsTooltip({
            siteConfig,
            waveState,
            faction: "ENL",
        });
        expect(html).toContain("No jumps recorded");
        expect(html).not.toContain("<td>Jumps</td>");
    });
});

describe("createJumpsTooltipResolver", () => {
    const mockRegistry = {
        blueprints: { linkScoringRules: {} },
        getSiteConfig: (siteId: string) => (siteId === "site-1" ? siteConfig : undefined),
        getSeasonEvent: () => ({ eventType: "ANOMALY", mechanics: { shards: { shardMechanics: "6w_30m_3j", jumpGroupSize: 2 } } }),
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
                            actionCount: 2,
                            jumps: { ENL: 2 },
                        },
                        {
                            windowNumber: 2,
                            scheduledStart: 1_780_315_500_000,
                            actualEnd: 1_780_315_500_000,
                            actionCount: 1,
                            jumps: { ENL: 1 },
                        },
                    ],
                },
            },
        },
    };

    it("resolves grouped unscored jump breakdown", async () => {
        const resolve = createJumpsTooltipResolver(mockRegistry, (id) => (id === "site-1" ? siteState : undefined));
        const html = await resolve({ dataset: { siteId: "site-1", wave: "1", faction: "ENL" } } as unknown as HTMLElement);

        expect(html).toContain("J1-2");
        expect(html).toContain("<td>Jumps</td>");
        expect(html).toContain('<td class="faction-enl font-bold">3</td>');
        expect(html).not.toContain("pts");
    });

    it("returns undefined when faction or wave state is missing", async () => {
        const resolve = createJumpsTooltipResolver(mockRegistry, (id) => (id === "site-1" ? siteState : undefined));

        expect(await resolve({ dataset: { siteId: "site-1", wave: "1" } } as unknown as HTMLElement)).toBeUndefined();
        expect(await resolve({ dataset: { siteId: "site-1", wave: "99", faction: "ENL" } } as unknown as HTMLElement)).toBeUndefined();
    });
});
