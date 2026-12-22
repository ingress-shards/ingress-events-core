import { instant as nowInstant } from "temporal-polyfill/fns/Now";
import { formatDate, formatDuration, MS_PER_DAY, MS_PER_MINUTE } from "../../common/Date.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import { getSiteScore, type FactionCounts, type FactionPoints } from "../../sites/Scoring.js";
import type { SiteState } from "../../sites/Site.js";
import { ALIGNMENT_COLORS } from "../../visuals/Colors.js";
import { renderFlagIcon } from "../../visuals/templates/FlagIcon.js";
import { resolveSiteContext } from "./TooltipContext.js";
import type { SiteStateLookup, TooltipContentResolver } from "./TooltipHost.js";

export interface SiteTooltipOptions {
    siteConfig: SiteConfig;
    eventTypeLabel: string;
    siteState?: SiteState | undefined;
    nowMs?: number | undefined;
}

const renderFactionSummary = (totals: FactionCounts): string => {
    const resistance = totals.RES ?? 0;
    const enlightened = totals.ENL ?? 0;
    const machina = totals.MAC ?? 0;
    let html = `<span style="color:${ALIGNMENT_COLORS.RES}">RES: ${resistance} </span><span style="color:${ALIGNMENT_COLORS.ENL}">ENL: ${enlightened} </span>`;
    if (machina > 0) {
        html += `<span style="color:${ALIGNMENT_COLORS.MAC}">MAC: ${machina}</span>`;
    }
    return html;
};

const renderScoresSummary = (scores: FactionPoints): string => renderFactionSummary(scores);

const renderJumpsSummary = (jumps: FactionCounts): string => `Jumps: ${renderFactionSummary(jumps)}`;

const hasJumpCounts = (jumps?: FactionCounts): boolean =>
    (jumps?.RES ?? 0) > 0 || (jumps?.ENL ?? 0) > 0 || (jumps?.MAC ?? 0) > 0;

const countOrnamentedPortals = (siteState?: SiteState): number => {
    let count = 0;
    const portals = Object.values(siteState?.telemetry?.portals ?? {});
    for (const portal of portals) {
        if (portal.history?.some((entry) => "ornId" in entry && Boolean(entry.ornId))) {
            count += 1;
        }
    }
    return count;
};

const hasSiteTelemetry = (siteState?: SiteState): boolean =>
    Object.keys(siteState?.telemetry?.portals ?? {}).length > 0
    || Object.keys(siteState?.telemetry?.shards ?? {}).length > 0;

/**
 * Renders the HTML tooltip for a season/series site marker.
 */
export const renderSiteTooltip = ({
    siteConfig,
    eventTypeLabel,
    siteState,
    nowMs = nowInstant().epochMilliseconds,
}: SiteTooltipOptions): string => {
    const siteName = siteConfig.geocode.name;
    const { start: startTimeMs, activeDurationMinutes } = siteConfig.timeline;
    const timeZone = siteConfig.geocode.timeZone ?? "UTC";
    const { countryCode } = siteConfig.geocode;

    const scores = getSiteScore(siteState);
    const rawJumps = siteState?.analysis?.statistics?.telemetry.jumps;
    const jumps = !scores && hasJumpCounts(rawJumps) ? rawJumps : undefined;
    const ornamentCount = countOrnamentedPortals(siteState);
    const hasTelemetry = hasSiteTelemetry(siteState);

    const endTimeMs = startTimeMs + activeDurationMinutes * MS_PER_MINUTE;
    const isBeforeStart = nowMs < startTimeMs;
    const isActive = nowMs >= startTimeMs && nowMs <= endTimeMs;
    const isWithinGrace = nowMs > endTimeMs && nowMs <= endTimeMs + MS_PER_DAY;

    let bannerHtml = "";
    if (isActive) {
        const remaining = formatDuration(nowMs, endTimeMs, "long");
        bannerHtml = `<strong>Site Active</strong> - ${remaining} remaining<hr />`;
    } else if (isWithinGrace && !scores && !jumps) {
        bannerHtml = `<strong>Site Complete</strong> - <em>compiling XM telemetry.</em><hr />`;
    }

    const flagHtml = renderFlagIcon(countryCode);
    const countdownSuffix = isBeforeStart ? ` (${formatDuration(nowMs, startTimeMs, "long")})` : "";

    let bodyHtml = "";
    if (scores) {
        bodyHtml = renderScoresSummary(scores);
    } else if (jumps) {
        bodyHtml = renderJumpsSummary(jumps);
    } else if (hasTelemetry && ornamentCount > 0) {
        bodyHtml = `<em>${ornamentCount} Ornamented Portal${ornamentCount === 1 ? "" : "s"}</em>`;
    } else if (!isBeforeStart && !isActive && !hasTelemetry) {
        bodyHtml = `<em>No data available</em>`;
    }

    return `<div class="tooltip tooltip-site">${bannerHtml}${flagHtml}<strong>${siteName}</strong><br />Date: ${formatDate(startTimeMs, timeZone)}${countdownSuffix}<br />Type: ${eventTypeLabel}<br />${bodyHtml}</div>`;
};

/**
 * Creates a DOM tooltip resolver for `[data-tooltip-type="site"]` triggers.
 */
export const createSiteTooltipResolver = (
    configRegistry: ConfigRegistry,
    getSiteState: SiteStateLookup,
): TooltipContentResolver => async (trigger) => {
    const context = await resolveSiteContext(trigger, configRegistry, getSiteState);
    if (!context) return;

    const { siteConfig, siteState } = context;
    const eventTypeLabel = configRegistry.blueprints.events[siteConfig.geocode.eventType]?.label
        ?? siteConfig.geocode.eventType;

    return renderSiteTooltip({
        siteConfig,
        siteState,
        eventTypeLabel,
    });
};
