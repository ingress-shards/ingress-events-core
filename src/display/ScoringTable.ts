import type { FactionId } from "../common/Alignment.js";
import { roundToDecimalPlaces } from "../common/Math.js";
import type { ShardWaveTimeline, SiteConfig } from "../config/SiteConfig.js";
import type { SiteAnalysis, SiteState } from "../sites/Site.js";
import type { ShardScoringConfig } from "../types/config/Manifest.js";

const FACTION_HEADERS = `
    <th class="faction-enl">ENL</th>
    <th class="faction-res">RES</th>`;

const formatPoints = (value: number): string => roundToDecimalPlaces(value, 1).toString();

const isJumpCountOnlyScoring = (scoring?: ShardScoringConfig): boolean =>
    scoring !== undefined
    && scoring.linkRules?.length === 1
    && scoring.linkRules[0] === "default_jump"
    && (scoring.goalRules?.length ?? 0) === 0
    && scoring.seasonPoints === undefined;

const renderCell = (
    value: number,
    faction: FactionId,
    type: "goals" | "links",
    waveNumber: number,
    siteId: string,
    extraClass = "",
): string => {
    const classAttribute = extraClass ? ` class="${extraClass}"` : "";
    const formattedValue = formatPoints(value);
    if (value <= 0) {
        return `<td${classAttribute}>${formattedValue}</td>`;
    }
    return `
        <td${classAttribute} data-tooltip-type="${type}" data-site-id="${siteId}" data-wave="${waveNumber}" data-faction="${faction}">
            <span class="scoring-clickable">${formattedValue}</span>
        </td>`;
};

const renderColGroup = (hasGoals: boolean): string => {
    const columnWidths = hasGoals ? [16, 14, 14, 14, 14, 14, 14] : [34, 33, 33];
    const cols = columnWidths.map((width, index) => {
        if (index === 0) return `<col style="width: ${width}%;" />`;
        const backgroundClass = index % 2 === 1 ? "faction-enl-bg" : "faction-res-bg";
        return `<col class="${backgroundClass}" style="width: ${width}%;" />`;
    }).join("");
    return `<colgroup>${cols}</colgroup>`;
};

const renderSingleWaveHeader = (): string => `
        <thead>
            <tr><th></th>${FACTION_HEADERS}
            </tr>
        </thead>`;

const renderMultiWaveHeader = (hasGoals: boolean): string => {
    if (!hasGoals) {
        return `
        <thead>
            <tr><th>Wave</th>${FACTION_HEADERS}
            </tr>
        </thead>`;
    }

    return `
        <thead>
            <tr>
                <th rowspan="2">Wave</th>
                <th colspan="2">Goal</th>
                <th colspan="2">Jumps</th>
                <th colspan="2">Points</th>
            </tr>
            <tr>${FACTION_HEADERS.repeat(3)}
            </tr>
        </thead>`;
};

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

const computeAggregatedFactionScore = (
    waves: ShardWaveTimeline[],
    analysis: SiteAnalysis,
    faction: "ENL" | "RES",
    wavePointAggregation?: number[][],
): number => {
    const contributing = analysis.seasonPointsResult?.contributingWaves?.[faction];
    if (contributing && contributing.length > 0) {
        let total = 0;
        for (const waveNumber of contributing) {
            total += analysis.waves[waveNumber]?.points?.total?.[faction] ?? 0;
        }
        return total;
    }

    if (wavePointAggregation && wavePointAggregation.length > 0) {
        let total = 0;
        for (const group of wavePointAggregation) {
            let groupMax = 0;
            for (const waveNumber of group) {
                const points = analysis.waves[waveNumber]?.points?.total?.[faction] ?? 0;
                if (points > groupMax) groupMax = points;
            }
            total += groupMax;
        }
        return total;
    }

    let sum = 0;
    for (const wave of waves) {
        sum += analysis.waves[wave.waveNumber]?.points?.total?.[faction] ?? 0;
    }
    return sum;
};

