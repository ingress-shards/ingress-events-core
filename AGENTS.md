# ingress-events-core

Core TypeScript library and visual/event assets for Ingress Events (`@ingress-shards/ingress-events-core`).

## Stack & Commands
- **Stack:** TypeScript + Yarn 4 (`corepack yarn`). **Never** use `npm`.
- **Validate:** `yarn validate` (clean, generate schemas/geocodes, typecheck, lint, test, build).
- **Build & local sibling sync:** `yarn build` compiles `dist/` and automatically runs `scripts/sync-to-siblings.js` into local consumer `node_modules`.

## Repo Conventions
- **Typing:** Strict TypeScript; avoid `any`.
- **Dates & time:** Use `temporal-polyfill/fns` functional imports (tree-shakeable); avoid native `Date`.
- **Naming:** `kebab-case` folders, `PascalCase` source files under `src/`, `index.ts` for barrels.
- **Pipeline & analysis style:** Prefer `flatMap` / `filter` / `map` pipelines over imperative accumulator loops, keep analysis steps as self-contained `private readonly` DI classes with 1–2 focused `private` helpers, and omit empty optional fields (`??= {}`, `> 0 ? ... : undefined`)—see `src/pipeline/analysis/LinkScoringEngine.ts` and `src/pipeline/analysis/ShardJumpWindowBuilder.ts` as canonical examples.
- **Releases:** `semantic-release` on `main` publishes to GitHub Packages; keep `package.json` version at `0.0.0-semantically-released`.
- **Dependencies:** Never use Yarn `portal:` or local link protocols; publish and consume via strict SemVer.
- **Shared AI Kit (optional):** Organization-wide rules, skills, and command guardrails live in `https://github.com/ingress-shards/ingress-events-ai-kit` (see its README for Antigravity and Claude Code setup).
