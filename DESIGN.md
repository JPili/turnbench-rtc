# Design System: TurnBench RTC Verification Console

## Overview

**Design Concept: Telemetry Reduction Sheet**

TurnBench RTC shares the unified visual tokens, self-hosted typography, full-width architectural sheet stack, obsidian control rail, shadow vocabulary, and verdict-only chroma discipline of the ActGuard Verification Console suite (`JPili/actguard`, `JPili/veriledger`, `JPili/actguard-infra-chaos`, and `JPili/turnbench-rtc`). Every surface behaves like a calibrated daylight flight-test telemetry reduction sheet: cool-platinum paper ground, crisp 1px architectural hairlines, tabular monospace timestamps and latency measurements, and semantic state inks reserved strictly for transport and queue boundary verdicts.

Rather than decorative dark-mode glow, hero KPI cards, side-by-side dashboard splits, or floating nested containers, the bench prioritizes fast visual scanning and fail-closed operational clarity. Evaluators inspect live runtime mode, IP/UTC-day token caps, and the hard 45s session TTL in the obsidian control rail, move across the four live suite consoles via the light cross-console navigation strip, negotiate real browser-local `pc1 <-> pc2` WebRTC loopback + 128-sample `AudioWorklet` barge-in interrupts, step through LiveKit `go_away` standby cutovers, compare Unbounded FIFO vs Bounded `maxsize=80` Drop-Oldest tail-latency collapse, and audit signed NVIDIA L4 GPU voice benchmark provenance without leaving the sheet.

**Key Characteristics:**
- High-legibility daylight engineering ground (`#F4F5F7`) paired with a single dark obsidian control rail (`#11161D`) for global transport preference, `X-Demo-Runtime` status, token quota caps, and 45s session TTL context.
- Architectural 1px hairline divisions (`#D5DBE3`) separating flush 4-column telemetry matrices, `go_away` state tables, `1fr / 1fr` queue comparison columns, and CSS-tokenized SVG trajectory plots with zero nested cards and zero ambient drop shadows.
- Self-hosted `Inter` and `JetBrains Mono` via `@fontsource/*` plus `lucide-react` icons, ensuring zero external network requests under strict `default-src 'self'` / `worker-src 'self' blob:` CSP.
- Semantic state inks strictly scoped to boundary verdicts (`ICE: connected`, `cutover_complete`, `BOUNDED`, `Signed Verified`, `go_away` transition quarantine amber, `hard_ttl_disconnected` / `UNBOUNDED` crimson, and active ICE negotiation cerulean).

## Colors

The palette anchors functional clarity on neutral cool platinum and deep slate ink, reserving steel cobalt for interactive focus and primary actions, and chromatic state inks exclusively for verification verdicts.

### Primary
- **Steel Cobalt** (`--color-primary`, `#1D4ED8`): Primary action buttons (`Start WebRTC Session`, `Emit go_away`), active suite link text, range slider accents, caret color, text selection fill, and keyboard focus rings on light surfaces.
- **Deep Cobalt** (`--color-primary-hover`, `#1E40AF`): Hover and active state for primary actions.
- **Cobalt Wash** (`--color-primary-tint`, `#EFF6FF` / `--color-primary-border`, `#BFDBFE`): Active `Verification Suite` link border and `ICE: idle` ready badge wash.

