---
version: 1.0
name: Everything Studio
description: A warm-obsidian desktop and LAN-mesh AI studio interface. Built around deep espresso-charcoal surfaces (`#0A0807`, `#0E0B09`, `#15120F`), warm ivory ink (`#F5F2ED`), and an amber-terracotta accent pair (`#F59E0B` primary, `#D97757` secondary) instead of cold slate-blue dark themes. Features a 236px collapsible sidebar with 1:1 square agent tiles and animated plush mascots, a 46px draggable frameless topbar, 12-column bento cards with subtle glassmorphic top hairlines, and 12+ switchable `STUDIO_THEMES` presets.
colors:
  primary: "#F59E0B"
  primary-hover: "#D97706"
  primary-soft: "rgba(245, 158, 11, 0.13)"
  secondary: "#D97757"
  on-primary: "#140E07"
  bg: "#0A0807"
  sidebar-bg: "#0E0B09"
  topbar-bg: "#0B0A09"
  panel-bg: "#15120F"
  composer-bg: "#12100E"
  card-solid: "#161311"
  recessed: "#080706"
  text: "#F5F2ED"
  muted: "#A89F95"
  muted-soft: "#8E8A84"
  hairline: "rgba(255, 244, 229, 0.08)"
  hairline-top: "rgba(255, 244, 229, 0.15)"
  semantic-success: "#34D399"
  semantic-warning: "#FBBF24"
  semantic-error: "#EF4444"
typography:
  ui-sans: "'Segoe UI', system-ui, -apple-system, sans-serif"
  mono: "Consolas, monospace"
  brand-title:
    fontSize: 16px
    fontWeight: 800
    letterSpacing: 1.2px
  card-title:
    fontSize: 11.5px
    fontWeight: 700
    letterSpacing: 1px
    textTransform: uppercase
  nav-group-title:
    fontSize: 10px
    fontWeight: 700
    letterSpacing: 1.2px
    textTransform: uppercase
  nav-name:
    fontSize: 13px
    fontWeight: 700
  body-sm:
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontSize: 11.5px
    fontWeight: 400
    lineHeight: 1.4
  mono-stat:
    fontFamily: "Consolas, monospace"
    fontSize: 20px
    fontWeight: 800
rounded:
  none: 0px
  xs: 5px
  sm: 7px
  md: 10px
  lg: 13px
  card: 14px
  modal: 16px
  pill: 999px
---

# Everything Studio Design System

## Overview
Everything Studio is a portable, local-first desktop and LAN-mesh AI orchestration workspace (`index.html`). Unlike typical cold-slate developer dashboards, its default **Warm Obsidian & Amber** (`obsidian_amber`) theme pairs deep espresso-charcoal surfaces with warm ivory typography and an amber/terracotta accent duo. Every interactive surface balances high information density (agent status grids, pipeline tracks, homelab topology, usage bars) with soft ambient radial glows and tactile micro-animations.

---

## Colors

### Brand & Accent (`obsidian_amber` default)
| Token | CSS Variable | Value | Usage |
| :--- | :--- | :--- | :--- |
| Primary Accent | `--cyan` | `#F59E0B` | Active nav border, primary CTAs, running state, progress fills |
| Primary Hover / Gradient End | — | `#D97706` | Linear gradient stop for `.btn-prim` and `.btn-approve` |
| Secondary Accent | `--violet` | `#D97757` | Terracotta complement for gradients, list borders, secondary glow |
| Soft Accent Tint | `--accent-soft` | `rgba(245, 158, 11, 0.12)` | Active navigation background, tags, hover highlights |
| On-Primary Ink | — | `#140E07` / `#120E0A` | High-contrast dark ink on amber primary buttons |

### Surface Hierarchy
| Token | CSS Variable | Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--bg` | `#0A0807` | Root viewport background with subtle radial ambient glows |
| Recessed | `--recessed` | `#080706` | Nested wells, gauge inner rings, deep containers |
| Topbar | `--topbar-bg` | `#0B0A09` | 46px frameless draggable window header |
| Sidebar | `--sidebar-bg` | `#0E0B09` | 236px left navigation & agent dock |
| Composer | `--composer-bg` | `#12100E` | Chat input and command bar |
| Panel | `--panel-bg` | `#15120F` | Secondary drawer and sub-panel surfaces |
| Card (Gradient) | `--card` | `linear-gradient(180deg, rgba(27,23,20,0.92) 0%, rgba(18,15,13,0.94) 100%)` | Glassmorphic bento cards (`backdrop-filter: blur(18px)`) |
| Card (Solid) | `--card-solid` | `#161311` | Modals and non-translucent overlays |

