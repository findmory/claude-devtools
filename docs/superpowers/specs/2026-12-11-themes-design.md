# Themes

Date: 12-11-2026
Branch: `feat/themes` (from `main`)

## Problem

The app has two hard-coded looks, dark and light, plus a "system" mode that follows the OS. About 146 CSS variables are defined twice in `src/renderer/index.css` (`:root` and `:root.light`). Nothing about color or type can be changed by the user. There is one font stack for the whole app and no code font setting. Some components inside the main regions still use hard-coded Tailwind palette classes, so they would ignore any theme anyway.

## Goal

- Replace dark/light/system with **themes**. A theme is just a theme. Some happen to be dark, some light.
- A theme is defined by a small **palette** (Dracula-style), with optional **roles** and **region overrides** on top.
- Separate global **typography** settings: UI font, code font, and per-region font and size.
- Users can create, duplicate, edit, import and export themes. Changes apply live.
- VS Code color themes can be imported directly, which opens up the VS Code theme marketplace as a source.

## Non-goals (v1)

- Importers for base16/base24, iTerm, Terminal.app or Windows Terminal formats.
- Background images, gradients, density/padding, border radius, line height.
- Time-of-day or OS-driven theme switching.
- Migration of the old `general.theme` setting. There are no existing users. The field is removed.

## Concepts

### Theme file

Native JSON, versioned. Only `name` and `palette` are required.

```json
{
  "$schema": "claude-devtools-theme/v1",
  "version": 1,
  "id": "dracula-classic",
  "name": "Dracula Classic",
  "palette": {
    "background": "#282A36",
    "foreground": "#F8F8F2",
    "selection": "#44475A",
    "currentLine": "#6272A4",
    "comment": "#6272A4",
    "red": "#FF5555",
    "orange": "#FFB86C",
    "yellow": "#F1FA8C",
    "green": "#50FA7B",
    "cyan": "#8BE9FD",
    "purple": "#BD93F9",
    "pink": "#FF79C6"
  },
  "roles": {
    "syntax.keyword": "pink",
    "surface.raised": "#2F3241"
  },
  "regions": {
    "you": { "background": "selection", "border": "purple" },
    "claude.code": { "background": "#21222C" }
  }
}
```

A color value is either a palette slot name (`"pink"`) or a literal hex: `#rgb`, `#rrggbb` or `#rrggbbaa`.

### Layer 1: Palette

Fixed slots, so role defaults know which color is which:

| Slot | Required | Fallback if missing |
|---|---|---|
| `background` | yes | |
| `foreground` | yes | |
| `selection` | no | `background` mixed 15% toward `foreground` |
| `currentLine` | no | `selection` |
| `comment` | no | `foreground` at 55% toward `background` |
| `red` | no | built-in red |
| `orange` | no | `yellow`, then built-in |
| `yellow` | no | built-in yellow |
| `green` | no | built-in green |
| `cyan` | no | `blue`, then built-in |
| `blue` | no | `cyan`, then built-in |
| `purple` | no | `pink`, then built-in |
| `pink` | no | `purple`, then built-in |

A palette alone is a complete, usable theme.

### Layer 2: Roles

Semantic slots, each defaulting to a palette color or a value derived from it. Any role can be set explicitly in `roles`. Groups:

- **Surfaces:** `surface.base`, `surface.raised`, `surface.overlay`, `surface.sidebar`. Derived from `background`, nudged toward `foreground` (raised about 6%, sidebar about -3%). `surface.hover` (= palette `currentLine`) backs hovered rows and items.
- **Text:** `text.primary` (= `foreground`), `text.secondary`, `text.muted` (mixes toward `background`).
- **Borders:** `border.subtle`, `border.default`, `border.emphasis` (`foreground` at 5%, 8% and 14% alpha).
- **Accent and status:** `accent` (= `purple`), `link` (= `blue`), `error` (= `red`), `warning` (= `orange`), `success` (= `green`), `info` (= `blue`). Most themes use blue links. The VS Code importer copies a theme's own link color, so imported themes such as Dracula keep theirs.
- **Content:** `code.bg` and `card.bg` (slight shifts of `surface.base`), `highlight` (= `yellow`).
- **You messages and composer:** `user.bg` (= `surface.raised`), `user.text` (= `text.secondary`), `user.border`, `composer.accent` (= `accent`).
- **Syntax:** `syntax.keyword` (pink), `syntax.string` (yellow), `syntax.number` (orange), `syntax.function` (green), `syntax.type` (cyan), `syntax.comment` (comment), `syntax.variable` (foreground), `syntax.operator` (pink), `syntax.punctuation` (foreground).
- **Diff:** `diff.added` (green), `diff.removed` (red), `diff.addedBg` and `diff.removedBg` (the same colors at low alpha).
- **Terminal (ANSI 16):** `ansi.black` … `ansi.brightWhite`. Defaults: black = `background` darkened, red/green/yellow/blue/magenta(purple)/cyan from the palette, white = `foreground`, bright variants lightened about 12%.
- **Selection and search:** `selection` (= palette `selection`) is the text selection color. `search.highlight` (yellow at low alpha) and `search.highlightActive` mark search matches.

