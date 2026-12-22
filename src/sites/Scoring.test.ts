import { describe, it, expect } from "vitest";
import { getSiteScore, sumFactionTotals } from "./Scoring.js";
import type { SiteState } from "./Site.js";

describe("sumFactionTotals", () => {
    it("returns zeroed RES and ENL without MAC when items are empty, undefined, or zero", () => {
        expect(sumFactionTotals([])).toEqual({ RES: 0, ENL: 0 });
        expect(sumFactionTotals([undefined, { RES: 0, ENL: 0 }])).toEqual({ RES: 0, ENL: 0 });
    });

    it("sums RES and ENL to 1 decimal place without float drift and omits zero MAC", () => {
        expect(
            sumFactionTotals([
                { RES: 0.7, ENL: 1, MAC: 0 },
                { RES: 0.7, ENL: 0 },
                { RES: 0.7, ENL: 0.5 },
            ]),
        ).toEqual({ RES: 2.1, ENL: 1.5 });
    });

    it("includes MAC only when its rounded total is greater than zero", () => {
        expect(
            sumFactionTotals([
                { RES: 2, ENL: 3, MAC: 1 },
                { RES: 1, ENL: 0, MAC: 2 },
            ]),
        ).toEqual({ RES: 3, ENL: 3, MAC: 3 });

        expect(
            sumFactionTotals([
                { RES: 1, ENL: 2, MAC: 0.04 },
            ]),
        ).toEqual({ RES: 1, ENL: 2 });
    });
});

const createState = (analysis?: SiteState["analysis"]): SiteState => ({
    metadata: { siteId: "site-london", seasonId: "season-1", lastUpdated: 0 },
    ...(analysis && { analysis }),
});

describe("getSiteScore", () => {

    it("returns undefined when siteState, analysis, or scores is absent (including unscored jumps)", () => {
        expect(getSiteScore(undefined)).toBeUndefined();
        expect(getSiteScore(createState())).toBeUndefined();
        expect(
            getSiteScore(
                createState({
                    waves: {},
                    statistics: { telemetry: { shards: { moving: 2, nonMoving: 0 }, links: 3, paths: 2, jumps: { RES: 2, ENL: 1 } } },
                }),
            ),
        ).toBeUndefined();
    });

    it("prefers scores.season when both season and raw exist", () => {
        const state = createState({
            waves: {},
            scores: {
                raw: { RES: 12, ENL: 8 },
                season: { RES: 60, ENL: 40 },
            },
        });
        expect(getSiteScore(state)).toEqual({ RES: 60, ENL: 40 });
    });

    it("falls back to scores.raw including 0-0 and MAC", () => {
        expect(
            getSiteScore(createState({ waves: {}, scores: { raw: { RES: 0, ENL: 0 } } })),
        ).toEqual({ RES: 0, ENL: 0 });
        expect(
            getSiteScore(createState({ waves: {}, scores: { raw: { RES: 5, ENL: 3, MAC: 2 } } })),
        ).toEqual({ RES: 5, ENL: 3, MAC: 2 });
    });
});