### Neutral
- **Cool Platinum** (`--color-ground`, `#F4F5F7`): Page canvas background separating full-width sheet panels without blur shadows.
- **Calibration Paper** (`--color-surface`, `#FFFFFF` / `--color-surface-hover`, `#F8FAFC`): Work surface for flush telemetry matrices, data tables, parameter strips, light event logs, and SVG chart frames.
- **Instrument Gray** (`--color-instrument`, `#ECEFF3`): Cross-console `.suite-nav-bar` surface and `.sheet-header` bands.
- **Obsidian Rail** (`--color-obsidian`, `#11161D` / `--color-obsidian-elevated`, `#1A222D` / `--color-obsidian-hover`, `#243040` / `--color-obsidian-border`, `#2A3544` / `--color-obsidian-border-hover`, `#3D4E63`): Sticky top control bar anchoring brand identity, transport selector, runtime mode chip, token quota caps chip, and hard 45s TTL countdown chip.
- **Architectural Hairline** (`--color-hairline`, `#D5DBE3` / `--color-hairline-strong`, `#B8C2CF`): Universal 1px border framing sheet panels, flush matrix columns, queue comparison columns, data tables, light event logs, and chart gridlines.
- **Slate Ink** (`--color-ink-primary`, `#0F172A` / `--color-ink-secondary`, `#475569` / `--color-ink-muted`, `#526071`): High-contrast primary copy, telemetry values, and secondary metadata labels.
- **Obsidian Ink** (`--color-ink-on-obsidian`, `#F1F5F9` / `--color-ink-obsidian-secondary`, `#94A3B8` / `--color-focus-on-dark`, `#60A5FA`): High-contrast typography and focus outlines strictly inside `.obsidian-bar`.

### Semantic State Inks
- **Verified Green** (`--color-verified-ink`, `#15803D` / `--color-verified-bg`, `#DCFCE7` / `--color-verified-border`, `#86EFAC` / `--color-obsidian-ok`, `#4ADE80`): `ICE: connected` / `completed`, `connected` / `cutover_complete`, `BOUNDED` ring verdict, p99 reduction summary badge, bounded trajectory series, and `Signed Verified` GPU benchmark status.
- **Quarantine Amber** (`--color-quarantine-ink`, `#92400E` / `--color-quarantine-ring`, `#B45309` / `--color-quarantine-bg`, `#FFFBEB` / `--color-quarantine-border`, `#F59E0B` / `--color-obsidian-warn`, `#FBBF24`): Active LiveKit `go_away` drain transition phases (`go_away_received`, `prewarming_standby`, `draining_turn`) and awaiting/warning benchmark states, reinforced with a 2px outer Quarantine Ring (`--shadow-quarantine`).
- **Fail-Closed Crimson** (`--color-rejected-ink`, `#B91C1C` / `--color-rejected-bg`, `#FEE2E2` / `--color-rejected-border`, `#FCA5A5` / `--color-obsidian-err`, `#F87171`): `hard_ttl_disconnected`, `ICE: failed`, `UNBOUNDED` FIFO verdict badge, unbounded backlog trajectory series, and `.btn-danger` disconnect / hard-kick actions.
- **In-Flight Cerulean** (`--color-inflight-ink`, `#0369A1` / `--color-inflight-bg`, `#E0F2FE` / `--color-inflight-border`, `#7DD3FC`): Active WebRTC ICE negotiation (`checking` / `new`).

### Named Rules
**The Verdict-Only Chroma Rule.** Semantic green, amber, and crimson inks appear exclusively on orthogonal state badges, danger controls, and the two queue comparison series lines, never as decorative card borders or tinted card backgrounds.

**The Obsidian Isolation Rule.** Dark surface tokens (`obsidian`, `obsidian-elevated`, `obsidian-hover`, `obsidian-border`, `obsidian-border-hover`) belong solely to the sticky top `.obsidian-bar`. Both the cross-console `.suite-nav-bar` below it and all `.event-log` telemetry streams inside sheet panels render on light calibration surfaces (`#ECEFF3` and `#F8FAFC`) with dark slate ink.

## Typography

- **Display / Body Font:** Self-hosted `Inter` (`@fontsource/inter`, weights 400, 500, 600, 700)
- **Label / Telemetry Mono Font:** Self-hosted `JetBrains Mono` (`@fontsource/jetbrains-mono`, weights 400, 500, 600)

### Hierarchy
- **Headline** (`1rem`, weight `600`, line-height `1.4`, `-0.015em` tracking): Top bar `.brand-title` and panel headings inside `.sheet-header` (single `<h1>` in `LoopbackLab`, `<h2>` in subsequent panels, `<h3>` in queue comparison headers).
- **Body** (`0.875rem`, weight `400`, line-height `1.5`): Explanatory descriptions, table content, and provenance notes.
- **Label** (`0.75rem`, weight `600`, line-height `1.4`): Matrix cell labels, table column headers, slider labels, and suite strip identifiers.
- **Telemetry Mono** (`0.75rem` to `1.15rem`, weight `500` to `600`, `tabular-nums`): WebRTC RTT, AudioWorklet 128-sample frame deltas, barge-in interrupt latency, dBFS signal floor, room cutover states, queue percentiles, SHA-256 artifact digests, and event log lines.