**The role names are a file format.** From Plan 2, themes are saved to disk, so these names are frozen. New roles may be added later. Existing ones are not renamed. An unknown role key in a theme file is ignored with a warning, never silently.

Every palette slot feeds at least one role. `selection` and `currentLine` feed text selection and hover backgrounds, so editing them in the palette grid has a visible effect.

The derivation lives in one pure module, `src/shared/theme/roles.ts`, and is unit-tested.

**Pinned variables.** A key in `roles` may also be a raw CSS variable name, such as `"--prose-body": "#f4f4f5"`. That pins that one variable to an exact value, skipping its derivation. This is an escape hatch. Default Dark and Default Light use it to reproduce today's look exactly, because today's 143 values were hand-picked and are not all derivable from one palette (for example `--prose-body #f4f4f5` vs `--color-text #fafafa`, or the ten `--item-accent-*` colors). Their pins are generated by a script, `scripts/theme/generate-default-pins.ts`: everything in the snapshot of today's `:root` (or `:root.light`) that the derivation doesn't already produce exactly. Pinned variables don't follow palette edits. In the editor they're listed under Advanced, each with a reset that unpins it.

Decided 12-11-2026 (Mike): pins may not use url(), image(), image-set(), cross-fade(), element() or src(). The app has no CSP, so a shared theme could load a remote URL as a tracking beacon.

Default Dark pins 126 of its 143 variables, so a pinned copy barely moves when its palette changes. Two things address that:
- **Duplicate asks how to copy.** "Follow palette" is the default: the copy has no pins, so palette edits flow through everywhere, but it won't look identical to the original at first. "Exact copy" keeps the pins. A theme with pins shows a banner in the editor: "N colors are locked and ignore palette edits", with an **Unpin all** button.
- **The derivation gets tuned to need fewer pins.** Add roles for hand-picked groups (badges, the `--item-accent-*` set, cards) so more of today's look comes from the palette. `generate-default-pins.ts` prints the pin count, and the count should go down over time.

### Layer 3: Region overrides

Six regions, plus four sub-areas under Claude responses. Each can set `background`, `text`, `textMuted`, `border` and `accent`. Anything unset inherits from roles (sub-areas inherit from their parent region first).

**Regions re-derive their own shades.** A region override is treated as a set of role overrides applied inside that region. The resolver re-runs the role derivation with them, then emits only the variables whose value differs from the parent scope. So a region that sets only `background` also gets matching raised surfaces, hover backgrounds and borders derived from that background, not from the theme's. A light composer on a dark theme looks right. Pinned variables stay pinned inside regions too, unless the region's own override feeds that variable directly (for example `you.background` always sets `--chat-user-bg`).

| Key | Region | Main components |
|---|---|---|
| `chrome` | App chrome: tab bar, headers, main background | `layout/TabBar`, `SortableTab`, pane headers, app shell |
| `composer` | Prompt composer | `chat/PromptComposer`, `ComposerMenu`, `ModeSwitcher`, `PromptQueue` |
| `you` | Your messages in the timeline | `chat/UserChatGroup` |
| `claude` | Claude responses | `AIChatGroup`, `items/*`, `LastOutputDisplay` |
| `claude.prose` | Prose and markdown | `TextItem`, `markdownComponents` |
| `claude.code` | Code blocks and inline code | code block and viewer components |
| `claude.thinking` | Thinking blocks | `ThinkingItem` |
| `claude.tools` | Tool call cards and subagent cards | `LinkedToolItem`, `SubagentItem`, `ExecutionTrace`, `BaseItem` |
| `sessions` | Left session pane | `layout/Sidebar`, `SidebarHeader`, `sidebar/*` |
| `right` | Right pane | `layout/RightPanel`, `RightPanelSection`, file viewer, terminal, plugin panes, context panel |

