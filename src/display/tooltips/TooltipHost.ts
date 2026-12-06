import type { SiteId } from "../../common/Identifiers.js";
import type { SiteState } from "../../sites/Site.js";

export type TooltipContentResolver = (trigger: HTMLElement) => Promise<string | undefined> | string | undefined;
export type TooltipResolverMap = Record<string, TooltipContentResolver>;
export type SiteStateLookup = (siteId: SiteId) => Promise<SiteState | undefined> | SiteState | undefined;

const positionOverlay = (overlay: HTMLDivElement, trigger: HTMLElement, event: MouseEvent): void => {
    let x = event.pageX;
    let y = event.pageY;
    if (!x && !y) {
        const rect = trigger.getBoundingClientRect();
        x = rect.left + rect.width / 2 + window.scrollX;
        y = rect.top + window.scrollY;
    }

    // Reset prior coordinates so the overlay is measured unconstrained by a previous edge position
    overlay.style.left = "0px";
    overlay.style.top = "0px";

    const width = overlay.offsetWidth || 200;
    const height = overlay.offsetHeight || 100;
    const padding = 8;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    const minLeft = window.scrollX + padding;
    const maxLeft = Math.max(minLeft, window.scrollX + viewportWidth - width - padding);
    let left = x - width / 2;
    if (left > maxLeft) left = maxLeft;
    if (left < minLeft) left = minLeft;

    const minTop = window.scrollY + padding;
    const maxTop = typeof viewportHeight === "number" && viewportHeight > 0
        ? Math.max(minTop, window.scrollY + viewportHeight - height - padding)
        : undefined;

    const aboveTop = y - height - 15;
    const belowTop = y + 20;
    let top = aboveTop;
    if (aboveTop < minTop) {
        if (typeof viewportHeight !== "number" || viewportHeight <= 0 || (maxTop !== undefined && belowTop <= maxTop)) {
            top = belowTop;
        } else {
            const spaceAbove = y - minTop;
            const spaceBelow = (window.scrollY + viewportHeight - padding) - y;
            top = spaceBelow >= spaceAbove ? belowTop : aboveTop;
        }
    }
    if (maxTop !== undefined && top > maxTop) top = maxTop;
    if (top < minTop) top = minTop;

    overlay.style.left = `${Math.round(left)}px`;
    overlay.style.top = `${Math.round(top)}px`;
};

/**
 * Binds delegated hover and click handlers on `root` for `[data-tooltip-type]` triggers,
 * rendering resolved tooltip HTML inside a floating `.tooltip-overlay` on `document.body`.
 * Returns a cleanup function that removes the listeners and overlay element.
 */
export const bindTooltips = (
    resolver: TooltipContentResolver | TooltipResolverMap,
    root: Document | HTMLElement = document,
): (() => void) => {
    let overlay: HTMLDivElement | undefined;
    let activeTrigger: HTMLElement | undefined;
    let requestSequence = 0;
    let isDestroyed = false;

    const getOverlay = (): HTMLDivElement => {
        if (!overlay) {
            overlay = document.createElement("div");
            overlay.className = "tooltip-overlay";
            document.body.appendChild(overlay);
        }
        return overlay;
    };

    const isTriggerInRoot = (trigger: Element): boolean =>
        root === document
        || (typeof (root as HTMLElement).contains === "function" && (root as HTMLElement).contains(trigger));

    const show = async (trigger: HTMLElement, event: MouseEvent) => {
        if (activeTrigger === trigger && overlay?.classList.contains("visible")) return;

        const resolve = typeof resolver === "function"
            ? resolver
            : resolver[trigger.dataset.tooltipType ?? ""];
        if (!resolve) return;

        const sequence = ++requestSequence;
        let html: string | undefined;
        try {
            html = await resolve(trigger);
        } catch (error) {
            console.error("Failed to resolve tooltip content:", error);
            return;
        }
        if (isDestroyed || sequence !== requestSequence || !html) return;

        const element = getOverlay();
        element.innerHTML = html;
        activeTrigger = trigger;
        positionOverlay(element, trigger, event);
        element.classList.add("visible");
    };

    const hide = () => {
        requestSequence += 1;
        overlay?.classList.remove("visible");
        activeTrigger = undefined;
    };

    const onPointerEnter = (event: Event) => {
        if ((event as { pointerType?: string }).pointerType !== "mouse") {
            return;
        }
        const target = event.target;
        if (target instanceof HTMLElement && target.matches("[data-tooltip-type]")) {
            void show(target, event as MouseEvent);
        }
    };

    const onPointerLeave = (event: Event) => {
        if ((event as { pointerType?: string }).pointerType !== "mouse") {
            return;
        }
        const target = event.target;
        if (target instanceof HTMLElement && target.matches("[data-tooltip-type]")) {
            hide();
        }
    };

    const onClick = (event: Event) => {
        const target = event.target as Element | null;
        const trigger = target?.closest?.("[data-tooltip-type]");
        if (trigger instanceof HTMLElement) {
            event.stopPropagation();
            if (activeTrigger === trigger && overlay?.classList.contains("visible")) {
                hide();
            } else {
                void show(trigger, event as MouseEvent);
            }
            return;
        }

        if (!target?.closest?.(".tooltip-overlay")) {
            hide();
        }
    };

    const onDocumentPointerDown = (event: Event) => {
        if (!overlay?.classList.contains("visible")) return;
        const target = event.target as Element | null;
        if (target?.closest?.(".tooltip-overlay")) return;
        const trigger = target?.closest?.("[data-tooltip-type]");
        if (trigger && isTriggerInRoot(trigger)) return;
        hide();
    };

    const onRootScroll = (event: Event) => {
        if (!overlay?.classList.contains("visible")) return;
        const target = event.target as Element | null;
        if (target?.closest?.(".tooltip-overlay")) return;
        hide();
    };

    const onWindowDismiss = () => {
        if (overlay?.classList.contains("visible")) {
            hide();
        }
    };

    root.addEventListener("pointerenter", onPointerEnter, { capture: true });
    root.addEventListener("pointerleave", onPointerLeave, { capture: true });
    root.addEventListener("click", onClick);
    root.addEventListener("scroll", onRootScroll, { capture: true });
    document.addEventListener("pointerdown", onDocumentPointerDown, { capture: true });
    if (typeof window.addEventListener === "function") {
        window.addEventListener("resize", onWindowDismiss);
        window.addEventListener("popstate", onWindowDismiss);
        window.addEventListener("hashchange", onWindowDismiss);
    }

    return () => {
        isDestroyed = true;
        requestSequence += 1;
        root.removeEventListener("pointerenter", onPointerEnter, { capture: true });
        root.removeEventListener("pointerleave", onPointerLeave, { capture: true });
        root.removeEventListener("click", onClick);
        root.removeEventListener("scroll", onRootScroll, { capture: true });
        document.removeEventListener("pointerdown", onDocumentPointerDown, { capture: true });
        if (typeof window.removeEventListener === "function") {
            window.removeEventListener("resize", onWindowDismiss);
            window.removeEventListener("popstate", onWindowDismiss);
            window.removeEventListener("hashchange", onWindowDismiss);
        }
        overlay?.remove();
        overlay = undefined;
        activeTrigger = undefined;
    };
};
