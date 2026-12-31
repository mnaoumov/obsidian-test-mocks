# Views: what a leaf shows, and the view registry

- **A leaf's view is REAL, built through `App.viewRegistry`** (2026-09-17, read in Obsidian 1.14.2's `app.js`). This
  is the largest of the leaf-lifecycle changes and the one most likely to move an existing consumer test.
  - **`WorkspaceLeaf.view` is never `null`.** Every leaf is born holding `_empty`, Obsidian's "New tab" page, and
    goes back to it whenever `open(null)` is called. So `getDisplayText()` answers `New tab` and `getIcon()` answers
    `lucide-file` for an untouched leaf, where both used to answer `''`; `getActiveViewOfType` and any consumer
    branch written as `if (leaf.view)` now always takes the view arm.
  - **`setViewState` BUILDS the view its type names**, exactly as the app does: a registered type through its
    creator (a creator that throws is logged and falls back to the unknown-type view), `'empty'` back to `_empty`,
    and anything else to the unknown-type view, which keeps the type it could not build and carries `lucide-ghost`.
    The view is rebuilt **only when the type changes** — a state naming the type the leaf already shows keeps the
    view and only calls `setState` on it — and a call reached from inside another one is dropped, through Obsidian's
    own `working` guard. `active`, `group` and the ephemeral state are applied as in the app.
  - **`setViewState({ type: 'markdown' })` with no `state.file` sends the leaf BACK to the empty view.** That is
    Obsidian: a file view left with no file answers `close` on the state result, and the leaf reopens `_empty`. Pass
    `state: { file: '<a path the vault really has>' }`, or use `leaf.openFile(file)`. A test that used a bare view
    state as "fill this tab" has to give it a real file now.
  - **`getViewState()` is DERIVED from the view**, not stored: `{ state: view.getState(), type:
    view.getViewType() }`, plus `pinned` when the leaf is pinned. So it always carries a `state` object, and a type
    the leaf could not build reads back as that type rather than as `'empty'`. Obsidian also writes the view's icon
    and display text there for its deferred-view placeholder; neither `obsidian.d.ts` nor `obsidian-typings`
    declares those two members of `ViewState`, and the mock never defers, so it leaves them out.
  - **`WorkspaceLeaf.openFile` really opens a view.** It asks the registry for the extension's view type — or keeps
    the current view's type when it already accepts that extension — and goes through `setViewState` with the file's
    path in the state, which `FileView.setState` resolves and loads through a real `FileView.loadFile`. So
    `leaf.view` is a `MarkdownView` holding the file, and `leaf.file__` reads it off that view rather than off a
    field of its own. A file whose extension no view type is registered for changes nothing, which is Obsidian's own
    branch for one.
  - **`view-state-change` is GONE.** No such event exists in `obsidian.d.ts`, in `obsidian-typings` or anywhere in
    Obsidian 1.14.2's bundle — the mock invented it, and `setViewState` was the only thing that fired it.
  - **`WorkspaceLeaf.getViewType__()` and `isShowingEmptyView__()` are gone too**, along with the reason they
    existed: ask `leaf.view.getViewType()` and `leaf.view instanceof EmptyView`. As in Obsidian, `UnknownView`
    EXTENDS `EmptyView`, so a leaf showing a type it could not build counts as empty for tab reuse.
  - **What the registry holds.** `App.viewRegistry` starts with Obsidian's Markdown view and the `md` extension, and
    nothing else: the app's image, audio, video, PDF and release-notes views have no class here, and registering an
    extension whose type has no creator would open such a file as the unknown-type view where Obsidian opens a real
    one. `Plugin.registerView` / `Plugin.registerExtensions` add to it and remove their entries on unload, as they
    do in the app. `EmptyView`, `UnknownView` and `ViewRegistry` are `obsidian-typings` interfaces with no
    `obsidian.d.ts` counterpart, so per L1 they live in `src/internal/` beside `Plugins`.
  - **Not modelled, deliberately:** the deferred view (its branch needs `getHistoryState()` and
    `containerEl.isShown()`, neither of which the mock has, so `isDeferred` stays `false`); navigation history, so
    `setViewState` records none; `FileView.syncState`, the linked-pane follow Obsidian schedules on the state
    result's `done`; and the two user-facing notices Obsidian shows when a view fails to close or a file fails to
    load — both paths are logged, as they also are there.
  - `WorkspaceItem.containerEl` is real now, because `View.open` / `View.close` need somewhere to put the view's
    element. The mock does NOT build the layout's DOM tree: each item gets a detached element of its own, so a
    child's element is not inside its parent's. The one containment it maintains is the leaf's view, so
    `leaf.containerEl.contains(leaf.view.containerEl)` holds, and closing a view detaches and unloads it.

- **The `View` base does NOT navigate, and carries `lucide-file`** (2026-09-17, read in Obsidian 1.14.2's
  `app.js`). Obsidian's base constructor sets `icon = 'lucide-file'` and `navigation = false`; the mock had both
  inverted. It matters because `WorkspaceLeaf.canNavigate()` reads `view.navigation`, so a bare mock view used to
  claim the active leaf for reuse where a real one would not. `getIcon()` answers `lucide-file` when the icon has
  been emptied, as the app does, rather than returning the empty string. Of the mocked subclasses only `FileView`
  touches either field (`navigation = true`) — `ItemView`, `EditableFileView` and `TextFileView` set neither, and
  `MarkdownView` sets `lucide-file`, the value the base now carries anyway.
