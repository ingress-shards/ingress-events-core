import { describe, it, expect } from "vitest";
import { escapeHtml } from "./Html.js";

describe("escapeHtml", () => {
    it("escapes ampersands, angle brackets, and quotes for text and attribute safety", () => {
        expect(escapeHtml(`St. Mary's "Old" Hall & <Park>`)).toBe(
            "St. Mary&#39;s &quot;Old&quot; Hall &amp; &lt;Park&gt;",
        );
    });

    it("leaves safe strings unchanged", () => {
        expect(escapeHtml("Helsinki 123 (Wave 1)")).toBe("Helsinki 123 (Wave 1)");
    });
});
