import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteAnalysis } from "../../sites/Site.js";
import { isWaveObserved } from "../../sites/Wave.js";
import { createJumpsTooltipResolver } from "../tooltips/JumpsTooltip.js";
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

/**
 * Creates the tooltip resolver owned by `SiteJumpsTable` (`jumps`).
 */
export const createSiteJumpsTooltipResolvers = (
    configRegistry: ConfigRegistry,
    getSiteState: SiteStateLookup,
): TooltipResolverMap => ({
    jumps: createJumpsTooltipResolver(configRegistry, getSiteState),
});

/**
 * Renders the physical jumps summary table for an unscored site.
 */
export const renderSiteJumpsTable = (
    siteConfig: SiteConfig,
    analysis: SiteAnalysis,
): string => {
    const waves = siteConfig.timeline?.shards ?? [];
    const siteId = siteConfig.geocode.id;
    const hasMachina = (analysis.statistics?.telemetry.jumps?.MAC ?? 0) > 0
        || waves.some((wave) => (analysis.waves[wave.waveNumber]?.statistics?.telemetry.jumps?.MAC ?? 0) > 0);
    const factions = getTableFactions(hasMachina);

    if (waves.length === 1) {
        const firstWave = waves[0];
        const waveState = firstWave ? analysis.waves[firstWave.waveNumber] : undefined;
        if (!firstWave || !isWaveObserved(waveState)) return "";

        return renderSingleWaveTable(
            siteId,
            firstWave.waveNumber,
            "Total Jumps",
            factions,
            waveState?.statistics?.telemetry.jumps ?? {},
            "jumps",
        );
    }

    const rowHtmlParts: string[] = [];
    for (const wave of waves) {
        const waveState = analysis.waves[wave.waveNumber];
        if (!isWaveObserved(waveState)) continue;

        const jumpCells = renderFactionCells(factions, waveState?.statistics?.telemetry.jumps, {
            tooltip: { tooltipType: "jumps", siteId, waveNumber: wave.waveNumber },
        });
        rowHtmlParts.push(`
            <tr>
                ${renderTableBodyCell(wave.waveNumber, { tooltip: { tooltipType: "wave", siteId, waveNumber: wave.waveNumber } })}${jumpCells}
            </tr>`);
    }

    if (rowHtmlParts.length === 0) return "";

    const bodyHtml = `
        <tbody>
            ${rowHtmlParts.join("")}
        </tbody>`;
    const footerHtml = `
        <tfoot>
            ${renderFooterDivider(1, factions)}${renderFooterTotalRow("Total Jumps", 1, factions, analysis.statistics?.telemetry.jumps ?? {})}
        </tfoot>`;

    return renderSummaryTableFrame("multi-wave", bodyHtml, footerHtml, factions);
};
