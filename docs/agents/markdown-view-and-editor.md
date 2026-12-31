# `MarkdownView`, its modes and the `Editor`

- **`MarkdownView` owns no text: its MODES do, and `currentMode` is the edit view** (2026-09-17, read in Obsidian
  1.14.2's `app.js`). The mock used to keep four disconnected buffers — `MarkdownView.data`, its own `editor`, a
  `currentMode` nothing else wrote, and a `MarkdownEditView` built from a view but holding a separate editor of its
  own. It now mirrors Obsidian: `modes` holds `{ source: editMode, preview: previewMode }`, `currentMode` IS
  `editMode`, and that mode owns the editor. So `view.editor` is `view.editMode.editor` (a GETTER, as in the app),
  `getViewData()` is `currentMode.get()`, and `setViewData(data, true)` reaches EVERY mode while
  `setViewData(data, false)` reaches only the current one — `clear()` clears them all. What changes for a consumer:
  - **An edit through any one surface is visible through the others.** `view.editor.replaceRange(…)`,
    `view.editMode.set(…)` and `view.setViewData(…)` all write the same buffer, and `view.getViewData()`,
    `view.currentMode.get()` and `view.data` all read it. The class doc's old admission that "edits made through
    the editor alone are not copied back to `data`" is gone with the second buffer.
  - **`data` is a read-through accessor**, which is a deliberate departure. Obsidian keeps it as a plain field and
    refreshes it from `currentMode.get()` on every CodeMirror update, through `onInternalDataChange`; the mock has
    no update listener to fire that, so a stored copy would go stale exactly where the app's never does. Writing
    `view.data = x` sets the current mode, the way `TextFileView.setData` does in the app. `TextFileView.data` is
    therefore an accessor pair too — a base-class FIELD cannot be overridden by a subclass accessor, since its own
    property on the instance shadows the prototype.
  - **`MarkdownEditView.editor__` is now `MarkdownEditView.editor`.** `obsidian-typings` declares that member on
    `MarkdownBaseView`, so Obsidian really has it and the `__` suffix was asserting the opposite (L4). Both edit
    and preview views also carry their real `type` (`'source'` / `'preview'`), which is what `modes` is keyed by
    and what `getMode()` reports.
  - **`MarkdownSubViewImpl` is gone.** It was the stand-in current mode; with both real modes carrying
    `get`/`set`/`clear` there is nothing left for it to stand in for. `registerMode`, `sourceMode`, `setData` and
    `onInternalDataChange` stay unmocked: the mock registers exactly the two modes, and with `data` reading
    through the mode the last two would be self-assignments.

- **The Markdown edit view dispatches a minimal line diff, not a whole-document replace** (2026-09-17, read in
  Obsidian 1.14.2's `app.js`). `MarkdownView.setViewData(data, false)` and `MarkdownEditView.set(data, false)` compare
  the old and new text line by line: the common leading lines are trimmed, then the common trailing ones, and when
  exactly one line differs the change is narrowed to the characters that differ within it. The one resulting change
  goes through `Editor.transaction`, so it is a single undo step and the selection is MAPPED through it — a cursor
  outside the changed lines does not move, where a whole-document replace would have collapsed it to the start.
  Setting text identical to what is already there dispatches nothing at all and records no undo step. Both also
  mirror Obsidian's `cmInit`: an editor that has never been given a state of its own is RESET by the first call
  whatever `clear` says, so the `false` path only diffs after a `setViewData(_, true)` / `set(_, true)` / `clear()`.
  The shared implementation is `src/internal/views/markdown-editor-set.ts`; `Editor.setValue` is untouched and still
  replaces the whole document, because that is what Obsidian's own `setValue` does.

- **`Editor.exec` answers to CodeMirror, and its two line commands now say so** (2026-09-17, read in Obsidian
  1.14.2's `app.js`, which bundles `@codemirror/commands` whole). `Editor.exec(name)` is
  `commands[name](activeCM)` there, so `deleteLine` is CodeMirror's `deleteLine` and `swapLineUp` /
  `swapLineDown` are its `moveLineUp` / `moveLineDown`. The documents the handlers produce are unchanged for a
  plain cursor; three things a consumer test can observe are not.
  - **`deleteLine` keeps the column.** CodeMirror moves the cursor one line DOWN first and maps that through
    the deletion, so deleting the middle line of `line1\nline2\nline3` from column 3 leaves the cursor at
    column 3 of `line3`, where the mock used to leave it at column 0. Deleting the last line still leaves it
    at the end of the line before. Line wrapping is not modelled, so "one line below" is the same column on
    the next line clamped to its length, and the end of the document when there is no next line.
  - **A swap is ONE undo step.** It was two `setLine` calls, so an undo used to put back one of the two lines
    and leave the other where the swap had moved it. Both
    changes and the selection now travel in a single transaction, and the selection is the one CodeMirror
    dispatches — every end shifted by the length of the line that moved across it.
  - **Both act on every line the selection covers**, CodeMirror's `selectedLineBlocks`, rather than on the
    head's line alone; a non-empty selection ending at column 0 stops at the line before it. A swap keeps the
    selection's extent, while `deleteLine` collapses to a cursor, as `moveVertically` does.

- **`Editor.cm` is a real, lazily built CodeMirror 6 `EditorView`, synced both ways** (2026-09-23). Every mutation
  of the mock's buffer or selection (`dispatchChanges`, undo/redo, `setCursor` / `setSelection(s)`,
  `resetState__`) is written into the view, and an `updateListener` reads a transaction dispatched INTO the view
  back through `dispatchChanges`, so it is one undo step and takes CodeMirror's selection. `isSyncingCodeMirror`
  stops either direction echoing. An effect-only transaction (the `Compartment` + `EditorState.readOnly` shape
  `@mnaoumov/obsidian-lib`'s `toggleEditorReadOnly` dispatches) leaves the buffer alone. The view is detached and
  unpainted: only its `state` is honest.