### Hairlines & Borders
- **Default Hairline (`--border`)**: `rgba(255, 244, 229, 0.08)` — warm-tinted 1px dividers, viewport frame (`body::after`), and card borders.
- **Top Edge Highlight**: `rgba(255, 244, 229, 0.15)` — subtle top-light catch on `.card` containers.
- **Hover Border**: `rgba(245, 158, 11, 0.25)` on cards; `rgba(245, 158, 11, 0.4)` on agent tiles.

### Text
- **Primary Text (`--text`)**: `#F5F2ED` (warm ivory, avoids harsh pure white).
- **Muted Text (`--muted`)**: `#A89F95` (warm taupe for labels, metadata, timestamps).
- **Subtle Label**: `#8E8A84` (usage group labels and tertiary captions).

### Semantic & Status
- **Success / Done (`--emerald`)**: `#34D399` — completed tasks, online peers, active status dots.
- **Warning / Waiting (`--amber`)**: `#FBBF24` — waiting states, caution list markers.
- **Error / Offline (`--rose`)**: `#EF4444` — error states, offline badges (`rgba(244, 63, 94, 0.14)` bg).

### Theme Presets (`STUDIO_THEMES`)
Everything Studio supports runtime theme switching across 12+ presets in `index.html`, each defining `bg`, `sidebar`, `topbar`, `panel`, `composer`, `card`, `cyan` (primary), `violet` (secondary), `soft`, `border`, `glowA`, `glowB`, and `animBg`:
- `obsidian_amber` (Default — Warm Obsidian & Amber)
- `crimson_forge` (Velvet Burgundy)
- `emerald_matrix` (Mossy Forest)
- `copper_bronze` (Espresso & Champagne)
- `monochrome_noir` (Misty Slate Noir)
- `frost_metanova` (MetaNova Frost)
- `aurora_nordic` (Aurora Borealis)
- `dark_veil_plasma` (Dark Veil)
- `cyber_retro_grid` (Cyber Grid)
- `matrix_glyphs` (Glyph Matrix)
- `deep_ocean_waves` (Ocean Waves)
- `topo_blueprint` (Topography)

---

## Typography

### Font Families
- **UI Sans**: `'Segoe UI', system-ui, -apple-system, sans-serif` — clean, native Windows desktop legibility.
- **Monospace**: `Consolas, monospace` — used consistently for telemetry, port/status pills, timestamps (`tabular-nums`), pipeline step numbers, agent badges, and numeric stats.

### Hierarchy
| Role | Size | Weight | Tracking / Case | Family |
| :--- | :--- | :--- | :--- | :--- |
| Brand Wordmark | `16px` | `800` | `1.2px` | UI Sans |
| Modal Heading | `16px` | `700` | `0` | UI Sans |
| Numeric Stat / Gauge | `20px`–`26px` | `800` | `0` | Monospace |
| Nav Item Name | `13px` | `700` | `0` | UI Sans |
| Body / Detail Row | `12.5px`–`13px` | `400` | `0` | UI Sans |
| Card Title | `11.5px` | `700` | `1px`, `uppercase` | UI Sans |
| Status Pill / Tag | `11px`–`11.5px` | `600`–`700` | `0` | Monospace |
| Nav Group Title | `10px` | `700` | `1.2px`, `uppercase` | UI Sans |

---

## Layout

### Application Shell
- **Viewport**: Full-bleed `100vh` flex container (`.wrap`) with `overflow: hidden` and a subtle `1px solid var(--border)` outer frame (`body::after`).
- **Sidebar (`.sidebar`)**: `236px` fixed width (`54px` when `.collapsed`), `14px 12px` padding, `14px` vertical gap between sections.
- **Topbar (`.topbar`)**: `46px` fixed height, `0 20px` padding, `-webkit-app-region: drag` for frameless desktop window dragging (all interactive controls opt out with `no-drag`).
- **Bento Grid (`.bento`)**: 12-column CSS Grid with `12px` gap (`span-4`, `span-5`, `span-7`, collapsing to `span 12` below `860px`).