### Named Rules
**The Zero-Kicker Rule.** Headings, matrix cells, and navigation labels stand on their own without `text-transform: uppercase` eyebrows or numbered section tags.

**The Tabular Numerals Rule.** Every millisecond readout, dBFS floor, countdown timer, quota counter, frame count, and event timestamp renders with `font-variant-numeric: tabular-nums` so columns remain vertically stable during 250ms live polling.

## Layout

The console renders inside a centered `1440px` max-width `.workspace` (`20px` desktop padding, `12px` mobile padding) organized as a vertical stack of full-width `.sheet-panel` containers separated by `20px` vertical gaps:

1. **Obsidian Control Bar**: Sticky `100%` header (`position: static` at `<= 768px`) wrapping `.brand-cluster` (`.brand-mark` + `1rem` `.brand-title`) and `.control-cluster` (transport mode selector, `X-Demo-Runtime` status-dot chip, IP/UTC-day/TTL quota cap chip, and live 45s session TTL countdown chip; all `min-height: 36px`, `40px` at `<= 768px`).
2. **Cross-Console Verification Suite Strip**: Full-width `#ECEFF3` hairline-bordered `<nav class="suite-nav-bar">` directly below `.obsidian-bar`, displaying `Layers` + `Verification Suite` and links across all four live consoles (`ActGuard Console`, `VeriLedger Explorer`, `Chaos & Trace Bench`, and active `TurnBench RTC` with `aria-current="page"` and `ArrowUpRight` on external links).
3. **Browser Local pc1 <-> pc2 WebRTC Loopback & AudioWorklet Barge-In**: Full-width `.sheet-panel` combining a flush `.control-strip` (`Start WebRTC Session`, `Trigger Barge-In Interrupt`, `Source` toggle, `Disconnect`), a flush 4-column `.telemetry-matrix` (`2x2` at `<= 1120px`, `1fr` at `<= 768px`), and a light `.event-log` telemetry stream.
4. **LiveKit go_away Graceful Room Rotation**: Full-width `.sheet-panel` combining a flush `.control-strip` (`Emit go_away`, `Advance Drain Step`, `45s Hard Kick`, `Reset`) above a `1fr / 1.25fr` hairline split (`1fr` stacked at `<= 1120px`) pairing an ActGuard `.data-table` of live room rotation state with the light `.event-log` transition tape.
5. **Audio Frame Queue Lab (Unbounded FIFO vs Bounded Drop-Oldest)**: Full-width `.sheet-panel` combining a flush slider parameter strip (`Burst Arrival Multiplier`, `Consumer Stall Window`, `Bounded Ring Capacity`, `Reset Defaults`), flush `1fr / 1fr` hairline-divided comparison columns (`1fr` stacked at `<= 768px`) with `.data-table` metrics and semantic verdict badges, and a framed CSS-tokenized SVG queue depth trajectory chart.
6. **Signed U2a-CRJ GPU Voice Benchmark**: Full-width `.sheet-panel` combining a flush 4-column `.telemetry-matrix` (`STT Model`, `TTS Model`, `Combined E2E p50`, `Artifact Provenance`) with a light provenance note strip.
7. **Console Footer**: Full-width `.console-footer` summarizing Apache-2.0 fallback guarantees, CSP `worker-src 'self' blob:`, and `microphone=(self)` permissions policy.

## Elevation & Depth

Surfaces are flat by default and rely on background contrast (`#FFFFFF` over `#F4F5F7`) and `1px` `#D5DBE3` hairlines rather than ambient blur shadows.