### Typography (global, not part of a theme)

Stored in config, survives theme switches.

- `uiFont`: free text CSS font-family. The editor suggests common system fonts.
- `codeFont`: free text, with monospace suggestions.
- Per region and sub-area: `font` (overrides UI font, or code font for `claude.code`) and `scale` (80% to 150%, default 100%).
- **How scale works:** Tailwind sizes text in `rem`, which ignores the parent element, so scaling a region root's `font-size` would do nothing. Instead, Tailwind's `fontSize` scale is redefined as `calc(<size>rem * var(--font-scale, 1))`, and each region root sets `--font-scale`. Nested regions set their own value, not a product. Text sized in px or with inline styles won't scale. Those spots get converted as part of the hard-coded cleanup where they're inside a region.
- Cmd +/- zoom is unchanged and scales everything on top.

## VS Code theme import

`src/shared/theme/importers/vscode.ts` converts a VS Code color theme (`"$schema": "vscode://schemas/color-theme"`, or any file with `colors` and/or `tokenColors`) into a native theme. It is pure, unit-tested, and used both for user imports and to build the bundled VS Code-derived built-ins.

**Parsing.** VS Code theme files are JSONC: comments and trailing commas are allowed. Parsed with `jsonc-parser` (new dependency, the parser VS Code itself uses). `include` (theme inheritance) is not followed in v1. The import reports a warning that inherited colors are missing.

**Output shape.** The importer fills all three layers and keeps the region overrides explicit, so the imported theme looks like the original rather than like a palette re-derivation.

**Palette** (first key present wins):

| Slot | VS Code keys |
|---|---|
| `background` | `editor.background` |
| `foreground` | `editor.foreground`, `foreground` |
| `selection` | `editor.selectionBackground` |
| `currentLine` | `editor.lineHighlightBackground` |
| `comment` | effective token color for `comment` |
| `red` | `charts.red`, `terminal.ansiRed`, `errorForeground` |
| `orange` | `charts.orange` |
| `yellow` | `charts.yellow`, `terminal.ansiYellow` |
| `green` | `charts.green`, `terminal.ansiGreen` |
| `blue` | `charts.blue`, `terminal.ansiBlue` |
| `cyan` | `terminal.ansiCyan`, effective token color for `entity.name.type` |
| `purple` | `charts.purple`, `terminal.ansiMagenta` |
| `pink` | effective token color for `keyword.control` if no other slot uses it |

**Roles:**

| Role | VS Code keys |
|---|---|
| `surface.raised` | `editorWidget.background` |
| `surface.overlay` | `menu.background`, `quickInput.background` |
| `surface.sidebar` | `sideBar.background` |
| `text.secondary` | `descriptionForeground` |
| `text.muted` | `disabledForeground`, `input.placeholderForeground` |
| `border.default` | `widget.border`, `panel.border` |
| `border.emphasis` | `input.border`, `dropdown.border` |
| `accent` | `focusBorder`, `button.background` |
| `link` | `textLink.foreground` |
| `error` / `warning` / `info` / `success` | `errorForeground` / `editorWarning.foreground`, `list.warningForeground` / `editorInfo.foreground` / `gitDecoration.addedResourceForeground` |
| `diff.addedBg` / `diff.removedBg` | `diffEditor.insertedLineBackground` (else `insertedTextBackground`) / `diffEditor.removedLineBackground` (else `removedTextBackground`) |
| `surface.hover` | `list.hoverBackground` |
| `search.highlight` / `search.highlightActive` | `editor.findMatchHighlightBackground` / `editor.findMatchBackground` |
| `ansi.*` | `terminal.ansi*` (16 keys) |
| `syntax.*` | effective token colors, see below |

**Regions:**

