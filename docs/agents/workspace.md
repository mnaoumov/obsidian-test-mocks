# The workspace: the layout tree and the life of a leaf

- **The workspace is a real layout tree** (2026-09-17, checked against Obsidian 1.14.2's bundle). Leaves sit in
  tab groups under `rootSplit`, `leftSplit`, `rightSplit`, or a popout `WorkspaceWindow` under `floatingSplit`, and
  `WorkspaceParent.children` / `insertChild` / `removeChild` / `replaceChild` maintain it as Obsidian does, emptied
  parents included. So `iterateRootLeaves` skips sidebar and popout leaves, `getMostRecentLeaf` picks the highest
  `activeTime` (which `setActiveLeaf` stamps), and `getRoot()` / `getContainer()` walk up through `parent`. Two
  deliberate departures: `setActiveLeaf` adopts a leaf outside the layout into the root tab group (Obsidian ignores
  it), so `WorkspaceLeaf.create2__(app)` followed by `setActiveLeaf` still works; and `activeTime` is kept strictly
  increasing, so two activations in one millisecond still order.

- **The leaf lifecycle follows Obsidian's, and four of its habits are NOT what the mock used to do**
  (2026-09-17, read in Obsidian 1.14.2's `app.js`). Each of these changes what an existing consumer test observes.
  - **Creating a leaf ACTIVATES it.** `createLeafInParent`, `createLeafBySplit` and `getUnpinnedLeaf` all call
    `setActiveLeaf`, and `createLeafInTabGroup` does too when the vault's `focusNewTab` setting is on — which is now
    a modelled default (`true`, from the same default-config object `attachmentFolderPath: '/'` comes from). So
    `getLeaf(true)` leaves the workspace with an active leaf where it used to leave `activeLeaf` as `null`.
  - **`active-leaf-change`, `file-open` and `layout-change` are DEFERRED and gated on `layoutReady`.** As in
    Obsidian, `setActiveLeaf` asks for the first two through `requestActiveLeafEvents` (a 0 ms debouncer) and
    `updateLayout` asks for the third through `requestLayoutChangeEvents` (10 ms), and `activeLeafEvents` /
    `layoutChangeEvents` do nothing at all until the layout is ready. A test that wants them therefore needs
    `app.workspace.setLayoutReady__()` and then either a timer tick or `requestActiveLeafEvents.run()` /
    `requestLayoutChangeEvents.run()`, which fire a pending event at once. `setActiveLeaf` on the leaf that is
    already active does nothing and fires nothing.
  - **Detaching the active leaf no longer clears `activeLeaf`** — Obsidian does not clear it either. The re-pick
    happens in `updateLayout`, which every child mutation asks for through `onLayoutChange` →
    `requestUpdateLayout`, coalesced onto a **microtask**. So `await Promise.resolve()` after a detach, or call
    `workspace.updateLayout()` directly. `updateLayout` also re-creates a tab group and a leaf in an emptied root
    split, and clears a link group that is down to one leaf.
  - **`iterateLeaves` / `iterateAllLeaves` / `iterateRootLeaves` STOP on a truthy callback.** The mock used to visit
    every leaf regardless, which quietly forgave the common `(leaf) => leaves.push(leaf)` shape — `push` returns the
    new length, so that callback now collects exactly one leaf. Give such a callback a block body. As in Obsidian,
    `iterateAllLeaves` starts one walk per part and discards all four answers, so stopping inside the root split
    does not stop the sidebars.

  Three more members went from stand-in to Obsidian's own: `getUnpinnedLeaf` picks the most recently active
  navigable leaf that is its tab group's current tab (`WorkspaceTabs.currentTab` / `isStacked` are modelled now, and
  `WorkspaceLeaf.canNavigate()` reads `view.navigation` — the empty view navigates, so a leaf showing nothing is
  reusable); `getLeavesOfType` / `detachLeavesOfType` match on `leaf.view.getViewType()` rather than on
  `getViewState().type`, so a fresh leaf answers `getLeavesOfType('empty')`; and
  `WorkspaceItem.dimension` / `setDimension` model the flex-grow share Obsidian divides on `createLeafInParent`,
  `splitLeaf` and the single-child promotion in `removeChild`, and clears in `moveLeafToPopout`.

  **One departure kept on purpose.** `createLeafInTabGroup` falls back to the root tab group where Obsidian throws
  `No tab group found.`, so `getLeaf('tab')` works on a workspace no test has populated. Otherwise it is Obsidian's
  own: it hands back the group's most recently active tab, without activating it, when that tab is still showing the
  empty view — so two `getLeaf('tab')` calls with nothing done in between answer with the same leaf.

- **`openLinkText` is the leaf's, as in Obsidian** (2027-01-01, read in Obsidian 1.16.3's `app.js`).
  `Workspace.openLinkText` is only `getLeaf(newLeaf).openLinkText(linktext, sourcePath, openViewState)`;
  `WorkspaceLeaf.openLinkText`, which `obsidian-typings` declares, does the work.
  - **The subpath is split off first.** Only the path part reaches `getFirstLinkpathDest`, and `#Heading` goes into
    `eState.subpath`, its `#` included. The mock keeps it in `leaf.getEphemeralState()` and scrolls nowhere.
  - **A link that matches no file CREATES the note**, through `FileManager.createNewNote`, and opens it with
    `state.mode = 'source'`. The subpath is dropped there. On mobile, `focus` and `focusOnMobile` are set too when the
    leaf is active and `eState.rename` is not set. A `file:` link or source creates nothing and shows a notice.
  - **It never rejects.** An error, such as a bad file name, becomes a notice and a `console.error`.
  - **It does not activate the leaf.** `getLeaf` does that, so a `'tab'` with `focusNewTab` off stays in the background.
    A `'window'` leaf is not activated either: in the app the new window's own `focus` event does it, which the mock
    does not model.
  - **One departure kept on purpose:** Obsidian writes `mode`, `subpath` and the rest into the `openViewState` the
    caller passed. The mock copies it, as `openFile` does.

