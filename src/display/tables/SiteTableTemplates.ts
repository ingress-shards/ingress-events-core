import type { FactionId } from "../../common/Alignment.js";
import type { FactionCounts } from "../../sites/Scoring.js";

export type SummaryTableLayout = "single-wave" | "multi-wave" | "multi-wave-goals";

export const DEFAULT_TABLE_FACTIONS: readonly FactionId[] = ["ENL", "RES"];

export const getTableFactions = (hasMachina: boolean): readonly FactionId[] =>
    hasMachina ? ["ENL", "RES", "MAC"] : DEFAULT_TABLE_FACTIONS;

const renderFactionHeaders = (factions: readonly FactionId[]): string =>
    factions.map((faction) => `\n    <th class="faction-${faction.toLowerCase()}">${faction}</th>`).join("");

/**
 * Renders the `<colgroup>` column definitions for simple or goal-enabled summary tables.
 */
export const renderColGroup = (
    hasGoals: boolean,
    factions: readonly FactionId[] = DEFAULT_TABLE_FACTIONS,
): string => {
    const groupCount = hasGoals ? 3 : 1;
    const factionWidth = Math.floor(100 / (factions.length * groupCount + 1));
    const firstWidth = 100 - factionWidth * factions.length * groupCount;
    const factionColumns = factions
        .map((faction) => `<col class="faction-${faction.toLowerCase()}-bg" style="width: ${factionWidth}%;" />`)
        .join("")
        .repeat(groupCount);
    return `<colgroup><col style="width: ${firstWidth}%;" />${factionColumns}</colgroup>`;
};

/**
 * Renders the `<thead>` section for single-wave, multi-wave, or multi-wave-goals tables.
 */
export const renderTableHeader = (
    layout: SummaryTableLayout,
    factions: readonly FactionId[] = DEFAULT_TABLE_FACTIONS,
): string => {
    const factionHeaders = renderFactionHeaders(factions);
    if (layout === "single-wave") {
        return `
        <thead>
            <tr><th></th>${factionHeaders}
            </tr>
        </thead>`;
    }

    if (layout === "multi-wave") {
        return `
        <thead>
            <tr><th>Wave</th>${factionHeaders}
            </tr>
        </thead>`;
    }

    return `
        <thead>
            <tr>
                <th rowspan="2">Wave</th>
                <th colspan="${factions.length}">Goal</th>
                <th colspan="${factions.length}">Jumps</th>
                <th colspan="${factions.length}">Points</th>
            </tr>
            <tr>${factionHeaders.repeat(3)}
            </tr>
        </thead>`;
};

export interface TooltipOptions {
    tooltipType: "wave" | "goals" | "links" | "jumps";
    siteId: string;
    waveNumber: number;
    faction?: FactionId;
}

export interface TableBodyCellOptions {
    cellClass?: string;
    tooltip?: TooltipOptions;
}

/**
 * Renders a `<tbody>` cell, attaching a cell tooltip trigger when `tooltip` is provided
 * and `value` is a non-zero number or string label.
 */
export const renderTableBodyCell = (
    value: string | number,
    { cellClass, tooltip }: TableBodyCellOptions = {},
): string => {
    const classAttribute = cellClass ? ` class="${cellClass}"` : "";
    if (!tooltip || (typeof value === "number" && value <= 0)) {
        return `<td${classAttribute}>${value}</td>`;
    }

    const attributes = [
        cellClass && `class="${cellClass}"`,
        `data-tooltip-type="${tooltip.tooltipType}"`,
        `data-site-id="${tooltip.siteId}"`,
        `data-wave="${tooltip.waveNumber}"`,
        tooltip.faction && `data-faction="${tooltip.faction}"`,
    ].filter(Boolean);

    return `
        <td ${attributes.join(" ")}>
            <span class="scoring-clickable">${value}</span>
        </td>`;
};

export interface FactionCellsOptions {
    cellClass?: (faction: FactionId) => string;
    tooltip?: Omit<TooltipOptions, "faction">;
}

/**
 * Renders one `<tbody>` cell per faction in `factions`.
 */
export const renderFactionCells = (
    factions: readonly FactionId[],
    values: FactionCounts | undefined,
    { cellClass, tooltip }: FactionCellsOptions = {},
): string =>
    factions
        .map((faction) => `\n                ${renderTableBodyCell(values?.[faction] ?? 0, {
            cellClass: cellClass?.(faction),
            tooltip: tooltip ? { ...tooltip, faction } : undefined,
        })}`)
        .join("");

/**
 * Renders the divider row separating wave rows from the table footer totals.
 */
export const renderFooterDivider = (
    columnSpan: number,
    factions: readonly FactionId[] = DEFAULT_TABLE_FACTIONS,
): string =>
    `<tr class="scoring-footer-divider" aria-hidden="true"><td colspan="${columnSpan + factions.length}"></td></tr>`;

/**
 * Renders a bold faction total row inside `<tfoot>`.
 */
export const renderFooterTotalRow = (
    label: string,
    columnSpan: number,
    factions: readonly FactionId[],
    values: Partial<Record<FactionId, number | string>>,
): string => {
    const cells = factions
        .map((faction) => `\n                <td class="faction-${faction.toLowerCase()} font-bold">${values[faction] ?? 0}</td>`)
        .join("");
    return `
            <tr>
                <td colspan="${columnSpan}">${label}</td>${cells}
            </tr>`;
};

/**
 * Wraps header, body, and optional footer markup in the shared `.scoring-table` shell.
 */
export const renderSummaryTableFrame = (
    layout: SummaryTableLayout,
    bodyHtml: string,
    footerHtml = "",
    factions: readonly FactionId[] = DEFAULT_TABLE_FACTIONS,
): string => {
    const tableClass = layout === "single-wave" ? "scoring-table scoring-table-single-wave" : "scoring-table";
    return `
        <table class="${tableClass}">
            ${renderColGroup(layout === "multi-wave-goals", factions)}
            ${renderTableHeader(layout, factions)}
            ${bodyHtml}
            ${footerHtml}
        </table>`;
};

/**
 * Renders a compact single-wave summary table with one clickable summary row and no footer.
 */
export const renderSingleWaveTable = (
    siteId: string,
    waveNumber: number,
    label: string,
    factions: readonly FactionId[],
    values: FactionCounts,
    tooltipType: "links" | "jumps",
): string => {
    const cells = renderFactionCells(factions, values, {
        tooltip: { tooltipType, siteId, waveNumber },
    });
    const bodyHtml = `
        <tbody>
            <tr>
                ${renderTableBodyCell(label, { cellClass: "font-bold", tooltip: { tooltipType: "wave", siteId, waveNumber } })}${cells}
            </tr>
        </tbody>`;
    return renderSummaryTableFrame("single-wave", bodyHtml, "", factions);
};
