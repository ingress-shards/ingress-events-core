import type { FactionId } from "../../common/Alignment.js";
import type { ConfigRegistry } from "../../config/ConfigRegistry.js";
import type { SiteConfig } from "../../config/SiteConfig.js";
import type { WaveState } from "../../sites/Wave.js";
import { formatJumpGroupTime, getShardJumpGroups } from "../ShardJumpGrouper.js";
import { resolveFactionWaveContext } from "./TooltipContext.js";
import type { SiteStateLookup, TooltipContentResolver } from "./TooltipHost.js";

export interface JumpsTooltipOptions {
    siteConfig: SiteConfig;
    waveState: WaveState;
    faction: FactionId;
    jumpGroupSize?: number | undefined;
}

/**
 * Renders the HTML content for an unscored physical jump breakdown popover.
 */
export const renderJumpsTooltip = ({
    siteConfig,
    waveState,
    faction,
    jumpGroupSize = 1,
}: JumpsTooltipOptions): string => {
    const timeZone = siteConfig.geocode.timeZone ?? "UTC";
    const factionClass = faction.toLowerCase();
    const groups = getShardJumpGroups(waveState.shardJumpWindows, jumpGroupSize);

    const groupHeaders = groups
        .map((group) => `<th>${group.label}<br><small>${formatJumpGroupTime(group, timeZone)}</small></th>`)
        .join("");

    let totalJumps = 0;
    const jumpCells = groups.map((group) => {
        const count = group.windows.reduce((sum, windowItem) => sum + (windowItem.jumps?.[faction] ?? 0), 0);
        totalJumps += count;
        return `<td>${count > 0 ? count : "-"}</td>`;
    }).join("");

    const bodyRows = totalJumps > 0
        ? `
            <tr>
                <td>Jumps</td>
                ${jumpCells}
                <td class="faction-${factionClass} font-bold">${totalJumps}</td>
            </tr>`
        : `<tr><td colspan="${groups.length + 2}">No jumps recorded</td></tr>`;

    return `
        <div class="tooltip tooltip-jumps faction-${factionClass}">
            <table class="tooltip-table">
                <thead>
                    <tr>
                        <th></th>
                        ${groupHeaders}
                        <th>Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${bodyRows}
                </tbody>
            </table>
        </div>`;
};

/**
 * Creates a DOM tooltip resolver for `[data-tooltip-type="jumps"]` triggers.
 */
export const createJumpsTooltipResolver = (
    configRegistry: ConfigRegistry,
    getSiteState: SiteStateLookup,
): TooltipContentResolver => async (trigger) => {
    const context = await resolveFactionWaveContext(trigger, configRegistry, getSiteState);
    if (!context) return;

    return renderJumpsTooltip({
        siteConfig: context.siteConfig,
        waveState: context.waveState,
        faction: context.faction,
        jumpGroupSize: context.seasonEvent?.mechanics.shards?.jumpGroupSize,
    });
};
