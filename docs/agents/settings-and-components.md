# Settings tabs, `Setting` rows and components

- **Two settings-row departures are fixed, and four members are new** (2026-09-17, read in Obsidian 1.14.2's
  `app.js`). `Setting.setTooltip` writes its `aria-label` on `nameEl`, not on `settingEl` — Obsidian tooltips the
  name element (`JM(this.nameEl, …)`) — so a consumer reading the row's tooltip was looking at the wrong element.
  `ButtonComponent.setWarning` no longer adds `mod-warning`, a class the app never adds anywhere: Obsidian
  implements it as `setDestructive().setCta()`, so the button ends up with `mod-destructive` and `mod-cta`. Both
  are public API, so a test that pinned the old answer was pinning something Obsidian does not do.
  - Four members `obsidian-typings` declares now have real behavior instead of throwing.
    `ButtonComponent.setLoading(loading)` toggles `mod-loading`, the same class a pending click handler carries.
    `Setting.setNoInfo()` hides `infoEl`. `Setting.setAction(callback)` and `Setting.setNavigable(callback)` make
    the whole row clickable — `mod-action` / `mod-navigable` plus `tappable`, with `setNavigable` also appending a
    `setting-item-chevron` div whose `data-icon` records `lucide-chevron-right`, the icon convention the component
    mocks already use.
  - **Drive such a row with a real `settingEl.click()`.** The listener is attached once, so a second `setAction` /
    `setNavigable` replaces the handler rather than adding another; a disabled row is ignored, and so is a click an
    inner control has already handled by calling `preventDefault` on it.
  - `Setting.setIcon(icon)` creates `iconEl` on its FIRST call only — a `setting-item-icon` div prepended to
    `settingEl` — and then records the icon id in that element's `data-icon`, the convention the chevron above and
    the component mocks already use. A `null` or empty id empties the element and drops the attribute rather than
    removing the element, so `iconEl` stays set once a first call has made it.
  - `Setting.setRowClick(callback)` is the row-click primitive `setAction` and `setNavigable` are both built on,
    and it carries Obsidian's own name on the public surface rather than hiding as an implementation detail. It
    returns nothing, so unlike those two it does not chain; `Setting.rowClick` holds the handler it stores, `null`
    until the first call. The replace-not-append behavior the bullet above describes lives here, in one place.

- **Two more settings-row departures, from the same read of `Zx`** (2026-09-17, Obsidian 1.14.2's `app.js`).
  `Setting.setClass` **splits on spaces first** — Obsidian is `settingEl.addClass(...cls.split(' ').filter(Boolean))`
  — so `setClass('mod-a mod-b')` adds both classes, as it does in the app. The mock used to call
  `classList.add(cls)` with the whole string, which throws `InvalidCharacterError` on the space, so a consumer
  passing what Obsidian accepts got a crash. An empty or whitespace-only string splits to nothing and changes no
  class, which is what the app's `apply` over an empty array does. `Setting.addToggle` now adds **`mod-toggle`** to
  `settingEl`, as Obsidian does — and, as in the app, only **after** the callback has run, so a callback reading the
  row's classes sees them unmarked. A test asserting the row's classes, or a stylesheet keyed off them, was seeing a
  row Obsidian would have marked.
  - **`Setting.addText` blurs its input on `Enter` when there is no physical keyboard** (2026-09-18, the decision
    this sub-bullet used to be parked on). Obsidian guards the listener on `Platform.hasPhysicalKeyboard`, so with
    the flag set to `false` an `Enter` keydown on the input blurs it, dismissing a soft keyboard rather than letting
    the key reach a single-line field. A composing event (`isComposing`) or one a capturing ancestor has already
    default-prevented is left alone, and any other key always is. **`addText` is the only `add*` method Obsidian
    guards this way** — `addSearch`, `addTextArea` and `addMomentFormat` sit in the same block of the app with no
    such listener, so do not go looking for it there. The listener is attached when the input is created, before the
    `addText` callback runs, which is why a listener a consumer adds to the input itself cannot get in ahead of it.

- **Declarative settings tabs render for real** (added 2026-07-31). Obsidian 1.13 builds a tab from
  `getSettingDefinitions()`, and nothing rendered those definitions in a unit test — so every plugin that
  migrated hand-rolled its own mini-renderer, in four divergent shapes, most of which silently ignored the
  `visible` / `disabled` predicates. `SettingTab.renderTab()` (an obsidian-typings internal, so un-suffixed
  per L4) now does it, backed by `src/internal/setting-definition-renderer.ts`, which mirrors the
  shipped Obsidian 1.13.x renderer function for function (`V2`/`Q2`/`$2`/`Z2`/`n6`/`U2`/`_2`/`z2`/`Y2`).
  - **Usage:** `tab.update()` (the real API that stores the definitions in `settingItems`) then
    `tab.renderTab()`. From a consumer whose tab is typed against the real `PluginSettingTab`, convert with
    `SettingTab.fromOriginalType__(tab)` (L6). Read the result back with `getRenderedRows__()` — one entry per
    rendered row: `{ cleanup, definition, isVisible, setting, settingEl }`. `refreshDomState()` re-evaluates
    the predicates over the already-rendered tree, and `hide()` clears it.
  - **A hidden row is RENDERED, then hidden** — `settingEl.toggle(visible)` — exactly as Obsidian does; it
    never skips a row's `render` callback. A helper that skips invisible rows (the shape most plugins copied)
    diverges from the app and leaves those callbacks uncovered. `disabled` is applied only when the definition
    declares it, and a predicate that throws logs and falls back to its default, both verbatim from `app.js`.
    Note `disabled` is honored on every definition kind at runtime even though `obsidian.d.ts` declares it
    only on the action and control variants.
  - **A group is hidden when its own predicate is false OR every row it owns is hidden**; a group that owns no
    rows stays visible. Loose top-level rows are wrapped in an implicit headless group, so every row is
    rendered inside a `SettingGroup` — which is what reaches a `render` callback's second argument (the
    hand-rolled copies all passed `null` there).
  - **Not modeled, deliberately:** `control` rows **throw** rather than render an empty row (no consumer uses
    them; a declarative tab uses `settingEx` instead); there is no keyed reconciliation, so each `renderTab__()`
    rebuilds; group search inputs and the `list` add/delete/reorder affordances are absent (a `list` renders as
    a group); and a `page` renders as its own name/desc row without navigation — render its `items` by passing
    them in explicitly.
  - `Setting.setDisabled` propagates to the components on the row, as in real Obsidian (since 2026-09-17), so
    `component.disabled` — and, for the components that own an element, that element's own `disabled` — answers for a
    row the renderer disabled.