- **Every leaf carries Obsidian's tab header** (2026-09-24, `GO` in Obsidian 1.14.x's `app.js`). The constructor builds
  `tabHeaderEl` (`workspace-tab-header tappable`, draggable) holding one `workspace-tab-header-inner` div whose
  children are, in order, `tabHeaderInnerIconEl`, `tabHeaderInnerTitleEl`, `tabHeaderStatusContainerEl` and
  `tabHeaderCloseEl` (`lucide-x`, tooltip `Close`, recorded as `data-icon` / `aria-label`). `@mnaoumov/obsidian-lib`'s lock
  indicators append to `tabHeaderStatusContainerEl` on every open Markdown leaf, which is what made the strict proxy
  throw there. Not modelled: `updateHeader` (so the icon and title stay empty, and `tabHeaderStatusPinEl` /
  `tabHeaderStatusLinkEl`, which it creates on demand, stay unmocked), the header's listeners (close click, drag, context
  menu, middle click), and placing the header in its tab group's `tabHeaderContainerEl`.

- **The layout serializes and restores itself, as Obsidian 1.15.1 does** (2026-11-11, read in that version's `app.js`).
  `Workspace.getLayout()` returns the real serialized tree (`main`, `left`, `right`, `left-ribbon`, plus `floating` and
  `active` when there are any) instead of `{}`, and `changeLayout(layout)` rebuilds it: once the layout is ready it runs
  `clearLayout()` and then `setLayout(layout)`, which is async and deserializes each tree through `deserializeLayout`.
  `readWorkspaceFile()` reads `<configDir>/workspace.json` (`workspace-mobile.json` on mobile) through the adapter and
  answers `{}` when it is missing or does not parse. So `changeLayout(getLayout())` round-trips leaves, their ids, view
  states, groups and pinned flags, tab groups, splits and sidedock widths. What a consumer meets:
  - **Every layout item has Obsidian's `id`, `type` and `serialize()`.** `WorkspaceLeaf.id__` is GONE (a breaking change):
    the id is `WorkspaceItem.id`, on every item, still a module-wide counter when none is given rather than Obsidian's
    16 random hex characters, so ids stay deterministic.
  - **`setLayout` makes the layout ready** and requests a layout change and the active-leaf events, as Obsidian's does,
    but it does NOT run `onLayoutReady` callbacks: in Obsidian `loadLayout` does that, and here `setLayoutReady__` still
    does.
  - **`clearLayout` puts fresh empty splits in place** of the four Obsidian sets to `null`, so nothing built afterwards
    finds the old leaves. Without that, a restored leaf joined the linked-view group of the leaf it replaced, and lost
    its pinned flag to it.
  - **Each sidebar is now a horizontal sidedock from the start**, Obsidian's direction, where the mock used to build them
    vertical. `WorkspaceSidedock` carries `side`, `size` (300) and `setSize`; `WorkspaceSplit.recomputeChildrenDimensions`
    scales the children's dimensions to 100, or clears them all when any child has none.
  - **The ribbon holds no items**, so `WorkspaceRibbon.serialize()` is `{ hiddenItems: {} }` and `load` changes nothing.
  - Not modelled: `saveLayout` / `loadLayout` (`requestSaveLayout` still debounces a no-op, so nothing writes
    `workspace.json`), the mobile drawers (a `mobile-drawer` entry restores to `null`), deferred views, placing the
    layout's elements in `Workspace.containerEl`, and closing popout windows. A `main` entry that does not restore to a
    root split, or a sidebar entry that does not restore to a sidedock, is treated as missing, where Obsidian would
    store whatever it got.