const renderTableFooter = (
    hasGoals: boolean,
    waves: ShardWaveTimeline[],
    scoring: ShardScoringConfig | undefined,
    analysis: SiteAnalysis,
    sumEnlightened: number,
    sumResistance: number,
): string => {
    const columnSpan = hasGoals ? 5 : 1;
    const dividerRow = `<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="${columnSpan + 2}"></td></tr>`;
    const seasonPointsResult = analysis.seasonPointsResult;

    if (seasonPointsResult) {
        const aggregatedEnlightened = computeAggregatedFactionScore(waves, analysis, "ENL", scoring?.wavePointAggregation);
        const aggregatedResistance = computeAggregatedFactionScore(waves, analysis, "RES", scoring?.wavePointAggregation);
        const seasonEnlightened = seasonPointsResult.points?.ENL ?? 0;
        const seasonResistance = seasonPointsResult.points?.RES ?? 0;

        return `
        <tfoot>
            ${dividerRow}
            <tr>
                <td colspan="${columnSpan}">Score</td>
                <td class="faction-enl font-bold">${formatPoints(aggregatedEnlightened)}</td>
                <td class="faction-res font-bold">${formatPoints(aggregatedResistance)}</td>
            </tr>
            <tr>
                <td colspan="${columnSpan}">Season Points</td>
                <td class="faction-enl font-bold">${formatPoints(seasonEnlightened)}</td>
                <td class="faction-res font-bold">${formatPoints(seasonResistance)}</td>
            </tr>
        </tfoot>`;
    }

    const totalLabel = isJumpCountOnlyScoring(scoring) ? "Total Jumps" : "Score";
    return `
        <tfoot>
            ${dividerRow}
            <tr>
                <td colspan="${columnSpan}">${totalLabel}</td>
                <td class="faction-enl font-bold">${formatPoints(sumEnlightened)}</td>
                <td class="faction-res font-bold">${formatPoints(sumResistance)}</td>
            </tr>
        </tfoot>`;
};

const renderSingleWaveBody = (
    wave: ShardWaveTimeline,
    analysis: SiteAnalysis,
    siteId: string,
    isJumpCountOnly: boolean,
): string => {
    const waveState = analysis.waves[wave.waveNumber];
    if (!waveState || waveState.shardJumpWindows.length === 0) return "";

    const linksEnlightened = waveState.points?.links?.ENL ?? 0;
    const linksResistance = waveState.points?.links?.RES ?? 0;
    const label = isJumpCountOnly ? "Total Jumps" : "Score";

    return `
        <tbody>
            <tr>
                <td class="font-bold" data-tooltip-type="wave" data-site-id="${siteId}" data-wave="${wave.waveNumber}">
                    <span class="scoring-clickable">${label}</span>
                </td>${renderCell(linksEnlightened, "ENL", "links", wave.waveNumber, siteId)}${renderCell(linksResistance, "RES", "links", wave.waveNumber, siteId)}
            </tr>
        </tbody>`;
};