- **Setting components follow Obsidian's change-callback rules** (2026-09-17, read from Obsidian 1.14.2's
  `app.js`). A text, text area, search or moment-format component's `setValue` never calls `onChange`; its
  value lives in `inputEl`, and an `input` event on the element is what calls the callback. A dropdown's
  `setValue` does not call it either; its `change` event (or `simulateChange__`) does. `ToggleComponent`,
  `SliderComponent` and `ColorComponent` DO call `onChange` from `setValue`, but only when the value actually
  changes. `SecretComponent.setValue` calls nothing. A test that relied on `setValue` to drive a
  plugin's `onChange` handler should dispatch the element's event instead (`input` for text, `change` for a
  dropdown, slider or color picker) or call `onClick` / `simulateClick__`. The slider applies a browser's range rules
  itself (jsdom does not): the value is clamped, stepped from `min`, and starts at the middle of the range.

- **A disabled component is disabled in the DOM, not only in its flag** (2026-09-17, read in Obsidian 1.14.2's
  `app.js`). `setDisabled` writes `buttonEl.disabled`, `inputEl.disabled` (so text, text area, search and moment
  format) and `selectEl.disabled`, alongside the `is-disabled` class the toggle and extra button already carried and
  the `disabled` flag `BaseComponent` keeps. Since `Setting.setDisabled` propagates to the row's components, a row the
  declarative renderer disables now reads as disabled from the elements too. `ButtonComponent` also carries the click
  listener Obsidian attaches: a real click on `buttonEl` runs the handler unless the button is disabled, with
  `mod-loading` on the element until the handler settles — one microtask even for a handler that is not async, exactly
  as Obsidian's `await` does. `simulateClick__(event?)` is that same path without an event and stays `void`-returning,
  so a consumer's `no-floating-promises` does not fire on its existing call sites; a handler that rejects is
  `console.error`ed rather than left as an unhandled rejection, which would fail an unrelated test.

- **A `Setting` row is built exactly as Obsidian builds it** (2026-09-17, `Zx` in Obsidian 1.14.2's `app.js`):
  `settingEl` (`setting-item`, `tabindex="-1"`) holds `infoEl` (`setting-item-info`) with `nameEl`
  (`setting-item-name`) and `descEl` (`setting-item-description`), followed by `controlEl` (`setting-item-control`) —
  so those selectors resolve in jsdom, and `infoEl` comes BEFORE `controlEl`, which the mock used to build the other
  way round with no class on any element. `setName` / `setDesc` REPLACE the element's content (`setText`) instead of
  appending a fragment to whatever was there. `setErrorMessage` creates `errorEl` once, as a `setting-item-error` div
  in `controlEl`, and an empty string or `null` HIDES it and keeps it — `errorEl` stays set, and only `clear()` drops
  it, as in Obsidian.

- **An unset `BasesViewConfig.order` / `sort` and `ProgressBarComponent.value` are `undefined`, as in the app**
  (2026-12-24, read in Obsidian 1.16.2's `app.js`). So `getOrder()` of a view whose order was never set answers a new
  `['file.name']`, not `[]`, `getSort()` a new `[]`, and a progress bar's `getValue()` answers `undefined` until
  `setValue`, which clamps to 0-100.
  - **The progress bar is two elements, and the width is on the inner one** (same read): `progressBar` is a
    `setting-progress-bar` div holding `lineEl`, a `setting-progress-bar-inner` div whose `style.width` `setValue`
    writes. There is no `data-value` attribute, and `setVisibility(visible)` sets `progressBar.hidden`.

- **`setTooltip` writes what Obsidian writes, and the four component `setTooltip`s go through it** (2026-11-05, read
  in Obsidian 1.14.4's and 1.15.0's `app.js`, which agree). It was a no-op, so a test could not see a tooltip a
  plugin set with the function. The text goes to `aria-label`, which Obsidian's hover handler reads, and each option
  that is set goes to the attribute that handler reads too: `data-tooltip-position` (only for a placement other than
  `bottom`), `data-tooltip-classes` (space-joined), `data-tooltip-delay` and `data-tooltip-gap` (only when non-zero).
  Nothing is ever removed, so a later call without an option keeps the earlier value, as in the app. `Setting`
  (on `nameEl`), `ButtonComponent`, `ExtraButtonComponent` and `ToggleComponent` delegate to it as Obsidian's do, so
  their options are no longer dropped. The idea came from the hand-rolled `obsidian` mock in obsidian-tasks, which
  records the tooltip for its tests; no code was taken from it.
