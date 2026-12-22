import type { FactionId } from "../../common/Alignment.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import { createFactionPoints, type SiteScores } from "../../sites/Scoring.js";
import type { SiteAnalysis } from "../../sites/Site.js";
import { isWaveObserved, type WaveState } from "../../sites/Wave.js";
import type { ShardScoringConfig } from "../../types/config/Manifest.js";
import { createGoalScoringTooltipResolver } from "../tooltips/GoalScoringTooltip.js";
import { createLinkScoringTooltipResolver } from "../tooltips/LinkScoringTooltip.js";
import type { SiteStateLookup, TooltipResolverMap } from "../tooltips/TooltipHost.js";
import {
    getTableFactions,
    renderFactionCells,
    renderFooterDivider,
    renderFooterTotalRow,
    renderSingleWaveTable,
    renderSummaryTableFrame,
    renderTableBodyCell,
} from "./SiteTableTemplates.js";

const buildWaveGroupLookup = (wavePointAggregation?: number[][]): Map<number, number> => {
    const groupByWave = new Map<number, number>();
    if (!wavePointAggregation || wavePointAggregation.length <= 1) return groupByWave;

    for (const [groupIndex, group] of wavePointAggregation.entries()) {
        for (const waveNumber of group) {
            groupByWave.set(waveNumber, groupIndex);
        }
    }
    return groupByWave;
};

const renderScoringFooter = (
    hasGoals: boolean,
    scores: SiteScores | undefined,
    factions: readonly FactionId[],
): string => {
    const columnSpan = hasGoals ? 1 + factions.length * 2 : 1;
    const rawTotals = scores?.raw ?? createFactionPoints();
    const seasonRow = scores?.season
        ? renderFooterTotalRow("Season Points", columnSpan, factions, { ...scores.season, MAC: "-" })
        : "";

    return `
        <tfoot>
            ${renderFooterDivider(columnSpan, factions)}${renderFooterTotalRow("Score", columnSpan, factions, rawTotals)}${seasonRow}
        </tfoot>`;
};

const renderScoredWaveRow = (
    waveNumber: number,
    waveState: WaveState,
    siteId: string,
    hasGoals: boolean,
    factions: readonly FactionId[],
    scores: SiteScores | undefined,
    hasGroupDivider: boolean,
): string => {
    const rowClassAttribute = hasGroupDivider ? ' class="scoring-group-divider"' : "";
    const contributorClass = (faction: FactionId): string =>
        scores?.contributingWaves?.[faction]?.includes(waveNumber)
            ? `scoring-contributor-${faction.toLowerCase()}`
            : "";

    const goalsCells = hasGoals
        ? renderFactionCells(factions, waveState.points?.goals, {
            tooltip: { tooltipType: "goals", siteId, waveNumber },
        })
        : "";
    const linksCells = renderFactionCells(factions, waveState.points?.jumps, {
        cellClass: hasGoals ? undefined : contributorClass,
        tooltip: { tooltipType: "links", siteId, waveNumber },
    });
    const pointsCells = hasGoals
        ? renderFactionCells(factions, waveState.points?.total, { cellClass: contributorClass })
        : "";

    return `
            <tr${rowClassAttribute}>
                ${renderTableBodyCell(waveNumber, { tooltip: { tooltipType: "wave", siteId, waveNumber } })}${goalsCells}${linksCells}${pointsCells}
            </tr>`;
};

/**
 * Creates the tooltip resolvers owned by `SiteScoresTable` (`goals` and `links`).
 */
export const createSiteScoresTooltipResolvers = (
    configRegistry: ConfigRegistry,
    getSiteState: SiteStateLookup,
): TooltipResolverMap => ({
    goals: createGoalScoringTooltipResolver(configRegistry, getSiteState),
    links: createLinkScoringTooltipResolver(configRegistry, getSiteState),
});

/**
 * Renders the scoring summary table for a scored site across compact single-wave,
 * multi-wave, goal-enabled, and ratio-scaled Season Points layouts.
 */
export const renderSiteScoresTable = (
    siteConfig: SiteConfig,
    analysis: SiteAnalysis,
    scoring?: ShardScoringConfig,
): string => {
    const { scores } = analysis;
    const waves = siteConfig.timeline?.shards ?? [];
    const siteId = siteConfig.geocode.id;
    const hasGoals = (siteConfig.timeline.targets?.length ?? 0) > 0;
    const hasMachina = (scores?.raw.MAC ?? 0) > 0
        || waves.some((wave) => {
            const points = analysis.waves[wave.waveNumber]?.points;
            return (points?.total.MAC ?? 0) > 0 || (points?.jumps?.MAC ?? 0) > 0 || (points?.goals?.MAC ?? 0) > 0;
        });
    const factions = getTableFactions(hasMachina);
    const isCompactSingleWave = waves.length === 1 && !hasGoals && !scores?.season;

    if (isCompactSingleWave) {
        const firstWave = waves[0];
        const waveState = firstWave ? analysis.waves[firstWave.waveNumber] : undefined;
        if (!firstWave || !isWaveObserved(waveState)) return "";

        return renderSingleWaveTable(
            siteId,
            firstWave.waveNumber,
            "Score",
            factions,
            waveState?.points?.jumps ?? {},
            "links",
        );
    }

    const groupByWave = buildWaveGroupLookup(scoring?.wavePointAggregation);
    const rowHtmlParts: string[] = [];
    let previousGroupIndex: number | undefined;

    for (const wave of waves) {
        const waveState = analysis.waves[wave.waveNumber];
        if (!waveState || !isWaveObserved(waveState)) continue;

        const currentGroupIndex = groupByWave.get(wave.waveNumber);
        const hasGroupDivider = previousGroupIndex !== undefined
            && currentGroupIndex !== undefined
            && currentGroupIndex !== previousGroupIndex;
        if (currentGroupIndex !== undefined) {
            previousGroupIndex = currentGroupIndex;
        }

        rowHtmlParts.push(renderScoredWaveRow(wave.waveNumber, waveState, siteId, hasGoals, factions, scores, hasGroupDivider));
    }

    if (rowHtmlParts.length === 0) return "";

    const bodyHtml = `
        <tbody>
            ${rowHtmlParts.join("")}
        </tbody>`;
    return renderSummaryTableFrame(
        hasGoals ? "multi-wave-goals" : "multi-wave",
        bodyHtml,
        renderScoringFooter(hasGoals, scores, factions),
        factions,
    );
};
