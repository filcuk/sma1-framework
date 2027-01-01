# Changelog

All notable changes to **SMA1 Framework** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
for `FRAMEWORK_VERSION` in `app/version.js`.

## [Unreleased]

### Added

- Maintainer command `npm run upgrade:forks`: upgrade PRs now raise the fork’s `APP_VERSION` (`--bump patch|minor|major|none`, default `patch`), and `--release` tags the merged upgrades and creates their GitHub releases.

## [1.1.1] - 2027-01-01

### Added

- Maintainer command `npm run upgrade:forks` (framework repo only): upgrades every fork to a release tag and opens a PR in each, with a Claude agent adapting app code when needed (`--agent auto|needed|always|never`). Compares each fork’s pages in headless Chromium before and after the sync and reports new errors and large layout changes. Also supports `--version`, `--only`, and `--dry-run`. `init-app` removes it from new forks.

### Fixed

- Tabular input: a new column or row could get the same id as one passed in through `columns` / `rows` or `setData()` (for example `col-2`), so both shared their values and `getData()` returned them under the wrong column. New ids now skip existing ones, and repeated ids in supplied data are replaced (the first keeps its values).

## [1.1.0] - 2027-01-01

### Added

- Maintainer release script `npm run release:framework -- <X.Y.Z|major|minor|patch> [--dry-run] [--date YYYY-MM-DD]` (plus `--suggest`): bumps `FRAMEWORK_VERSION` and `framework.lock.json`, moves `[Unreleased]` into a dated section with compare links, regenerates the manifest, and runs verify / lint / test. Never commits, tags, or pushes. The `release-framework` skill now runs it; `init-app` removes it from new forks.
- Release workflow (`.github/workflows/release.yml`, framework repo only): pushing a `vX.Y.Z` tag checks it against `FRAMEWORK_VERSION`, the lock, and the CHANGELOG (`release:framework -- --check`), runs lint / test / verify, and creates the GitHub Release with the CHANGELOG section (`--notes`) plus GitHub's generated PR list.
- Page navigation: `data-no-page-nav` on a heading leaves it out of the nav list while keeping its `id`, copy link, and title number.
- Tabular input: reorder columns by holding a header label and dragging (Escape cancels), with **Move left** / **Move right** in the column menu, or with `moveColumn(columnId, { delta | toIndex })`. `onChange` reports `source: "move-column"`.
- Tabular input: reorder rows by holding the leading up / down control and dragging; clicking it still shifts the row by one.
- Tabular input: **Auto** column type (`type: "auto"`) that follows the column’s values and switches between text, number, and toggles after a cell is left. Column data now includes `resolvedType`. New `type-auto` icon.
- Tabular input: the row **remove** button is now a split control with **add row below** underneath; `addRow({ index })` inserts at a position.
- Tabular input: select a cell area by dragging, **Shift+click**, or **Shift+arrows**, and copy it with **Ctrl+C** or the **Copy** button.
- `initPopupMenu()` accepts an optional `onOpenChange(open)` callback.

### Changed

- Tabular input: clicking a column name starts renaming on release instead of on press, and selects the whole name.
- Tabular input: hovering a column header (or opening its menu) frames the whole column like the row hover, and the row frame has the same gap on all four sides.
- Tabular input column menu is a two-column grid with left / right actions side by side; **Add before** / **Add after** are now **Add left** / **Add right**.
- Tabular input: columns the user adds, pastes, or creates with reset (and `addColumn()` without a `type`) are `"auto"` instead of a fixed type. Code that reads `column.type` should use `column.resolvedType` for the concrete type.
- Tabular input: the row remove button no longer has the `btn btn-icon` classes; `.tabular-input-remove-row` is unchanged.

### Fixed

