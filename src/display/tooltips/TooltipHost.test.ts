import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { bindTooltips, type TooltipContentResolver } from "./TooltipHost.js";

describe("bindTooltips", () => {
    let createdOverlay: {
        className: string;
        innerHTML: string;
        style: Record<string, string>;
        classList: { add: (...c: string[]) => void; remove: (...c: string[]) => void; contains: (c: string) => boolean };
        offsetWidth: number;
        offsetHeight: number;
        remove: ReturnType<typeof vi.fn>;
    };
    const listeners = new Map<string, (event: unknown) => void>();
    const windowListeners = new Map<string, (event: unknown) => void>();
    let appendChildMock: ReturnType<typeof vi.fn>;
    let removeEventListenerMock: ReturnType<typeof vi.fn>;
    let removeWindowListenerMock: ReturnType<typeof vi.fn>;

    afterEach(() => {
        vi.restoreAllMocks();
    });

    beforeEach(() => {
        listeners.clear();
        windowListeners.clear();
        appendChildMock = vi.fn();
        removeEventListenerMock = vi.fn();
        removeWindowListenerMock = vi.fn();
        const classes = new Set<string>();
        createdOverlay = {
            className: "",
            innerHTML: "",
            style: {},
            offsetWidth: 200,
            offsetHeight: 100,
            remove: vi.fn(),
            classList: {
                add: (...c: string[]) => {
                    for (const item of c) classes.add(item);
                },
                remove: (...c: string[]) => {
                    for (const item of c) classes.delete(item);
                },
                contains: (c: string) => classes.has(c),
            },
        };

        class MockHTMLElement {
            public dataset: Record<string, string> = {};
            public matches(selector: string): boolean {
                return selector === "[data-tooltip-type]" && Boolean(this.dataset.tooltipType);
            }
        }
        vi.stubGlobal("HTMLElement", MockHTMLElement);
        vi.stubGlobal("window", {
            innerWidth: 1024,
            innerHeight: 768,
            scrollX: 0,
            scrollY: 0,
            addEventListener: (type: string, handler: (event: unknown) => void) => {
                windowListeners.set(type, handler);
            },
            removeEventListener: removeWindowListenerMock,
        });
        vi.stubGlobal("document", {
            createElement: () => createdOverlay,
            body: { appendChild: appendChildMock },
            addEventListener: (type: string, handler: (event: unknown) => void) => {
                listeners.set(type, handler);
            },
            removeEventListener: removeEventListenerMock,
        });
    });

    it("renders resolved tooltip HTML on click, clamps to viewport, and hides on outside click", async () => {
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-wave">Wave 1</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 10, top: 10, width: 20, height: 20 }),
        });

        const clickHandler = listeners.get("click")!;
        clickHandler({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 10,
            pageY: 10,
        });

        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(createdOverlay).toHaveProperty("innerHTML", '<div class="tooltip tooltip-wave">Wave 1</div>');
        expect(createdOverlay.classList.contains("visible")).toBe(true);
        expect(createdOverlay.style.left).toBe("8px");
        expect(createdOverlay.style.top).toBe("30px");

        clickHandler({
            target: { closest: () => undefined },
            stopPropagation: vi.fn(),
        });
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        unbind();
        expect(createdOverlay.remove).toHaveBeenCalled();
    });

    it("dispatches by data-tooltip-type when passed a resolver map and ignores unknown types", async () => {
        const waveResolver = vi.fn<TooltipContentResolver>(() => '<div class="tooltip tooltip-wave">Wave 2</div>');
        const goalsResolver = vi.fn<TooltipContentResolver>(() => '<div class="tooltip tooltip-goals">Goals</div>');
        const unbind = bindTooltips({ wave: waveResolver, goals: goalsResolver });

        const waveTrigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 20, top: 20, width: 20, height: 20 }),
        });
        const unknownTrigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "other" },
            getBoundingClientRect: () => ({ left: 20, top: 20, width: 20, height: 20 }),
        });

        const clickHandler = listeners.get("click")!;
        clickHandler({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? unknownTrigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 20,
            pageY: 20,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(waveResolver).not.toHaveBeenCalled();
        expect(goalsResolver).not.toHaveBeenCalled();
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        clickHandler({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? waveTrigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 50,
            pageY: 50,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(waveResolver).toHaveBeenCalledTimes(1);
        expect(waveResolver.mock.calls[0]?.[0]).toBe(waveTrigger);
        expect(goalsResolver).not.toHaveBeenCalled();
        expect(createdOverlay).toHaveProperty("innerHTML", '<div class="tooltip tooltip-wave">Wave 2</div>');
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        unbind();
    });

    it("triggers hover only on the [data-tooltip-type] element itself and ignores child spans", async () => {
        const waveResolver = vi.fn<TooltipContentResolver>(() => '<div class="tooltip tooltip-wave">Wave 1</div>');
        const unbind = bindTooltips({ wave: waveResolver });

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });
        const innerSpan = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: {},
        });

        const pointerEnter = listeners.get("pointerenter")!;
        const pointerLeave = listeners.get("pointerleave")!;

        pointerEnter({ target: trigger, pointerType: "mouse", pageX: 45, pageY: 45 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(waveResolver).toHaveBeenCalledTimes(1);
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        pointerEnter({ target: innerSpan, pointerType: "mouse", pageX: 46, pageY: 46 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(waveResolver).toHaveBeenCalledTimes(1);
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        pointerLeave({ target: innerSpan, pointerType: "mouse" });
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        pointerLeave({ target: trigger, pointerType: "mouse" });
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        unbind();
    });

    it("ignores touch pointerenter so mobile tap shows tooltip on first click and hides on second click", async () => {
        const waveResolver = vi.fn<TooltipContentResolver>(() => '<div class="tooltip tooltip-wave">Wave 1</div>');
        const unbind = bindTooltips({ wave: waveResolver });

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });

        const pointerEnter = listeners.get("pointerenter")!;
        const clickHandler = listeners.get("click")!;

        pointerEnter({ target: trigger, pointerType: "touch", pageX: 45, pageY: 45 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(waveResolver).not.toHaveBeenCalled();
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        clickHandler({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 45,
            pageY: 45,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(waveResolver).toHaveBeenCalledTimes(1);
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        clickHandler({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 45,
            pageY: 45,
        });
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        unbind();
    });

    it("rounds overlay coordinates to whole pixels when offsetWidth is odd", async () => {
        createdOverlay.offsetWidth = 201;
        createdOverlay.offsetHeight = 101;
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-wave">Wave 1</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 200, top: 200, width: 20, height: 20 }),
        });

        listeners.get("pointerenter")!({ target: trigger, pointerType: "mouse", pageX: 300, pageY: 300 });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(createdOverlay.style.left).toBe("200px");
        expect(createdOverlay.style.top).toBe("184px");

        unbind();
    });

    it("clamps bottom edge when tooltip exceeds remaining viewport height on mobile", async () => {
        vi.stubGlobal("window", { innerWidth: 375, innerHeight: 667, scrollX: 0, scrollY: 0 });
        createdOverlay.offsetWidth = 359;
        createdOverlay.offsetHeight = 420;
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-goals">Goals</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "goals" },
            getBoundingClientRect: () => ({ left: 190, top: 310, width: 20, height: 20 }),
        });

        listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 200,
            pageY: 320,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(createdOverlay.style.left).toBe("8px");
        expect(createdOverlay.style.top).toBe("239px");

        unbind();
    });

    it("clamps oversized tooltip to top-left padding when taller than viewport", async () => {
        vi.stubGlobal("window", { innerWidth: 375, innerHeight: 667, scrollX: 0, scrollY: 0 });
        createdOverlay.offsetWidth = 359;
        createdOverlay.offsetHeight = 700;
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-links">Links</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "links" },
            getBoundingClientRect: () => ({ left: 290, top: 490, width: 20, height: 20 }),
        });

        listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 300,
            pageY: 500,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(createdOverlay.style.left).toBe("8px");
        expect(createdOverlay.style.top).toBe("8px");

        unbind();
    });

    it("resets prior overlay coordinates before measuring offset dimensions", async () => {
        let recordedLeft: string | undefined;
        let recordedTop: string | undefined;
        createdOverlay.style.left = "900px";
        createdOverlay.style.top = "600px";
        Object.defineProperty(createdOverlay, "offsetWidth", {
            get: () => {
                recordedLeft = createdOverlay.style.left;
                recordedTop = createdOverlay.style.top;
                return 200;
            },
        });
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-wave">Wave 1</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 200, top: 200, width: 20, height: 20 }),
        });

        listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 300,
            pageY: 300,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(recordedLeft).toBe("0px");
        expect(recordedTop).toBe("0px");
        expect(createdOverlay.style.left).toBe("200px");
        expect(createdOverlay.style.top).toBe("185px");

        unbind();
    });

    it("ignores stale async resolution after pointerleave or a newer show", async () => {
        const pendingResolvers: ((value: string) => void)[] = [];
        const enqueueDeferred = () => new Promise<string>((resolve) => {
            pendingResolvers.push(resolve);
        });
        const slowPromise = enqueueDeferred();
        let callCount = 0;
        const unbind = bindTooltips(() => {
            callCount += 1;
            return callCount === 1 ? slowPromise : '<div class="tooltip tooltip-wave">Fast Wave</div>';
        });

        const slowTrigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });
        const fastTrigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 80, top: 80, width: 20, height: 20 }),
        });

        listeners.get("pointerenter")!({ target: slowTrigger, pointerType: "mouse", pageX: 45, pageY: 45 });
        listeners.get("pointerleave")!({ target: slowTrigger, pointerType: "mouse" });
        pendingResolvers[0]!('<div class="tooltip tooltip-wave">Stale Wave</div>');
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(createdOverlay.classList.contains("visible")).toBe(false);
        expect(createdOverlay).toHaveProperty("innerHTML", "");

        const replacedPromise = enqueueDeferred();
        callCount = 0;
        const unbindSecond = bindTooltips(() => {
            callCount += 1;
            return callCount === 1 ? replacedPromise : '<div class="tooltip tooltip-wave">Fast Wave</div>';
        });
        listeners.get("pointerenter")!({ target: slowTrigger, pointerType: "mouse", pageX: 45, pageY: 45 });
        listeners.get("pointerenter")!({ target: fastTrigger, pointerType: "mouse", pageX: 85, pageY: 85 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(createdOverlay).toHaveProperty("innerHTML", '<div class="tooltip tooltip-wave">Fast Wave</div>');

        pendingResolvers[1]!('<div class="tooltip tooltip-wave">Stale Replaced</div>');
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(createdOverlay).toHaveProperty("innerHTML", '<div class="tooltip tooltip-wave">Fast Wave</div>');

        unbind();
        unbindSecond();
    });

    it("skips rendering if in-flight async resolution completes after unbind", async () => {
        const pendingResolvers: ((value: string) => void)[] = [];
        const pendingTooltip = new Promise<string>((resolve) => {
            pendingResolvers.push(resolve);
        });
        const unbind = bindTooltips(() => pendingTooltip);

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });

        listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 45,
            pageY: 45,
        });
        unbind();
        pendingResolvers[0]!('<div class="tooltip tooltip-wave">Late Wave</div>');
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(appendChildMock).not.toHaveBeenCalled();
        expect(createdOverlay.classList.contains("visible")).toBe(false);
    });

    it("logs resolver errors without leaving an unhandled rejection or visible overlay", async () => {
        const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const unbind = bindTooltips(() => Promise.reject(new Error("boom")));

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });

        listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 45,
            pageY: 45,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        unbind();
    });

    it("hides on document pointerdown outside overlay and active root triggers", async () => {
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-wave">Wave 1</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });

        listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 45,
            pageY: 45,
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        const pointerDown = listeners.get("pointerdown")!;
        pointerDown({ target: { closest: (sel: string) => (sel === ".tooltip-overlay" ? createdOverlay : undefined) } });
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        pointerDown({ target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) } });
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        pointerDown({ target: { closest: () => undefined } });
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        unbind();
    });

    it("hides on root scroll outside overlay and on window resize/popstate/hashchange, cleaning up all listeners on unbind", async () => {
        const unbind = bindTooltips(() => '<div class="tooltip tooltip-wave">Wave 1</div>');

        const trigger = Object.assign(Object.create(HTMLElement.prototype) as HTMLElement, {
            dataset: { tooltipType: "wave" },
            getBoundingClientRect: () => ({ left: 40, top: 40, width: 20, height: 20 }),
        });

        const showClick = () => listeners.get("click")!({
            target: { closest: (sel: string) => (sel === "[data-tooltip-type]" ? trigger : undefined) },
            stopPropagation: vi.fn(),
            pageX: 45,
            pageY: 45,
        });

        showClick();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        const onScroll = listeners.get("scroll")!;
        onScroll({ target: { closest: (sel: string) => (sel === ".tooltip-overlay" ? createdOverlay : undefined) } });
        expect(createdOverlay.classList.contains("visible")).toBe(true);

        onScroll({ target: { closest: () => undefined } });
        expect(createdOverlay.classList.contains("visible")).toBe(false);

        for (const eventName of ["resize", "popstate", "hashchange"] as const) {
            showClick();
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(createdOverlay.classList.contains("visible")).toBe(true);

            windowListeners.get(eventName)!({});
            expect(createdOverlay.classList.contains("visible")).toBe(false);
        }

        unbind();
        expect(removeEventListenerMock).toHaveBeenCalledWith("pointerdown", expect.any(Function), { capture: true });
        expect(removeEventListenerMock).toHaveBeenCalledWith("scroll", expect.any(Function), { capture: true });
        expect(removeWindowListenerMock).toHaveBeenCalledWith("resize", expect.any(Function));
        expect(removeWindowListenerMock).toHaveBeenCalledWith("popstate", expect.any(Function));
        expect(removeWindowListenerMock).toHaveBeenCalledWith("hashchange", expect.any(Function));
    });
});