### Shadow Vocabulary
- **Quarantine Ring** (`box-shadow: 0 0 0 2px #B45309`): Applied exclusively to `.badge--quarantine` during active LiveKit `go_away` transition phases (`go_away_received`, `prewarming_standby`, `draining_turn`) and awaiting-artifact warning states so in-progress room drains cannot be missed.
- **Pressed Trigger Underline** (`box-shadow: inset 0 -2px 0 0 #1D4ED8`): Preserved in the shared `:root` token set for pressed flush trigger cells across the ActGuard suite.

### Named Rules
**The Flat-By-Default Rule.** Sheet panels, flush telemetry cells, comparison columns, and table rows carry `box-shadow: none` at rest; separation comes strictly from 1px architectural hairlines.

## Shapes

Corners stay restrained and orthogonal: `4px` (`--radius-sm`) for buttons, state badges, chips, selectors, chart frames, and light event logs; `6px` (`--radius-md`) for outer `.sheet-panel` containers; and `0px` for internal flush matrix cells, queue comparison columns, and table dividers so hairlines meet panel edges cleanly. Zero `999px` pill badges are used anywhere in the console.

## Components

### Buttons
- **Shape:** Subtle architectural corner (`4px` radius), `min-height: 36px` desktop (`30px` compact, `40px` at `<= 768px`), `0 12px` horizontal padding.
- **Primary:** Steel cobalt background (`#1D4ED8`), pure white ink (`#FFFFFF`), transitioning over `150ms ease` to `#1E40AF` with a `2px` `#1D4ED8` focus ring (`outline-offset: 2px`).
- **Secondary:** Paper surface (`#FFFFFF`) with `1px` `#B8C2CF` border; hover shifts to `#ECEFF3` with `#475569` border.
- **Danger:** Paper surface (`#FFFFFF`), `#B91C1C` ink, `#FCA5A5` border; hover shifts to `#FEE2E2` background with `#B91C1C` border.

### Chips & State Badges
- **Style:** Monospace `0.75rem` weight `600`, `2px 7px` padding, `4px` radius, full `1px` semantic border.
- **Quarantine Variant:** `#FFFBEB` background, `#92400E` ink, `#B45309` border plus `var(--shadow-quarantine)` 2px outer ring and leading `AlertTriangle` icon.

### Sheet Panels
- **Corner Style:** `6px` outer radius with `1px` `#D5DBE3` full perimeter border, `overflow: hidden`, and `box-shadow: none`.
- **Header:** `#ECEFF3` instrument band (`.sheet-header`, `12px 16px` padding) separated by a `1px` bottom hairline, pairing a `16px` `lucide-react` icon (`strokeWidth={2}`) with a `1rem` weight `600` `-0.015em` `.sheet-heading`.
- **Internal Padding:** `16px` on padded body sections, `0px` (`.sheet-body--flush`) when hosting flush matrices, tables, and hairline splits.

### Controls & Range Sliders
- **Obsidian Selector:** `36px` height (`40px` at `<= 768px`), `4px` radius, `#1A222D` surface, `1px` `#2A3544` border, `#60A5FA` focus ring.
- **Queue Lab Sliders:** Full-width range inputs (`min-height: 36px` desktop, `40px` at `<= 768px`) with `accent-color: var(--color-primary)` and tabular monospace value readouts.

## Do's and Don'ts

### Do:
- **Do** self-host `Inter` and `JetBrains Mono` via `@fontsource` so the static export emits zero external font requests under strict CSP.
- **Do** define all colors strictly via `:root` CSS custom properties, including SVG chart fills, strokes, and legend indicators.
- **Do** keep dark obsidian tokens isolated to `.obsidian-bar`, and switch `.obsidian-bar` to `position: static` below `768px`.
- **Do** preserve instant transitions under `@media (prefers-reduced-motion: reduce)` and `>= 40px` touch targets for all interactive controls on mobile.

### Don't:
- **Don't** render uppercase kickers/eyebrows, `999px` pill badges, nested rounded cards, or tinted comparison card backgrounds inside sheet panels.
- **Don't** place dark obsidian event logs or dark suite strips inside the daylight sheet area.
- **Don't** use raw emoji or Unicode glyphs in place of `lucide-react` icons, or leak external marketing copy or unrelated links into the bench.