const renderMultiWaveSections = (
    waves: ShardWaveTimeline[],
    scoring: ShardScoringConfig | undefined,
    analysis: SiteAnalysis,
    siteId: string,
    hasGoals: boolean,
): string => {
    const contributingEnlightened = analysis.seasonPointsResult?.contributingWaves?.ENL ?? [];
    const contributingResistance = analysis.seasonPointsResult?.contributingWaves?.RES ?? [];
    const groupByWave = buildWaveGroupLookup(scoring?.wavePointAggregation);

    const rowHtmlParts: string[] = [];
    let sumEnlightened = 0;
    let sumResistance = 0;
    let previousGroupIndex: number | undefined;

    for (const wave of waves) {
        const waveState = analysis.waves[wave.waveNumber];
        if (!waveState || waveState.shardJumpWindows.length === 0) continue;

        const currentGroupIndex = groupByWave.get(wave.waveNumber);
        const hasGroupDivider = previousGroupIndex !== undefined
            && currentGroupIndex !== undefined
            && currentGroupIndex !== previousGroupIndex;
        if (currentGroupIndex !== undefined) {
            previousGroupIndex = currentGroupIndex;
        }
        const rowClassAttribute = hasGroupDivider ? ' class="scoring-group-divider"' : "";

        const goalsEnlightened = waveState.points?.goals?.ENL ?? 0;
        const goalsResistance = waveState.points?.goals?.RES ?? 0;
        const linksEnlightened = waveState.points?.links?.ENL ?? 0;
        const linksResistance = waveState.points?.links?.RES ?? 0;
        const totalEnlightened = waveState.points?.total?.ENL ?? 0;
        const totalResistance = waveState.points?.total?.RES ?? 0;

        sumEnlightened += totalEnlightened;
        sumResistance += totalResistance;

        const enlightenedContributor = contributingEnlightened.includes(wave.waveNumber) ? "scoring-contributor-enl" : "";
        const resistanceContributor = contributingResistance.includes(wave.waveNumber) ? "scoring-contributor-res" : "";

        const goalsCells = hasGoals
            ? `${renderCell(goalsEnlightened, "ENL", "goals", wave.waveNumber, siteId)}${renderCell(goalsResistance, "RES", "goals", wave.waveNumber, siteId)}`
            : "";
        const linksCells = `${renderCell(linksEnlightened, "ENL", "links", wave.waveNumber, siteId, hasGoals ? "" : enlightenedContributor)}${renderCell(linksResistance, "RES", "links", wave.waveNumber, siteId, hasGoals ? "" : resistanceContributor)}`;
        const pointsCells = hasGoals
            ? `<td${enlightenedContributor ? ` class="${enlightenedContributor}"` : ""}>${formatPoints(totalEnlightened)}</td>
                <td${resistanceContributor ? ` class="${resistanceContributor}"` : ""}>${formatPoints(totalResistance)}</td>`
            : "";

        rowHtmlParts.push(`
            <tr${rowClassAttribute}>
                <td data-tooltip-type="wave" data-site-id="${siteId}" data-wave="${wave.waveNumber}">
                    <span class="scoring-clickable">${wave.waveNumber}</span>
                </td>${goalsCells}${linksCells}${pointsCells}
            </tr>`);
    }

    if (rowHtmlParts.length === 0) return "";

    return `
        <tbody>
            ${rowHtmlParts.join("")}
        </tbody>
        ${renderTableFooter(hasGoals, waves, scoring, analysis, sumEnlightened, sumResistance)}`;
};

/**
 * Renders the scoring table HTML for a site, adapting layout to single-wave,
 * multi-wave sum, jump-count-only, and ratio-based Season Points archetypes.
 * Returns an empty string when analysis is absent or no shard jump windows have been observed.
 */
export const renderScoringTable = (
    siteConfig: SiteConfig,
    siteState?: SiteState,
    scoring?: ShardScoringConfig,
): string => {
    const analysis = siteState?.analysis;
    const waves = siteConfig.timeline?.shards ?? [];
    if (!analysis || waves.length === 0) return "";

    const firstWave = waves[0];
    const firstWaveState = firstWave ? analysis.waves[firstWave.waveNumber] : undefined;
    if (!firstWaveState || firstWaveState.shardJumpWindows.length === 0) return "";

    const hasGoals = (siteConfig.timeline.targets?.length ?? 0) > 0;
    const isCompactSingleWave = waves.length === 1 && !hasGoals && !analysis.seasonPointsResult;

    if (isCompactSingleWave && firstWave) {
        const bodyHtml = renderSingleWaveBody(
            firstWave,
            analysis,
            siteConfig.geocode.id,
            isJumpCountOnlyScoring(scoring),
        );
        if (!bodyHtml) return "";

        return `
        <table class="scoring-table scoring-table-single-wave">
            ${renderColGroup(false)}
            ${renderSingleWaveHeader()}
            ${bodyHtml}
        </table>`;
    }

    const sectionsHtml = renderMultiWaveSections(waves, scoring, analysis, siteConfig.geocode.id, hasGoals);
    if (!sectionsHtml) return "";

    return `
        <table class="scoring-table">
            ${renderColGroup(hasGoals)}
            ${renderMultiWaveHeader(hasGoals)}
            ${sectionsHtml}
        </table>`;
};