| Region | VS Code keys |
|---|---|
| `chrome` | `titleBar.*`, `tab.*`, `editorGroupHeader.*` |
| `composer` | `agentsChatInput.*`, else `input.*` |
| `you` | `chat.requestBubbleBackground`, `chat.requestBorder` |
| `claude.code` | `textCodeBlock.background`, `textPreformat.*` |
| `claude.thinking` | `textBlockQuote.*` |
| `claude.tools` | `editorWidget.*` |
| `sessions` | `sideBar.*`, `list.hoverBackground`, `list.activeSelectionBackground` |
| `right` | `panel.*`, `terminal.background`, `terminal.foreground` |

**Syntax token colors.** `tokenColors` is a list of TextMate rules. For each syntax role the importer takes a representative scope (`keyword` → `keyword.control`, `string` → `string.quoted.double`, `number` → `constant.numeric`, `function` → `entity.name.function`, `type` → `entity.name.type`, `comment` → `comment.line`, `variable` → `variable.other`, `operator` → `keyword.operator`, `punctuation` → `punctuation.separator`). It picks the rule whose selector is the longest dot-prefix of that scope, with later rules winning ties. This is how VS Code resolves them. Selectors with descendant parts (`string variable`) and exclusions are ignored. `fontStyle` is ignored in v1.

**Missing values** fall through to the normal derivation, so a file with only `editor.background` and `editor.foreground` still imports as a complete theme. The import result lists every VS Code key that was used and reports unmapped keys as a count, not as warnings.

## How it renders

```text
ThemeFile ──► resolveTheme()  (shared/theme/derive.ts, pure)
                palette + fallbacks
                → roles (derived, then explicit overrides)
                → regions (inherit roles, then overrides)
              ──► ResolvedTheme { vars: Record<cssVar, string>, isDarkBackground }

Typography ──► resolveTypography() ──► vars

applyTheme(css) → one <style id="theme-vars"> with :root:root { ... } and
                   [data-region="you"] { ... } blocks
```

- `index.css` keeps a `:root` block of defaults equal to Default Dark, so the app looks right before any JS runs. The `:root.light` block is deleted. Default Light becomes a theme file.
- **Specificity:** the theme block uses `:root:root` so it beats `index.css`'s `:root` regardless of load order. The first-paint `<style>` is injected in `<head>` before Vite's CSS loads, so equal specificity would lose.
- **Region scoping:** each region's root element gets `data-region="<key>"`. Region overrides are emitted as CSS that redefines the same variables inside that subtree, for example `[data-region="you"] { --chat-user-bg: …; --color-text: … }`. Components keep using the same variables and need no theme-aware code.
- **Mapping:** a single table in `src/shared/theme/cssVarMap.ts` maps every existing CSS variable to the role (or region property) that feeds it. All 146 existing variables are covered. Anything not mapped keeps its static default and is listed by a test, so gaps are visible.
- **Fonts:** new variables `--font-ui` and `--font-code`. `body` uses `--font-ui`. Tailwind `fontFamily.sans` and `fontFamily.mono` point to the variables, so the existing 64 `font-mono` uses pick up the code font. Region scale becomes `font-size: calc(1em * var(--region-scale))` on the region root.
- **Light/dark hint:** `isDarkBackground` comes from the relative luminance of `surface.base`. It is used by Mermaid (`dark`/`default` theme), the terminal, and the launch splash. `useTheme` keeps `isDark` for those callers and stops exposing a mode setting.
- **Theme change signal:** applying a theme sets `data-theme-rev` on `<html>` to an incrementing number. Anything that reads computed colors in JS observes that attribute.
- **Terminal:** `TerminalView` today reads variables from `<html>`, so right-pane overrides would never reach it. It only reacts to `class` changes and passes no ANSI colors. It changes to read from its own container element, observe `data-theme-rev`, and map `--ansi-*` variables into the xterm theme.
- **First paint:** the resolved CSS text is cached in localStorage (`claude-devtools-theme-css`). The inline script in `index.html` injects it before React loads, replacing today's `'light'` class check. The splash colors come from the same cache.

## Storage

