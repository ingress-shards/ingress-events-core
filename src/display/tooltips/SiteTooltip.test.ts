import { describe, it, expect } from "vitest";
import { createSiteTooltipResolver, renderSiteTooltip } from "./SiteTooltip.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteState } from "../../sites/Site.js";

const startTimeMs = 1_780_315_200_000;

const createSiteConfig = (activeDurationMinutes = 180, totalEndMinutes = activeDurationMinutes): SiteConfig => ({
    seasonId: "season-1",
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
        start: startTimeMs,
        preEventCutoff: startTimeMs - 2 * 60 * 60_000,
        end: startTimeMs + totalEndMinutes * 60_000,
        activeDurationMinutes,
        shards: [],
    },
});

describe("renderSiteTooltip", () => {
    it("renders upcoming site tooltip with flag and countdown", () => {
        const html = renderSiteTooltip({
            siteConfig: createSiteConfig(),
            eventTypeLabel: "Anomaly",
            nowMs: startTimeMs - 2 * 60 * 60_000,
        });
        expect(html).toContain('<span class="fi fi-gb"></span><strong>London</strong>');
        expect(html).toContain("(2 hours)");
        expect(html).toContain("Type: Anomaly");
    });

    it("renders active site banner and scores", () => {
        const siteState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: { portals: { 1: { title: "P1", latE6: 0, lngE6: 0 } } },
            analysis: {
                waves: {},
                scores: { raw: { RES: 12, ENL: 8 }, season: { RES: 60, ENL: 40 } },
            },
        };
        const html = renderSiteTooltip({
            siteConfig: createSiteConfig(),
            eventTypeLabel: "Anomaly",
            siteState,
            nowMs: startTimeMs + 60 * 60_000,
        });
        expect(html).toContain("<strong>Site Active</strong> - 2 hours remaining<hr />");
        expect(html).toContain("RES: 60");
        expect(html).toContain("ENL: 40");
    });

    it("renders explicit Jumps line for unscored sites and suppresses compiling-telemetry grace banner", () => {
        const unscoredState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: { portals: { 1: { title: "P1", latE6: 0, lngE6: 0 } } },
            analysis: {
                waves: {},
                statistics: {
                    telemetry: { shards: { moving: 3, nonMoving: 0 }, links: 4, paths: 3, jumps: { RES: 3, ENL: 1 } },
                },
            },
        };
        const html = renderSiteTooltip({
            siteConfig: createSiteConfig(60),
            eventTypeLabel: "Anomaly",
            siteState: unscoredState,
            nowMs: startTimeMs + 90 * 60_000,
        });
        expect(html).toContain("Jumps: ");
        expect(html).toContain("RES: 3");
        expect(html).toContain("ENL: 1");
        expect(html).not.toContain("compiling XM telemetry");
    });

    it("renders no-data notice after event when telemetry is absent", () => {
        const html = renderSiteTooltip({
            siteConfig: createSiteConfig(60),
            eventTypeLabel: "Anomaly",
            nowMs: startTimeMs + 48 * 60 * 60_000,
        });
        expect(html).toContain("<em>No data available</em>");
    });

    it("does not render Site Active during stationary post-jump window before despawn", () => {
        const siteState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: { portals: { 1: { title: "P1", latE6: 0, lngE6: 0 } } },
            analysis: {
                waves: {
                    1: { points: { total: { RES: 10, ENL: 5 } }, shardJumpWindows: [{ windowNumber: 1, scheduledStart: 1, actualEnd: 2, actionCount: 1 }] },
                },
                scores: { raw: { RES: 10, ENL: 5 } },
            },
        };
        const html = renderSiteTooltip({
            siteConfig: createSiteConfig(170, 420),
            eventTypeLabel: "Shard Storm",
            siteState,
            nowMs: startTimeMs + 190 * 60_000,
        });
        expect(html).not.toContain("Site Active");
        expect(html).toContain("RES: 10");
        expect(html).toContain("ENL: 5");
        expect(html).not.toContain("MAC:");
    });

    it("renders MAC only when positive for both scored and unscored sites", () => {
        const scoredMacState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: { portals: { 1: { title: "P1", latE6: 0, lngE6: 0 } } },
            analysis: {
                waves: {},
                scores: { raw: { RES: 4, ENL: 2, MAC: 3 } },
            },
        };
        const scoredHtml = renderSiteTooltip({
            siteConfig: createSiteConfig(60),
            eventTypeLabel: "Anomaly",
            siteState: scoredMacState,
            nowMs: startTimeMs + 90 * 60_000,
        });
        expect(scoredHtml).toContain("MAC: 3");

        const unscoredMacState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: { portals: { 1: { title: "P1", latE6: 0, lngE6: 0 } } },
            analysis: {
                waves: {},
                statistics: {
                    telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 3, paths: 2, jumps: { RES: 1, ENL: 1, MAC: 2 } },
                },
            },
        };
        const unscoredHtml = renderSiteTooltip({
            siteConfig: createSiteConfig(60),
            eventTypeLabel: "Anomaly",
            siteState: unscoredMacState,
            nowMs: startTimeMs + 90 * 60_000,
        });
        expect(unscoredHtml).toContain("Jumps: ");
        expect(unscoredHtml).toContain("MAC: 2");
    });
});

