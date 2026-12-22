import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { SiteState } from "../../sites/Site.js";
import { isWaveObserved } from "../../sites/Wave.js";
import type { ShardScoringConfig } from "../../types/config/Manifest.js";
import type { SiteStateLookup, TooltipResolverMap } from "../tooltips/TooltipHost.js";
import { createWaveTooltipResolver } from "../tooltips/WaveTooltip.js";
import { createSiteJumpsTooltipResolvers, renderSiteJumpsTable } from "./SiteJumpsTable.js";
import { createSiteScoresTooltipResolvers, renderSiteScoresTable } from "./SiteScoresTable.js";

/**
 * Creates the combined tooltip resolver map (`wave`, `goals`, `links`, `jumps`)
 * for `SiteSummaryTable` consumers.
 */
export const createSiteSummaryTooltipResolvers = (
    configRegistry: ConfigRegistry,
    getSiteState: SiteStateLookup,
): TooltipResolverMap => ({
    wave: createWaveTooltipResolver(configRegistry, getSiteState),
    ...createSiteScoresTooltipResolvers(configRegistry, getSiteState),
    ...createSiteJumpsTooltipResolvers(configRegistry, getSiteState),
});

/**
 * Renders the summary table HTML for a site, dispatching scored events to `SiteScoresTable`
 * and unscored events to `SiteJumpsTable`.
 * Returns an empty string when analysis is absent or no waves have observed jump windows or telemetry.
 */
export const renderSiteSummaryTable = (
    siteConfig: SiteConfig,
    siteState?: SiteState,
    scoring?: ShardScoringConfig,
): string => {
    const analysis = siteState?.analysis;
    const waves = siteConfig.timeline?.shards ?? [];
    if (!analysis || waves.length === 0) return "";
    if (waves.every((wave) => !isWaveObserved(analysis.waves[wave.waveNumber]))) return "";

    const isScored = analysis.scores !== undefined
        || analysis.statistics?.scoring !== undefined
        || (scoring?.linkRules?.length ?? 0) > 0
        || (scoring?.goalRules?.length ?? 0) > 0;

    return isScored
        ? renderSiteScoresTable(siteConfig, analysis, scoring)
        : renderSiteJumpsTable(siteConfig, analysis);
};