- **Custom themes:** one file per theme in `~/.claude/claude-devtools-themes/<id>.json`, next to the existing config file. The main process watches the folder (same debounced watcher pattern as sessions) and pushes changes to the renderer. Files can be dropped in or edited by hand.
- **Built-in themes:** bundled in `src/shared/theme/builtins/*.json`, read-only, ids reserved:
  - **Default Dark** and **Default Light**: today's two looks.
  - **Dark 2026** and **Light 2026**: VS Code's default themes since VS Code 1.113 (03-25-2026), produced by the VS Code importer. VS Code is MIT licensed, so both can ship. Keep Microsoft's copyright and license notice next to the sources, in `src/shared/theme/builtins/sources/LICENSE-vscode.txt`.
    - Dark 2026's source is `sources/dark-2026.vscode.jsonc`, generated in VS Code with "Developer: Generate Color Theme From Current Settings", so its `include` chain is already flattened.
    - Light 2026's source is `sources/light-2026.vscode.jsonc`. VS Code's `2026-light.json` includes `light_modern.json`, which includes `light_plus.json`, which includes `light_vs.json`. Flatten that chain the way VS Code does (child colors override parent colors, token rules append in order) and record the VS Code commit used. Or generate it in VS Code the same way as Dark 2026.
    - A test checks each built-in still matches a fresh import of its source.
  - **Dracula Classic**: hand-written from the official palette table. The terminal colors come from the Dracula Terminal.app profile. Default Dark and Default Light set explicit `roles` wherever derivation differs from today's hand-picked values, so they reproduce the current look exactly.
- **Config:** a new `appearance` section in `AppConfig`:

  ```ts
  interface AppearanceConfig {
    themeId: string;                // default 'default-dark'
    typography: {
      uiFont: string | null;        // null = built-in stack
      codeFont: string | null;
      regions: Partial<Record<RegionKey, { font?: string; scale?: number }>>;
    };
  }
  ```

  `general.theme` is removed from `ConfigManager`, `shared/types`, `configValidation` and the settings UI. `appearance` gets its own validator in `configValidation.ts` and a deep merge in `mergeWithDefaults`.
- **Format detection on import:** a file with `palette` is native. A file with `colors` or `tokenColors` (or a `vscode://schemas/color-theme` schema) goes through the VS Code importer. Anything else is rejected with "Not a theme file."
- **Theme validation:** `src/shared/theme/schema.ts` parses a theme file tolerantly. Bad values produce field-level errors (`palette.red: "#GG0000" is not a color`). Unknown keys produce warnings and are ignored. Missing `background` or `foreground` is an error. The same parser is used for files on disk, imports and pasted JSON.

## IPC

New `themes` domain on `window.electronAPI`:

- `themes.list()` → built-ins and custom themes with `{ id, name, builtIn, swatches, errors? }`
- `themes.get(id)` → the theme file
- `themes.save(theme)` → writes a custom theme (rejects built-in ids)
- `themes.delete(id)`, `themes.rename(id, name)`
- `themes.duplicate(id, newName)` → new custom theme
- `themes.importFromText(json)` / `themes.importFromFile()` (file dialog) → `{ theme, warnings }` or errors
- `themes.exportToFile(id)` (save dialog)
- `themes.onChange(cb)` → folder watcher events

The active theme id and typography go through the existing `config.update('appearance', …)`.

## Appearance settings tab

A new **Appearance** tab in `SettingsTabs`. The Theme select leaves General. Top to bottom:

1. **Theme picker.** A list of themes with a swatch strip each. The active one is marked. Actions: Duplicate (asks "Follow palette" or "Exact copy", see Pinned variables), Rename, Delete, Import (file picker, drag-and-drop onto the tab, or paste JSON), Export. Clicking a theme activates it.
2. **Palette.** A grid of the 13 slots. Each slot has a native color picker plus a hex field that accepts 8-digit hex. Empty slots show their fallback, dimmed.
3. **Regions.** A list of the six regions. Expanding one shows Background, Text, Muted text, Border and Accent. Claude responses has its four sub-areas nested. Each value can be a palette slot (dropdown of swatches) or a custom hex. Each property and each region has a reset.
4. **Advanced roles** (collapsed). Surfaces, text, borders, status, syntax, diff, ANSI, and highlight, using the same input.
5. **Typography.** UI font, Code font, then per-region font and scale.

