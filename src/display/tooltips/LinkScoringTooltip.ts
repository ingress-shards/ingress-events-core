import type { FactionId } from "../../common/Alignment.js";
import { roundToDecimalPlaces } from "../../common/Math.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { ShardJumpGroup, ShardJumpWindow, WaveState } from "../../sites/Wave.js";
import type { ShardLinkScoringRule } from "../../types/config/EventBlueprints.js";
import { escapeHtml } from "../Html.js";
import { formatJumpGroupTime, getShardJumpGroups } from "../ShardJumpGrouper.js";
import { resolveFactionWaveContext } from "./TooltipContext.js";
import type { SiteStateLookup, TooltipContentResolver } from "./TooltipHost.js";

export interface LinkScoringTooltipOptions {
    siteConfig: SiteConfig;
    waveState: WaveState;
    faction: FactionId;
    linkRules: Record<string, ShardLinkScoringRule>;
    jumpGroupSize?: number | undefined;
}

const getWindowMismatches = (
    windowItem: ShardJumpWindow,
    faction: FactionId,
): number => windowItem.scoring?.mismatchedJumps?.[faction] ?? 0;

const renderMismatchRow = (
    groups: ShardJumpGroup[],
    faction: FactionId,
): string => {
    const mismatchCells = groups.map((group) => {
        const count = group.windows.reduce((sum, windowItem) => sum + getWindowMismatches(windowItem, faction), 0);
        return `<td>${count > 0 ? count : "-"}</td>`;
    }).join("");

    return `
            <tr class="tooltip-mismatch">
                <td>Mismatched Jumps</td>
                ${mismatchCells}
                <td>-</td>
            </tr>`;
};

/**
 * Renders the HTML content for a scored link-rule breakdown popover.
 */
export const renderLinkScoringTooltip = ({
    siteConfig,
    waveState,
    faction,
    linkRules,
    jumpGroupSize = 1,
}: LinkScoringTooltipOptions): string => {
    const timeZone = siteConfig.geocode.timeZone ?? "UTC";
    const factionClass = faction.toLowerCase();
    const groups = getShardJumpGroups(waveState.shardJumpWindows, jumpGroupSize);

    const groupHeaders = groups
        .map((group) => `<th>${group.label}<br><small>${formatJumpGroupTime(group, timeZone)}</small></th>`)
        .join("");

    const matchedRuleKeys = new Set<string>();
    for (const windowItem of waveState.shardJumpWindows) {
        const linkEntries = Object.entries(windowItem.scoring?.jumpsBreakdown?.[faction] ?? {});
        for (const [ruleKey, count] of linkEntries) {
            if (count && count > 0) matchedRuleKeys.add(ruleKey);
        }
    }

    const matchedRules = [...matchedRuleKeys]
        .map((key) => {
            const rule = linkRules[key];
            return rule ? ([key, rule] as const) : undefined;
        })
        .filter((entry): entry is readonly [string, ShardLinkScoringRule] => Boolean(entry));

    let tableRows = matchedRules.map(([ruleKey, rule]) => {
        let totalJumps = 0;
        const rowCells = groups.map((group) => {
            const count = group.windows.reduce((sum, windowItem) => sum + (windowItem.scoring?.jumpsBreakdown?.[faction]?.[ruleKey] ?? 0), 0);
            totalJumps += count;
            return `<td>${count > 0 ? count : "-"}</td>`;
        }).join("");

        const pointsEarned = roundToDecimalPlaces(totalJumps * rule.points, 1);
        return `
            <tr>
                <td>${escapeHtml(rule.label)} (${rule.points}pt)</td>
                ${rowCells}
                <td class="faction-${factionClass} font-bold">${pointsEarned > 0 ? `${pointsEarned} pts` : "-"}</td>
            </tr>`;
    }).join("");

    const hasMismatches = waveState.shardJumpWindows.some((windowItem) => getWindowMismatches(windowItem, faction) > 0);
    if (hasMismatches) {
        tableRows += renderMismatchRow(groups, faction);
    }

    return `
        <div class="tooltip tooltip-links faction-${factionClass}">
            <table class="tooltip-table">
                <thead>
                    <tr>
                        <th>Rule</th>
                        ${groupHeaders}
                        <th>Points</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows || `<tr><td colspan="${groups.length + 2}">No links scored</td></tr>`}
                </tbody>
            </table>
        </div>`;
};

/**
 * Creates a DOM tooltip resolver for `[data-tooltip-type="links"]` triggers.
 */
export const createLinkScoringTooltipResolver = (
    configRegistry: ConfigRegistry,
    getSiteState: SiteStateLookup,
): TooltipContentResolver => async (trigger) => {
    const context = await resolveFactionWaveContext(trigger, configRegistry, getSiteState);
    if (!context) return;

    const linkKeys = context.seasonEvent?.mechanics.shards?.scoring?.linkRules ?? [];
    const linkRules = Object.fromEntries(
        linkKeys.flatMap((key) => {
            const rule = configRegistry.blueprints.linkScoringRules?.[key];
            return rule ? [[key, rule]] : [];
        }),
    );

    return renderLinkScoringTooltip({
        siteConfig: context.siteConfig,
        waveState: context.waveState,
        faction: context.faction,
        linkRules,
        jumpGroupSize: context.seasonEvent?.mechanics.shards?.jumpGroupSize,
    });
};
