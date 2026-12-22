# Validation and Diagnostics Architecture

This document defines the data validation, telemetry diagnostics, and anomaly tracking architecture within the `@ingress-shards/ingress-events-core` library.

---

## 1. Architecture Overview

Validation, sequence continuity verification, link alignment analysis, and timing metrics are evaluated natively within the core data ingestion and analysis pipeline (Stages 3 & 5). 

Telemetry anomalies are modeled directly on domain entities and aggregated into canonical site statistics ([`SiteState.analysis.statistics`](../../src/sites/Site.ts)):

```mermaid
graph TD
    A["Raw Shard Telemetry"] --> B["Data Ingestion Pipeline"]
    B --> C["Domain Analysis in Core"]
    C --> D["ShardJumpCaptureAdapter: h.mismatch & h.invalid"]
    C --> E["LinkScoringEngine: link points & scored rules"]
    C --> F["ShardJumpWindowBuilder: actualEnd timing & scoring.mismatchedJumps"]
    D & E & F --> G["SiteState.analysis.statistics"]
    G --> H["Web Map Application"]
    G --> I["IITC Plugin: Tooltips & Diagnostics"]
```

---

## 2. Canonical Telemetry & Site Statistics: `BaseStatistics`, `TelemetryStatistics`, `ScoringStatistics`, `WaveStatistics`, `SiteStatistics`

Statistical domain models are defined in [`src/sites/Statistics.ts`](../../src/sites/Statistics.ts):
- **`TelemetryStatistics`**: Common physical event metrics (`shards.moving`, `shards.nonMoving`, `links`, `paths`, optional `jumps`, and optional `targets`).
- **`ScoringStatistics`**: Scored link-telemetry metrics (`links`, `paths`, and optional `jumps`), emitted only for events with `linkRules`.
- **`BaseStatistics`**: Pairs required `telemetry: TelemetryStatistics` with optional `scoring?: ScoringStatistics`.
- **`WaveStatistics`**: Alias of `BaseStatistics` (`WaveState.statistics`) capturing metrics for an individual wave without diagnostic anomaly rollups.
- **`SiteStatistics`**: Extends `BaseStatistics` ([`SiteState.analysis.statistics`](../../src/sites/Site.ts)) with canonical site-level diagnostic anomaly rollups.

The `StatisticsCalculator` evaluates `SiteStatistics` unconditionally for **all sites** (including single-wave Skirmishes and multi-wave Anomalies):

| Property | Type | Scope | Description |
| :--- | :--- | :--- | :--- |
| `telemetry.shards.moving` | `number` | Wave & Site | Count of shards that performed at least one movement action (`link` or `jump`). |
| `telemetry.shards.nonMoving` | `number` | Wave & Site | Count of shards with only spawn actions or no recorded movement events. |
| `telemetry.links` | `number` | Wave & Site | Total unique links traversed by shards across the context. |
| `telemetry.paths` | `number` | Wave & Site | Total topological paths established between portal pairs (including teleport-only paths). |
| `telemetry.jumps` | `FactionCounts` (optional) | Wave & Site | Physical non-neutral link-based shard jumps per faction (omitted when 0). |
| `telemetry.targets` | `number` (optional) | Wave & Site | Total active target portals observed in the context (omitted if 0). |
| `scoring.links` | `number` | Wave & Site *(scored)* | Total unique links containing at least one scored move (emitted only when `linkRules` apply). |
| `scoring.paths` | `number` | Wave & Site *(scored)* | Total paths containing at least one scored link move (emitted only when `linkRules` apply). |
| `scoring.jumps` | `FactionCounts` (optional) | Wave & Site *(scored)* | Scored link-based shard jumps per faction (omitted when 0). |
| `mismatchedMoves` | `number` (optional) | Site Only | Total shard movements that experienced faction/portal alignment mismatches (omitted if 0). |
| `invalidActions` | `number` (optional) | Site Only | Total shard actions executed from an invalid/discontinuous origin (omitted if 0). |
| `extendedJumpWindows` | `number` (optional) | Site Only | Total jump windows with duration exceeding `STANDARD_JUMP_WINDOW_DURATION_MS` (omitted if 0). |

---

## 3. Native Anomaly Tracking in Domain Models

All diagnostic anomalies are tracked natively on domain entities:

### 1. Link Alignment Mismatches
- **Domain Telemetry:** [`ShardTelemetryEntry.mismatch`](../../src/sites/Shard.ts) (`{ originAlign?: Alignment; destAlign?: Alignment }`)
- **Site Aggregation:** `SiteState.analysis.statistics.mismatchedMoves` (`number`)
- **Window Scoring Aggregation:** [`ShardJumpWindow.scoring.mismatchedJumps`](../../src/sites/Wave.ts) (`Partial<Record<FactionId, number>>`)
- **Condition:** Evaluated during shard jump capture and scoring when the faction controlling a link differs from the faction alignment of either endpoint portal. 
  - Scored movements with alignment mismatches are aggregated by faction in `ShardJumpWindow.scoring.mismatchedJumps`.
  - The aggregate count of all movements with mismatches (including unscored jumps, sub-threshold distances, and neutral links) is recorded in `SiteState.analysis.statistics.mismatchedMoves`.
- **Presentation:** Rendered in jump window tooltip breakdown tables as "Mismatched Jumps".

### 2. Invalid Shard Sequences & Discontinuous Origins
- **Domain Model:** [`ShardTelemetryEntry.invalid`](../../src/sites/Shard.ts) (`boolean`)
- **Site Aggregation:** `SiteState.analysis.statistics.invalidActions` (`number`)
- **Condition:** Evaluated during shard history construction when an action's origin portal ID does not match the shard's last-known location portal ID.
- **Presentation:** Highlighted in shard path inspector and diagnostic tooltips.

### 3. Actions Outside Jump Window (Extended Windows)
- **Domain Model:** [`ShardJumpWindow`](../../src/sites/Wave.ts) (`scheduledStart: number`, `actualEnd: number`, `actionCount: number`)
- **Duration Calculation:** Derived on-demand via `actualEnd - scheduledStart`.
- **Site Aggregation:** `SiteState.analysis.statistics.extendedJumpWindows` (`number`)
- **Threshold:** Windows where `(actualEnd - scheduledStart) > STANDARD_JUMP_WINDOW_DURATION_MS` (60,000 ms / 1 minute).
- **Presentation:** Jump window chips and table rows receive warning styling indicating extended server processing.

### 4. Jump Window Action Tracking
- **Domain Model:** [`ShardJumpWindow.actionCount`](../../src/sites/Wave.ts) (`number`)
- **Action Scope:** Shard action semantics are governed by [`FlashShards.md`](../mechanics/FlashShards.md) (`spawn`, `link`, `jump`, `no move`, `despawn`). Action windows (`ShardJumpWindow`) strictly represent scheduled jump opportunity windows; administrative spawn and despawn windows are excluded.
- **Telemetry Transparency:** Rather than calculating fragile discrepancy flags (which produce false positives during sequential Shard Storm cycles or active in-flight events), observed actions are recorded directly in `actionCount` for transparent inspection in tooltips and breakdown tables.

---

## 4. Summary Rollups

All site-wide diagnostic anomaly counts (`invalidActions`, `mismatchedMoves`, `extendedJumpWindows`) are aggregated directly within `SiteState.analysis.statistics` in `gen/data/*.json`. 

Consumers (such as the Web Map Application and IITC Plugin) can perform $O(1)$ site health checks from top-level metadata without having to deserialize or traverse individual waves and jump windows.