describe("createSiteTooltipResolver", () => {
    const siteConfig = createSiteConfig();
    const mockRegistry = {
        blueprints: { events: { ANOMALY: { label: "Anomaly" } } },
        getSiteConfig: (siteId: string) => (siteId === "site-london" ? siteConfig : undefined),
        getSeasonEvent: () => undefined,
    } as unknown as ConfigRegistry;

    it("resolves upcoming site tooltip when siteState is absent", async () => {
        const resolve = createSiteTooltipResolver(mockRegistry, () => undefined);
        const trigger = { dataset: { siteId: "site-london" } } as unknown as HTMLElement;

        const html = await resolve(trigger);
        expect(html).toContain("<strong>London</strong>");
        expect(html).toContain("Type: Anomaly");
    });

    it("resolves site tooltip with scores when telemetry and analysis exist", async () => {
        const siteState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: { portals: { 1: { title: "P1", latE6: 0, lngE6: 0 } } },
            analysis: {
                waves: {},
                scores: { raw: { RES: 12, ENL: 8 } },
            },
        };
        const resolve = createSiteTooltipResolver(mockRegistry, (id) => (id === "site-london" ? siteState : undefined));
        const trigger = { dataset: { siteId: "site-london" } } as unknown as HTMLElement;

        const html = await resolve(trigger);
        expect(html).toContain("RES: 12");
        expect(html).toContain("ENL: 8");
    });

    it("counts ornamented portals when scores and jumps are absent", async () => {
        const portalsTelemetry = {
            portals: {
                1: { title: "P1", latE6: 0, lngE6: 0, history: [{ timestamp: 1, type: "pre-event" as const, ornId: "ap1" }] },
                2: { title: "P2", latE6: 0, lngE6: 0 },
            },
        };
        const ornamentOnlyState: SiteState = {
            metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
            telemetry: portalsTelemetry,
        };
        const resolveOrnaments = createSiteTooltipResolver(mockRegistry, () => ornamentOnlyState);
        const ornamentHtml = await resolveOrnaments({ dataset: { siteId: "site-london" } } as unknown as HTMLElement);
        expect(ornamentHtml).toContain("1 Ornamented Portal</em>");
    });

    it("returns undefined for unknown siteId or missing dataset", async () => {
        const resolve = createSiteTooltipResolver(mockRegistry, () => undefined);
        expect(await resolve({ dataset: {} } as unknown as HTMLElement)).toBeUndefined();
        expect(await resolve({ dataset: { siteId: "unknown" } } as unknown as HTMLElement)).toBeUndefined();
    });
});