- Code block line hover highlight is clearly visible in both themes and with any accent (#90). It was tinted from `--code-bg` while the code sits on `--input-bg`, so the two nearly matched in dark theme.
- Code block line hover highlight also appears when line numbers are off, and lines up with the hovered line when syntax highlighting is off.
- Grid menus: arrow keys follow the visible layout when an item is disabled (a disabled item’s cell was not counted).
- Tabular input: pasting a range no longer changes the type of columns with a chosen type, including ones outside the paste (a text column of `007` became numbers).
- Tabular input: pasting a range over a focused number cell no longer keeps that cell’s old value.

## [1.0.0] - 2026-12-31

First stable release. From here on, `FRAMEWORK_VERSION` follows SemVer strictly for forks: breaking changes (renamed or removed APIs, markup or selector changes forks depend on, mandatory path moves) bump the major version.

### Added

- Tabular input: **Ctrl/Cmd+Shift+V** in a cell inserts the raw clipboard text into that cell instead of parsing it as a table.
- Tabular input text cells hold multi-line values: they are now single-row `<textarea>` elements that grow with their line breaks. **Shift+Enter** / **Alt+Enter** insert a line break (Enter still moves down), and Up / Down move between a cell's lines before changing row. Number and logical cells are unchanged. Fork CSS or scripts that target text cells as `input.tabular-input-cell` should use `.tabular-input-cell--text` (or `[data-tabular-input-cell]`).
- Clipboard helpers `pasteFromClipboard()` and `clipboardReadUsesPasteMenu()` in `app/utils/clipboard.js`: one Paste-button flow (read, plus Ctrl+V capture where needed) shared by code block and tabular input.
- Page navigation: `data-page-nav-label` on a heading overrides its nav link text. `initShell()` now returns `{ pageNav }` (the `initPageNavPanel` instance, or `null` when disabled) so apps can call `rebuild()` after adding or removing headings.

### Fixed

- Paste buttons (code block, tabular input) in Firefox and Safari: the browser’s own **Paste** menu still works, and the button now also accepts **Ctrl+V** at the same time with a “Click Paste or press Ctrl+V” hint. `readText()` no longer retries via `clipboard.read()` after a dismissed menu, which showed the menu a second time.
- Page navigation links stay in sync when a listed heading’s text or `data-page-nav-label` changes (previously the label was read once at build, so headings rewritten at runtime kept their load-time text).
- Tabular input paste parses TSV the way Excel writes it (quoted fields, `""` escapes, tabs and line breaks inside quotes), so a copied multi-line Excel cell pastes into one cell instead of splitting into rows. `isTabularClipboardText()` now treats a quoted single cell as a single-cell paste, and the unquoted value goes in at the caret.

## [0.15.1] - 2026-12-31

### Fixed

- Emoji such as `⬜` (U+2B1C) render as colour emoji in code blocks instead of an outlined text glyph from the monospace font (Cascadia Code on Windows). `body` and the code block `pre` / editor now use `font-variant-emoji: unicode`, so emoji-default characters prefer the emoji font while text-default ones (`©`, `™`, `↔`) stay text. Browsers without `font-variant-emoji` keep the previous rendering.

## [0.15.0] - 2026-12-31

### Changed

- Agent rules moved from `.cursor/rules/*.mdc` to Claude rules under `.claude/rules/*.md` (always-on rules have no frontmatter; scoped rules use `paths:`). `conventional-commits.mdc` dropped. Forks: `npm run sync:framework -- --prune` installs the new rules and deletes the old `.mdc` files (manifest `agent.rulesPreviousFiles`).
- Added maintainer-only `.claude/rules/framework-only.md` (not synced; `init-app` deletes it in new forks).
- Prism core updated to 1.30.0 (fixes DOM clobbering via `document.currentScript`, CVE-2024-53382); Python and line-numbers files are unchanged upstream. `code-block.js` now exports `PRISM_VERSION` and documents the vendor refresh steps.
- Toast UI Editor updated to 3.2.3 (final upstream release; hardens WYSIWYG rendering against injected `rawHTML` elements). Upstream is now archived / unmaintained.
- Three.js updated to 0.188.0. Upstream no longer publishes `*.min.js` builds (r186), so `three.module.min.js` / `three.core.min.js` now come from jsDelivr's minification with the core import specifier pointed at `three.core.min.js`; file names and import maps are unchanged. Refresh steps in `app/vendor/three/README.md`.
- **Breaking (charts):** TanStack Charts updated from 0.9.0 to 1.7.2 (stable 1.x compatibility contract; same `d3-scale` 4.0.2 / `d3-shape` 3.2.0 pins and import map). Chart definitions must move root `x` / `y` options under `scales: { x, y }` (both entries required; `null` for an unused dimension) — otherwise `defineChart` throws "Chart scales must define reserved `x` and `y` entries". Demo and `USAGE.md` updated; forks that author charts must update their definitions when migrating.
- **Breaking (diagrams):** Mermaid updated from 11.16.1 to 13.0.0 (v13 core rewrite; `initialize` / `render` usage and `securityLevel: "strict"` unchanged). The vendored plain `mermaid` build no longer renders math in labels (`$$…$$` shows as TeX), Font Awesome icons, or HTML labels — those are separate `@mermaid-js/mermaid-max` plugins. Diagrams use Mermaid’s new default look. Chunks moved from `app/vendor/mermaid/chunks/mermaid.esm.min/` to `app/vendor/mermaid/chunks/`; forks using diagrams should delete the old `chunks/mermaid.esm.min/` folder after syncing (sync does not prune files under a vendored directory).

### Fixed

- Code block line-number gutter (and sticky editor / surface actions) no longer paints over dropdown menus opened from a neighbouring low `z-index` stacking context: `.code-block-body` now uses `isolation: isolate`. `.image-preview` isolates its meta / surface-action layers the same way. (Model / toolpath previews are left unisolated because their fixed rendering-mode menu must escape the host.)

### Security

- Rich text editor no longer sends Toast UI usage statistics (a Google Analytics beacon with the page hostname) on every editor init: `initRichTextEditor` passes `usageStatistics: false` unless you opt in with `usageStatistics: true`.

## [0.14.0] - 2026-09-06

### Added

- Field validation: simple presets (`email`, `number` + min/max, `noSpaces`, `alphanumeric`, `required`) plus `registerValidator` / function rules in [`app/utils/field-validation.js`](app/utils/field-validation.js). Opt-in via `data-validate` / `initFieldValidation(s)`; optional `.field-error` messages; format checks after blur by default. Do not also wire `initRequiredField` on the same field.
- Input adornments: display-only muted prefix/suffix (units), uppercase transform, and fixed decimals on blur in [`app/utils/input-affix.js`](app/utils/input-affix.js) (`data-input-prefix` / `-suffix` / `-uppercase` / `-decimals`).
- Segmented control muted variant (`.segmented-control--muted`): light selection on a flush surface track (theme-like), with standard accent hover border and exit animation.
- Control glow: opt-in attention cue (`.control-glow`) with accent / danger / success tones, optional custom `--control-glow-color`, soft breathe + shine (static under `prefers-reduced-motion` or `.control-glow--static`). Optional `maskIcon` / `setControlGlowMask()` masks shine to a catalogue icon glyph. Core footer storage shield uses a success glyph-masked glow by default (danger when storage is disabled). Helpers in [`app/utils/control-glow.js`](app/utils/control-glow.js); styles in [`app/css/controls-glow.css`](app/css/controls-glow.css). Demo: second Copy button and slim Danger.
- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Dropdown / toggle-dropdown fixed positioning: `fixed` / `fixedAlign` on `initDropdown()` / `initToggleDropdown()`, or `data-dropdown-fixed` / `data-dropdown-fixed-align` on the host — escapes `overflow: hidden` (e.g. model preview overlays).
- Tooltip placement anchor: `data-tooltip-anchor` (CSS selector), plus `openTooltip(target, { text, anchor, … })` and `updateTooltip({ text })`, so tip copy can change (e.g. menu items) while staying fixed on another control (e.g. an icon dropdown trigger).
- Toggle track size tokens (`--toggle-track-height` / `--toggle-track-width`, slim track and thumb tokens) in [`tokens.css`](app/tokens.css). `.panel-row--end` bottom-aligns labeled fields and optically centres bare toggles on the control line without growing stacked `.toggle-group` rows. Code-block toolbar extras (`.code-block-toolbar__extras`) centre injected chrome and densify toggle labels for slim toolbar type — see `USAGE.md` / `DESIGN.md`.
- Optional button fixed width (`.btn-fixed` + `--btn-width`), content alignment (`.btn-align-start` / `-center` / `-end`), and trailing labeled icons (`.btn-icon-end`); defaults remain content-sized, centred, and leading-icon.
- Required fields: `.field.is-required` adds a red label asterisk; [`app/utils/required-field.js`](app/utils/required-field.js) syncs `aria-required` / empty `aria-invalid` (and optional native `required`) via `initRequiredField(s)` / `setFieldRequired()` / `syncRequiredField()`. `.input` / `.textarea` and `.btn.dropdown-trigger` pick up the shared error border. Demo multi-line input is required.
- Tooltip layout options: `data-tooltip-max-width` (CSS length / `none` / `match` to equal the trigger width; default `16rem`), `data-tooltip-nowrap` (single line), and `data-tooltip-offset` (px gap from trigger; default `8`). Same `maxWidth` / `nowrap` / `offset` on `flashTooltip()` and `showPersistentTooltip()`.
- Model and toolpath preview optional auto-rotate (`data-*-preview-animation`) with a floating play/pause control; off by default. `animationPlaying` / `data-*-preview-animation-playing` choose the initial state; `setAnimationPlaying()` / `getAnimationPlaying()` update it at runtime. Apps can hook custom motion with `onAnimationFrame` / `setOnAnimationFrame()` and optionally disable the built-in orbit via `animationAutoRotate` / `setAnimationAutoRotate()`. Starts paused under `prefers-reduced-motion`. Demo: mesh plays; toolpath starts paused.
- Framework `play`, `pause`, and `stop` icons from Material Icons Round (`round-play-arrow`, `round-pause`, `round-stop`).
- Framework `file` icon from Material Icons Round (`round-insert-drive-file`) for the leading glyph on file row mains.
- Framework `remove-circle` icon from Material Icons Round (`round-remove-circle`) for file remove segments.
- Toolpath preview travel-move hover toggle (on by default; `data-toolpath-preview-travels="false"` hides gray paths; `data-toolpath-preview-travel-toggle="false"` removes the control). Framework `visibility` / `visibility-off` icons from Material Icons Round.
- G-code toolpath parser tessellates XY-plane `G2` / `G3` arcs (I/J or R, including helical Z). Unsupported arc planes or invalid arc parameters emit a single `unsupported geometry` warning, which the toolpath preview appends to the meta strip.
- Toolpath preview maximum-layer hover slider (shared `.slider--hover`; on by default, `data-toolpath-preview-layer-slider="false"` to disable; left-aligned in the action strip). Demo uses the built-in control instead of a panel stepper.
- File dropzone enforces `data-file-accept` by default (browse / drop / `setFiles`); set `data-file-accept-filter="soft"` for advise-only. `onError` receives `reason: "accept"` | `"max"`.
- File dropzone `setFiles()` for programmatic selection (same path as drop / browse; triggers `onFiles`).
- Dependency-free STL mesh helpers: create a box mesh and encode, decode, or download binary/ASCII STL files.
- Interactive Three.js model preview with orbit controls, automatic camera fitting, responsive resizing, and theme support.
- Model preview meta strip (size, triangles, vertices, volume, surface area, objects, `metaExtra`) with `hover` / `always` / `not-hover` / `never` visibility.
- Model and toolpath preview maximise controls via expandable-surface, with action visibility `hover` / `always` / `never`. Optional home (reset view) hover control (`data-*-home`, `resetView()`); framework `home` icon from Material Icons Round.
- G-code and bgcode metadata parser for duration, filament, nozzle, slicer, and printer details.
- G-code and bgcode toolpath parser and Three.js preview with extrusion/travel lines and layer filtering.
- Toolpath preview meta strip (segments, layers, current layer, `metaExtra`) with `hover` / `always` / `not-hover` / `never` visibility, matching mesh and image preview.
- Image and toolpath preview hover meta use `:focus-visible` instead of `:focus-within`, so mouse focus no longer leaves the strip stuck visible after the pointer leaves.

### Changed

- Footer theme toggle is a muted segmented control (`.segmented-control--muted`) with Light / Dark / System tooltips, instead of bespoke `.theme-toggle` markup. Segmented control is always shipped with the shell.
- Dialog and popover dismiss controls match the file fullscreen overlay close (bordered surface button + `clear` icon) instead of a text `×` / slim icon button.
- About dialog demo drops Huh? / Uhh… stages; the footer link is **Repository** and shows immediately when no stages are present (`data-about-final`). Progressive stages remain optional in `initAboutDialog`.
- Hover/focus tooltips no longer show on disabled controls by default (`disabled`, `aria-disabled="true"`, or a host `*--disabled` class). Opt in with `data-tooltip-when-disabled`. Timer and persistent tips are unchanged.
- Slider thumb is centred on the track value (overhangs the track at min / max) instead of keeping the thumb fully inside the track ends.
- File rows with upload enabled clear to an empty upload placeholder on remove by default (`removeMode: "clear"` / `data-file-remove-mode`); use `detach` to remove the row. Optional `emptyLabel` / `data-file-empty-label`. Cleared slots hide download / remove segments, promote the main segment to upload, and set main-segment tooltips for download / upload / remove actions. Action segments tip **Download** / **Upload** / **Replace** / **Remove**. When only one action is active, the row collapses to a single control (icon on the main).
- Large `.file--large` hosts hide the drop prompt when the selection is full by default for single-file mode (`hidePromptWhenFull`; multi-file keeps the prompt). Set `data-file-hide-prompt-when-full` / `hidePromptWhenFull` to override.
- **Breaking (pre-release):** Expand and accordion panels animate their height: a closed panel stays in the layout as a zero-height grid (`inert` + `aria-hidden`) instead of getting `hidden`. Panel content must be a single `.expand-body` / `.accordion-body` or `.disclosure-clip` child. Padding, `display`, or several children directly on `.expand-panel` / `.accordion-panel` leave the closed panel visible; move them onto content inside the wrapper. _(Note added after release.)_
- **Breaking (pre-release):** `file-download` and `file-dropzone` are replaced by unified `.file` / `initFile()` — segmented rows, `.file--large` dropzone, and `.file--fullscreen` page-drop overlay. `downloadFile()` and accept helpers live in [`app/components/file.js`](app/components/file.js). Old `.file-download*` / `.file-dropzone*` markup and APIs are removed.
- Model and toolpath preview home control eases in spherical orbit space (radius / angles), matching OrbitControls motion and avoiding the mid-flight Cartesian zoom dip; snaps when `prefers-reduced-motion`.
- Image preview meta visibility gains `not-hover` (parity with mesh / toolpath); hover action strip uses `data-image-preview-actions` (`hover` / `always` / `never`) with `:focus-visible` instead of `:focus-within`; `metaExtra` / `setMetaExtra()` accept a string array.

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Button icons align consistently: labeled buttons use a child `data-icon` host (or `createIcon` + `.btn-icon-svg`); icon-only stays on `.btn-icon`. Shared gap, `display` / `flex-shrink`, and size rules live in `controls-buttons.css` (labeled glyphs 1rem; icon-only 1.25rem / slim 1rem). Hover alternate icons via `data-icon-hover` / `createIconSwap()` (`.btn-icon-swap`); click / pressed alternate icons via existing `initToggleButton` `data-toggle-button-icon-off` / `-on`.
- G-code metadata now prefers exact slicer fields, so nozzle, layer height, filament quantities, and duration are not overwritten by unrelated settings; the demo also shows filament metres and perimeters.
- File fullscreen overlay keeps dragover highlight for the whole file drag (CSS previously only styled `.file--large.is-dragover`), hides the browse secondary line while drag-activated, and ends the session on window leave / `dragend`. Strict `accept` shows reject chrome (`is-drag-reject`, forbidden cursor) on incompatible drags for fullscreen, large dropzones, and drop-active rows.
- Manually shown `.file--fullscreen` overlays are dismissible by default (backdrop click + close control); opt out with `fullscreenDismissible: false` / `data-file-fullscreen-dismissible="false"`. Drag-activated sessions hide dismiss chrome.
- Expand supports `.expand--full` for panel-width disclosures (no `max-width: 32rem` cap). Panel splits followed by `.panel-follow` no longer bleed their bottom margin into that content.

## [0.13.6] - 2026-08-29

### Changed

- Maximised image preview is larger.

### Fixed

- Code block regression that left a gap at the end of the block, and conflicts between multiple code blocks on one page.

## [0.13.5] - 2026-08-29

### Changed

- Maximised code block view is larger.

## [0.13.4] - 2026-08-29

### Fixed

- Code block alignment issues.

## [0.13.3] - 2026-08-28

### Added

- Code block line highlight and line selection, with a selection border indicator.
- Image preview custom meta option.
- Always-applied framework ownership rule for app agents; improved `manage-color` skill guidance.

### Fixed

- Code block: triple-click selects all, view-mode selection style, and intermittently unresponsive scrollbar.
- Image preview reports SVG dimensions correctly.
- Shell parameter now disables page navigation as documented.
- Colour picker no longer closes when selecting text in its inputs; static control alignment in menus.

## [0.13.2] - 2026-08-26

### Fixed

- Code block view/select with line numbers: horizontal scrollbar sits flush with the block (padding moved from `pre` onto `code` / gutter rows so the scrollport fills the block). Edit mode was already correct via the inset textarea.

## [0.13.1] - 2026-08-26

### Fixed

- Anchored popovers hide while their target is fully off-screen (instead of clamping to a viewport edge) and show again when the anchor returns.

## [0.13.0] - 2026-08-25

### Added

- Dropdown auto grid: `data-dropdown-grid-min` (and related `data-dropdown-grid*` attributes) switch long menus to a multi-column layout; `data-dropdown-grid="false"` keeps a single column. Footer **also see** and **combobox** lists use the same grid (`data-combobox-grid*`, `alsoSeeMenuColumns()`).
- Banner style variations (`banner-question`, `banner-example`, `banner-quote`, `banner-tip`) reuse warning, important, note, and success tokens; optional rotation via `data-banner-variations`, `data-banner-rotate`, and `setBannerVariation()`.
- Heading links can be disabled per app (`initShell({ headingLinks: false })` or `data-no-heading-links` on `<html>`) or per heading (`data-no-heading-link`).
- `migrate-framework` asks whether to check new changelog additions against local app workarounds and offers each match individually to switch onto the framework API.
- Button label flash helpers ([`app/utils/button-label.js`](app/utils/button-label.js)): `.btn-label-flash` + `prepareButtonLabelFlash()` / `flashButtonLabel()` for in-place Copy → Copied feedback; `lockWidth` auto-measure defaults on (pass `false` to skip). Code block and tabular input labeled clipboard actions use this pattern.
- Click press feedback for enabled toggle buttons, menu items, combobox options, and chips via `:active` tint (combobox options use `.is-pressed` because option `mousedown` `preventDefault` keeps the input focused and suppresses `:active`). Extended to file dropzone, colour-set swatches, table sort, legend chips, segmented control, pagination, tabs, and theme toggle; hover mixes use `--control-hover-mix` where they were still hardcoded.
- Tutorial scripts accept `when` on steps and nested `{ when, steps }` groups. Navigation and `Step {n} of {N}` follow currently showable steps (eligible `when` and resolvable target).

### Changed

- Renamed technical identifiers from `template-*` to `framework-*` (e.g. `framework.lock.json`, `FRAMEWORK_VERSION`, `npm run sync:framework`, `migrate-framework` / `release-framework` skills, `icons-framework.js`, `app/css/framework.css`).
- Segmented control default height matches standard buttons (`--control-height`); add `.segmented-control--slim` for the previous compact size.

### Fixed

- Tutorial navigation (`next` / `back` / `goTo` / `start`) uses one showable-step resolver (`when` + resolvable target). Back over a missing target no longer ends the tour; `goTo(i)` jumps to the nearest showable step instead of walking a one-way ray that could stop the tour.
- Dropdown / combobox / also-see auto grid stores column count on `data-grid-cols` (not an inline custom property), so the also-see narrow-viewport single-column rule can apply. Grid keyboard and selection joins follow visual columns across full-span group rows.
- Corrected **Available features** module paths in `USAGE.md` (pre-move `app/*.js` links). Clarified heading-link disable order and also-see `accent` vs `accentHover` roles.
- Press feedback hover / selected fills use `--control-hover-mix` / `--control-selected-mix` (no hardcoded 6% / 12%). Selected `.btn-toggle:active` uses `--control-press-mix`. Dropped dead `.combo-menu-item` selectors from grid-only menu rules.
- Combobox hosts elevate with `.is-popup-open` while the suggestion list is open (same stacking fix as dropdown / combo). Table row hover, time-picker duration mode, slim-size APIs, and tri-state cycle scope documented in `USAGE.md` / `DESIGN.md`.
- Date / time / duration field CSS shares one trigger, popup shell, icon, and quick-action bar block in `controls-fields.css` (duration popups reuse `.time-picker-popup`).
- Documented time-panel **00:00** / **Now** defaults per host (standalone time picker, duration mode, duration input, date+time combined picker).
- Banner rotation requires `data-banner-expire`; `hideBanner()` resets to the first variation. `prepareButtonLabelFlash()` defaults `lockWidth` to on. Section panel inner gaps use `--panel-gap`.

## [0.12.3] - 2026-08-19

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Dropdown and combo menus elevate their host while open so lists paint above neighbouring code-block gutter chrome (replaces the fixed-position approach in 0.12.2).
- Fixed popup menus no longer stretch to full viewport width (`min-width: 100%` on `position: fixed`).

## [0.12.2] - 2026-08-19

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Data table row hover uses one outer accent border per row instead of a box around every cell.
- Tabular input logical columns use the slim toggle (`.toggle--slim`) instead of a checkbox.

### Changed

- Tabular input copy tooltip reads “Copy in tabular format”; column rename tooltip reads “Select to edit”.
- Tabular input reset button uses danger styling (`.btn-danger`).

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Dropdown, combo, and toggle-dropdown menus use fixed positioning so lists escape stacking and overflow clipping (e.g. above code-block gutter chrome).
- Tabular input top-row selection spacing — header gap row replaces padding on the first body row.

## [0.12.1] - 2026-08-18

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Also-see links accept a theme pair (`accentLight` / `accentDark`, and the same for hover) as well as a single `accent` / `accentHover`; the pair wins and a missing side clones the other.

## [0.12.0] - 2026-08-16

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Custom time picker popup — independently wrapping hour / minute / optional second columns, block selection in the editable field, 00:00 / Now quick actions, and keyboard navigation; framework `clock` icon (`ic:round-schedule`).
- Slim toggle variant (`.toggle--slim`) — thin track with an oversized overhanging thumb and no icon; Forms demo and USAGE docs.
- Toggle button (`initToggleButton` / `initToggleButtons`) — `.btn-toggle` pressed state with optional next-action label/icon swapping; `data-toggle-button-always-active` keeps the default button appearance for controls where both states are actions; Actions demo shows pressed-state and swapping icon toggles at standard and slim sizes.
- Legend (`initLegend` / `initLegends`) — coloured category chips for charts and code highlights; eight numbered palette slots; optional toggle and `data-tooltip`; demo under Chips.
- Footer “also see” links accept optional per-app `accent` and `accentHover` hex colours in remote JSON or local config, scoping menu hover highlights to the destination app.

### Changed

- Date picker time mode now pairs the calendar and time panel side by side with one full-width Today / Now action bar; Today selects `00:00`, while Now selects the current date and time.
- Duration input uses the shared popup in duration mode with two-way field synchronisation, optional seconds, independent popup-column wrapping, and a 00:00 reset action.
- Anchored menus, combobox lists, and date / time / duration / colour popups share a one-popup-at-a-time registry (with grouped colour set + picker support).
- Checked and mixed checkboxes use an inset `--surface` face (rounded square when checked, disc when mixed) on an accent fill to match the toggle thumb — no check / minus glyphs. Radio selected dots use the same 2px inset and `--surface` face. Checkbox and radio snap into the selected state and ease out over `--control-hover-ms`, matching other controls.

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Time field block selection occurs on pointer press without briefly showing a text caret; quick actions close standalone popups and duration popups anchor to their fields.
- Duration input: clicking the control background (padding or separators) focuses and selects hours, matching native `type="time"`.
- Selected radio dots and toggle thumb glyphs no longer rest inside a transform (radio uses `transform: none` when checked; thumb icons centre with insets and `margin: auto`), so they rasterize on whole device pixels instead of drifting about a pixel off centre at some scroll positions and display scalings.
- `.panel-split` vertical rules now meet an adjacent `.panel-divider` instead of stopping ~1.6px short: next to a rule the split bleeds by the panel gap plus the new `--panel-divider-margin` token rather than one panel padding.
- Sticky section headings no longer flash a transparent background on reload before the pinned fill applies.
- Tutorial popover placement stays stable while scrolling / resizing during a step.
- Legend chip hover styling aligns with other selectable chips.

## [0.11.0] - 2026-08-12

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Diagrams (`initDiagram` / `initDiagrams`) — thin Mermaid (`mermaid@11.16.1`) text→SVG host; vendored ESM entry + chunks under `app/vendor/mermaid/`; light/dark theme re-render; empty `update({ source: "" })` clears the canvas; Specialised demo sequence beside the bar chart.
- Charts (`initChart` / `initCharts`) — thin TanStack Charts (`@tanstack/charts@0.9.0`) SVG host; vendored ESM under `app/vendor/tanstack-charts/` plus `d3-scale` / `d3-shape` bundles and a demo import map; Specialised demo bar chart after Editors.
- Agent rule [`.cursor/rules/vendor.mdc`](.cursor/rules/vendor.mdc) — vendor bytes in `app/vendor/`; components own single-consumer access; shared accessors only in `app/utils/` when two+ components need them.
- `app/utils/sanitize-svg.js` — SVG sanitizer for image-preview `setSvg` (keeps SMIL `animate*`; strips scripts / event handlers).

### Changed

- Merged Toast UI vendor accessors into `rich-text-editor.js` and removed `app/components/toastui-editor.js` (components own single-consumer vendor access; see `.cursor/rules/vendor.mdc`).

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Popover initial focus prefers primary / footer actions over Close; `trapFocus` option and `setTrapFocus()` so interactive tutorial steps can Tab to the spotlight target.
- Colour picker `rgbaFromHex` / `setValue` reject invalid hex instead of falling back to brand blue; SV/SL plane supports arrow keys / Home / End and `aria-value*`.
- Image preview sanitizes `setSvg` markup before injection; pre-existing markup `<img>` children get `sourceUrl` so download works.
- Colour set / colour picker `data-*-init` guards skip already-initialised hosts (including nested partners) on bulk `initColorSets` / `initColorPickers`.
- About dialog moves focus to `data-about-final` (else close) after the last Huh? stage; `destroy()` removes the confused-button listener and forwards `initDialog.destroy()`.

## [0.10.0] - 2026-08-09

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Colour set (`initColorSet`) — named palette gallery (popup or embedded); built-in sets as one module each under `app/components/color-set/sets/`; shared colour math in `app/utils/color.js`; swatches use `--control-height-micro`.
- Colour picker (`initColorPicker`) — HSV/HSL plane + hue slider, RGB/CMYK/alpha via shared `initSlider`, HEX field; format switch changes the visual; optional adjacent colour-set panel (palette icon toggle on the value row).
- Framework icon `palette` (`ic:round-palette`).
- Colour input `openOnClick` / `data-color-input-open` (`none` \| `picker` \| `set` \| `both`) with `openTrigger` / `data-color-input-open-trigger` (`either` default \| `swatch` \| `input`) — opens a nested or passed colour set / picker and keeps values in sync.
- `--control-height-micro` token (half of `--control-height`) for compact colour swatches and similar micro controls.
- Image preview (`initImagePreview`) — checkerboard host for SVG / image URLs / Blob; optional maximise icon and click-to-expand via expandable-surface (`data-image-preview-maximize`, `data-image-preview-expand-on-click`); optional floating download and muted dimensions / file-size / SMIL frame + duration meta (`data-image-preview-download`, `data-image-preview-dimensions`, `data-image-preview-file-size`, `data-image-preview-frames`, `data-image-preview-duration`); meta strip visibility via `data-image-preview-meta` (`hover` default, `always`, `never`).
- Expandable surface: `data-expandable-surface-click` (toggle on surface click) and `data-expandable-surface-control="false"` (omit floating maximise button).
- Manifest **schema v2**: hashed Cursor agent skills/rules, `agent` catalogue, empty `deprecated` / `retired` lifecycle maps, and lock `skills` selection (`*` / `-id`).
- `sync:framework --prune` to remove `previousFiles` / retired paths when safe (skips if still referenced from app-owned files).
- USAGE section **Framework lock, manifest, and upgrades** documenting versions, lock/manifest, sync/verify, ids, deprecate→retire, and forking skills.
- Popover (`initPopover`) — anchored speech-bubble card with a notch, title, body, and actions; pure `computePopoverPlacement` for flip/clamp positioning.
- Tutorial (`initTutorial`) — guided spotlight tour over a JS step script (back / next / close); multiple scripts per page with one active at a time; optional interactive steps (`advanceOn: "click"`).
- About dialog (`initAboutDialog`) — tagline “What?” opener with progressive Huh? / Uhh… simplification stages declared in markup (`data-about-stage`, `data-about-next-label`, `data-about-final`), same pattern as [pqm-stepper](https://github.com/filcuk/pqm-stepper); demo on `demo.html`.
- Optional automatic title numbering (`data-title-numbering` / `setTitleNumbering`) — hierarchical `1.` / `1.1.` / `1.2.1.` prefixes on outline headings; demo toggle beside sticky chrome.
- Callout cards (`.callout`) — accent-edged tip panels for standing information (CSS-only; former content-tier header chrome).
- Agent lifecycle skills under `.cursor/skills/` (init-app, migrate-framework, sync-shell, restore-component, finalize-app, author-component, release-framework, handle-assets, health-check).
- Shared `.cursor/skills/_shared/component-map.md` and `invariants.md` for trim/restore/migrate.
- `framework-manifest.json` (SHA-256 per distributable `app/` file, component graph, app-owned paths) generated by `npm run manifest:framework` from `scripts/lib/framework-catalogue.mjs`.
- `framework.lock.json` plus `npm run sync:framework` / `npm run verify:framework` for versioned 1:1 component sync (local `--from` or GitHub tag tarball).
- Lifecycle skills (`migrate-framework`, `restore-component`, `health-check`, `release-framework`, …) driven by lock + sync/verify; releases require git tag `vX.Y.Z`.
- Colour input alpha variant (`data-color-input-alpha` / `alpha: true`) for `#RGBA` / `#RRGGBBAA`.
- Also-see `order` on topics and links; embedded `iconSvg` / `iconSvgLight` / `iconSvgDark` (sanitized inline SVG).
- Combobox multi-select variant (`data-combobox-multi` / `multi: true`): comma-separated labels in the input and a selection-count badge.
- Time picker (`initTimePicker`) — time of day without a date.
- Duration input (`initDurationInput`) — segmented hours:minutes (optional seconds).

### Changed

- Soft verify for agent skill/rule drift (`agentModified` / `agentMissing` does not fail CI); hard verify remains for catalogue `app/` hashes.
- Rich text editor Markdown / WYSIWYG switch uses the framework segmented control (Toast UI’s native mode tabs are hidden).
- Heading outline: site `h1`, tier `h2.segment-title` (was `.content-tier-title`), section `h3.section-title` (was `h2.section-heading`). Page nav and heading links default to `main :is(h2, h3)[id]`.
- Content tier headers are plain larger titles with an underline instead of accent-edged cards (card chrome moved to `.callout`).
- Sticky chrome stacks site header, tier header, and section headings; pinned bars fade in gap fill and a single edge hairline/shadow (`data-sticky-stuck` / `data-sticky-stuck-edge`) instead of always-on cover strips.
- Split inline icons into `icons-framework.js` (catalogue), `icons-app.js` (fork-owned, empty here), and merging `icons.js` (public API unchanged).
- Split styles into fork-owned `styles.css` / `css/app.css` and framework partial index `css/framework.css`.
- Toggle dropdown selection count uses a **badge** on the trigger instead of appending `(n)` to the label text.
- Renamed the hex colour field component from colour picker to **colour input** (`color-input` / `initColorInput`) so “colour picker” can mean a future spectrum selector.
- Also-see menu lays topics out full width on a shared grid, choosing the column count that leaves the fewest empty cells.
- Banner borders again use `--banner-*-border` tokens (no `color-mix`); warn / info / note / important / success borders align with their text colours in light and dark. `--banner-error-border` is unchanged (shared as the danger accent on buttons and invalid fields).
- Success banner text/border retune (`#1f8c40` / `#4ac25c`) also affects `.tooltip--success`, which uses the same tokens.

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Rich text editor toolbar icon bleed — match Toast UI’s 1px border to the toolbar/`--code-bg` hover fill and clip the sprite to the padding box.
- Rich text editor content panes use `--input-bg` (same as `.input` / `.textarea`); toolbar stays on `--surface`.
- Sticky site-header border disappearing under the sticky cover strip once pinned.
- Sticky section/tier cover strips masking content while headings were still in flow.

## [0.9.0] - 2026-07-26

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- App icon modes: light/dark pair or single logo via `APP_ICON_SRC` / `__MICROAPP__` (`appIcon`, `appIconLight`, `appIconDark`).
- Improved related-links (also-see) icon handling for light/dark assets.

## [0.8.0] - 2026-07-26

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Remote `alsoSeeUrl` JSON for the footer related-apps menu, with local `alsoSee` fallback.
- Also-see topic whitelist (`alsoSeeTopics`).
- Tabular input copy/paste options (in-place and replace), wider canvas breakout, and related demo/docs/tests.

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Also-see menu opening under the page body.
- Tooltip appearing when removing tabular-input columns.
- Missing icon placeholders for new actions.

## [0.7.0] - 2026-07-25

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Tabular input (editable typed grid, row/column controls, clipboard helpers, keyboard nav).
- Badge and chips components.
- Footer related-apps (“also see”) menu.
- Sticky site header and sticky section headings.
- Tri-state toggle and tri-state checkbox.
- Theme / colour documentation blocks in the demo.
- Progress bar error and disabled states; optional shine.
- Dropdown menu group headers and richer dropdown demos.

### Changed

- Control reorganisation and header styling (including header bottom border).
- Improved table interaction and input filtering.

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Sticky header blocking content and sticky interaction issues.
- Dropdowns remaining open incorrectly.

## [0.6.0] - 2026-06-29

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Colour picker, data table, rich text editor (Toast UI + merged-cell plugin).
- Spinner, progress bar, pagination, segmented control, toggle.
- Slider, stepper, progress indicator.
- Reworked demo layout and clearer page-nav category headers.

### Changed

- Codebase review refactor: components under `app/components/`, shell under `app/shell/`, utils under `app/utils/`; demo modules reorganised.

### Fixed

- Hover tooltips dismiss on pointer-up away from tip sources, and focus tips require `:focus-visible` so mouse / programmatic focus (e.g. closing a dropdown) does not leave a stuck tip.
- Icon-only `.btn.btn-icon.dropdown-trigger` keeps centred glyphs (labeled triggers stay start-aligned).
- Progress indicator buttons, table checkbox alignment, page jumps on reload.
- Date picker calendar week start (Monday) and assorted demo polish.

## [0.5.0] - 2026-06-28

### Added

- Framework `cube` icon from Material Design Icons (`mdi:cube-outline`).
- Model-preview **Rendering** hover dropdown (`data-model-preview-rendering`): shaded / wireframe / ghosted / x-ray / arctic modes with `setRenderingMode()` / `getRenderingMode()`.
- Initial framework: theme toggle, layout shell, buttons, banners, tooltips, dialogs.
- Code blocks (Prism), expandable surfaces, page navigation, heading links, external-link icons.
- Section panel, toolbar, USAGE.md, disclaimer, SemVer `FRAMEWORK_VERSION` / `APP_VERSION`.
- Checkbox, expand, tabs, combo / dropdown / toggle-dropdown.
- File dropzone and file download.
- Accordion, date/time picker, combobox.
- Radio and related form control polish; banner lifetime / expire indicator.

[Unreleased]: https://github.com/filcuk/sma1-framework/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/filcuk/sma1-framework/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/filcuk/sma1-framework/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/filcuk/sma1-framework/compare/v0.15.1...v1.0.0
[0.15.1]: https://github.com/filcuk/sma1-framework/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/filcuk/sma1-framework/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/filcuk/sma1-framework/compare/v0.13.6...v0.14.0
[0.13.6]: https://github.com/filcuk/sma1-framework/compare/v0.13.5...v0.13.6
[0.13.5]: https://github.com/filcuk/sma1-framework/compare/v0.13.4...v0.13.5
[0.13.4]: https://github.com/filcuk/sma1-framework/compare/v0.13.3...v0.13.4
[0.13.3]: https://github.com/filcuk/sma1-framework/compare/v0.13.2...v0.13.3
[0.13.2]: https://github.com/filcuk/sma1-framework/compare/v0.13.1...v0.13.2
[0.13.1]: https://github.com/filcuk/sma1-framework/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/filcuk/sma1-framework/compare/v0.12.3...v0.13.0
[0.12.3]: https://github.com/filcuk/sma1-framework/compare/v0.12.2...v0.12.3
[0.12.2]: https://github.com/filcuk/sma1-framework/compare/v0.12.1...v0.12.2
[0.12.1]: https://github.com/filcuk/sma1-framework/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/filcuk/sma1-framework/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/filcuk/sma1-framework/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/filcuk/sma1-framework/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/filcuk/sma1-framework/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/filcuk/sma1-framework/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/filcuk/sma1-framework/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/filcuk/sma1-framework/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/filcuk/sma1-framework/releases/tag/v0.5.0