### Responsive Breakpoint (`<= 860px`)
- `.wrap` switches to `flex-direction: column`.
- `.sidebar` becomes full-width static header.
- `.agent-grid` switches to `repeat(auto-fill, minmax(96px, 1fr))`.
- `.pipeline-track` stacks vertically with horizontal `.p-node` rows.

---

## Elevation & Depth
- **Ambient Glows**: Two fixed `filter: blur(140px)` orbs (`.glow-1` amber top-right, `.glow-2` terracotta bottom-left at `opacity: 0.08`) plus radial viewport gradients.
- **Glassmorphic Cards**: `backdrop-filter: blur(18px)` with `box-shadow: 0 12px 28px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 244, 229, 0.08)`.
- **Modal Backdrop**: `rgba(2, 6, 18, 0.78)` with `backdrop-filter: blur(8px)`; `.modal-box` uses `box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6)`.
- **State Glows**: Active/running agent tiles and pipeline nodes emit soft colored halos matching their semantic color (`0 0 12px`–`14px`).

---

## Shapes
- **Shell & Bars**: `0px` radius on `.sidebar` and `.topbar` for edge-to-edge desktop integration.
- **Micro Controls**: `5px` on `.agent-hide-btn`; `6px` on `.tag`; `7px` on `.nav-btn`; `8px` on `.win-btn`.
- **Interactive Controls & Inputs**: `9px` on `.btn-approve`; `10px` on `.btn-prim`, `.btn-ghost`, and `.modal-box input`.
- **Tiles & Cards**: `12px` on `.asset-box`; `13px` on `.agent-box` (1:1 aspect ratio); `14px` on `.card`; `16px` on `.modal-box`.
- **Pills & Indicators**: `999px` on `.pill`, `.sync-btn`, `.badge`, `.bar-track`, and scrollbars; `50%` on status dots and `.gauge`.

---

## Components

### Buttons
- **Primary (`.btn-prim`)**: `linear-gradient(135deg, #F59E0B, #D97706)`, `#140E07` bold text, `8px 14px` padding, `10px` radius, `0 4px 16px rgba(245,158,11,0.28)` shadow.
- **Approve (`.btn-approve`)**: Same amber gradient with `1px solid rgba(251, 191, 36, 0.45)` border, `7px 14px` padding, `9px` radius, `12px` font.
- **Ghost (`.btn-ghost`)**: Transparent background, `1px solid var(--border)`, `var(--muted)` text, `8px 14px` padding, `10px` radius.
- **Sync / Action Pill (`.sync-btn`)**: `rgba(245,158,11,0.12)` fill, `1px solid rgba(245,158,11,0.35)`, monospace `11.5px` bold, `999px` radius.

### Agent Tiles (`.agent-box`)
- 2-column grid in sidebar, `1:1` square aspect ratio, `13px` radius.
- Top-right `7px` status dot (`.idle`, `.running` pulsing, `.done`, `.waiting`, `.error`, `.disabled`).
- Houses animated `.plush-wrap` mascot sprites (`plush/*.webp`) with state-driven CSS keyframes (`plush-breathe`, `plush-land`, `plush-hop`, `plush-shake`, `plush-look`, `plushWork`, `plushBlink`).

### Pipeline Track & Detail Rows
- Horizontal `.pipeline-track` with `3px` progress rail and `34px` circular `.p-dot` nodes (`done`, `prog`, `active`).
- Collapsible `.item-line` rows with monospace index, rotating arrow, percentage, semantic `.badge`, and `2px solid var(--cyan)` left-bordered `.item-detail` drawer.

---

## Do's & Don'ts
- **Do** use warm ivory (`#F5F2ED`) and warm muted (`#A89F95`) text rather than cold blue-grays (`#94A3B8`) on obsidian surfaces.
- **Do** reference CSS custom properties (`--bg`, `--card`, `--cyan`, `--violet`, `--border`, `--text`, `--muted`) so all 12+ `STUDIO_THEMES` presets remain consistent.
- **Do** pair monospace (`Consolas`) with `tabular-nums` for live telemetry, ports, clocks, and counters.
- **Don't** add `border-radius` to `.sidebar` or `.topbar`—they anchor flush against the frameless window frame.
- **Don't** omit `-webkit-app-region: no-drag` on new buttons or clickable pills placed inside `.topbar`.