- Built-in themes show everything read-only, with a banner: "Built-in theme. Duplicate to edit."
- Edits apply live to the real app.
- Edits to a custom theme autosave to its file after a 500 ms pause. **Revert** restores the file as it was when Settings opened.

## Hard-coded color cleanup

Inside the six regions, hard-coded Tailwind palette classes and hex values are replaced with theme variables (about 80 spots). The worst files are `sidebar/DateGroupedSessions.tsx`, `chat/PluginUiRenderer.tsx` and `chat/SessionContextPanel/*`. New variables are added to `cssVarMap.ts` where no existing one fits. Files outside the regions are left alone.

## Delivery

Four plans, each ending in a working app:

1. **Engine.** Theme types, color math, schema, derivation, `cssVarMap`, Default Dark and Default Light reproducing today exactly, applying the CSS, first-paint cache, `appearance.themeId` replacing `general.theme`, terminal and Mermaid wiring. No visible change.
2. **Theme files.** Themes folder store and watcher, `themes` IPC, native and VS Code import, export, and the Dark 2026, Light 2026 and Dracula Classic built-ins. A minimal theme picker in Settings so themes can be switched.
3. **Appearance tab and typography.** The full editor and the global font settings.
4. **Regions.** `data-region` roots, region overrides, per-region fonts and scale, and the hard-coded color cleanup.

Decided 12-12-2026 (Mike): the Regions editor and the per-region font and scale controls move from Plan 3 to Plan 4, so they ship when they have a visible effect. Plan 3's Appearance tab has the theme picker, palette, advanced roles with pinned variables, and the global UI and code fonts.

## Testing

- `derive.ts`: fallback chains, derived shades, roles and regions inheritance, `isDarkBackground`.
- `schema.ts`: valid files, missing required slots, bad colors, unknown keys, slot-name references.
- `cssVarMap.ts`: every variable in `index.css` `:root` is mapped (fails on unmapped additions).
- Built-ins: every bundled theme parses with zero errors and zero warnings.
- VS Code importer: JSONC with comments and trailing commas, palette fallbacks between keys, token rule specificity (longest prefix wins, later rule wins ties), descendant selectors ignored, a colors-only file and a tokenColors-only file, and the Dark 2026 and Light 2026 imports match their committed built-ins.
- Default Dark resolved through the pipeline reproduces today's `:root` values (snapshot), so switching to themes changes nothing visually.
- `configValidation`: `appearance` accepted and bad values rejected. `general.theme` is now rejected.
- Theme store (main): save, list, delete, rename, duplicate, reject built-in ids, watcher events.

## Open items

- Licenses (resolved 12-11-2026): Dark 2026 and Light 2026 come from VS Code, which is MIT, so they ship with Microsoft's notice. Bearded Theme is GPL-3.0, which can't be bundled in this MIT app, so it was replaced by Light 2026. Users can still import Bearded themselves.
- More sample themes from the user. VS Code theme files go through the importer. Anything else is converted by hand.
- Exact derivation percentages get tuned by eye against Default Dark and Default Light during implementation. The snapshot test pins the result.

## Appendix: Dracula Classic source values

Palette (official table): background `#282A36`, currentLine `#44475A`, selection `#44475A`, foreground `#F8F8F2`, comment `#6272A4`, red `#FF5555`, orange `#FFB86C`, yellow `#F1FA8C`, green `#50FA7B`, cyan `#8BE9FD`, purple `#BD93F9`, pink `#FF79C6`.

Decided 12-11-2026 (Mike): currentLine is #44475A, the official Dracula value. #6272A4 made hover the same color as comments and hid muted text on hovered rows.

Terminal colors (decoded from the Dracula Terminal.app profile):

| ANSI | Normal | Bright |
|---|---|---|
| black | `#282A36` | `#44475A` |
| red | `#FF5555` | `#FF6E67` |
| green | `#50FA7B` | `#5AF78E` |
| yellow | `#F1FA8C` | `#FFFFA5` |
| blue | `#BD93F9` | `#CAA9FA` |
| magenta | `#FF79C6` | `#FF92D0` |
| cyan | `#8BE9FD` | `#9AEDFE` |
| white | `#F8F8F2` (not in profile, uses foreground) | `#F8F8F2` |

The profile's own background (`#1E1F29`) and text (`#FFFFFF`) are ignored in favor of the official palette.
