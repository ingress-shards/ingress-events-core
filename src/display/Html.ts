const HTML_ESCAPE_MAP: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
};

/**
 * Escapes HTML special characters for safe interpolation in text nodes and quoted attributes.
 */
export const escapeHtml = (value: string): string =>
    value.replaceAll(/[&<>"']/g, (character) => HTML_ESCAPE_MAP[character] ?? character);
