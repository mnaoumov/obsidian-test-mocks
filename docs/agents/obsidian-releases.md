# What each tracked `obsidian` release changed

- **The mocks track `obsidian` 1.16.0** (2026-12-18, read in that version's `obsidian.d.ts` and `app.js`). What
  changed for a consumer:
  - **`FileManager.createNewNote(options?)`** creates a Markdown note as Obsidian does: the platform's file-name check
    (throwing Obsidian's message), `getNewFileParent` when no `parent` is given and the name holds no `/`, `Untitled`
    for an empty name, `getAvailablePath` de-duplication, the `newFileTemplate` vault setting with `{{date}}` /
    `{{time}}` filled in (a missing template shows Obsidian's notice), and the `new-notes` local-storage list. With no
    core plugins, a name with another extension (`Board.canvas`) becomes a Markdown note, as in a vault with Canvas
    and Bases off.
  - **`FileManager.trashFile` answers a boolean** and no longer falls back from the system trash; see the trash bullet
    in [vault.md](vault.md).
  - **`Plugin.registerPropertyType(name, type)`** records the pair in the mock-only `propertyTypes__` until unload;
    the metadata type manager behind it is not modeled.
  - **`Event.prototype.constructorWin`** is the global window (`src/globals/event-setup.ts`), and `loadPixi()`
    resolves to an empty stand-in object.
  - Two declaration changes need no mock: `Workspace.on('property-menu', ...)` is an event name the generic
    `Events.on` already accepts, and the new optional `id` on `SettingDefinitionBase`, `SettingDefinitionGroup` and
    `SettingDefinitionPage` is data the renderer does not key on, since keyed reconciliation is not modeled.

- **The mocks track `obsidian` 1.14.4** (2026-10-18, read in that version's `obsidian.d.ts` and `app.js`). Most of
  the declaration file's growth over 1.13.1 is documentation. What changed for a consumer:
  - **`TExternalFile` is new**, a `TFile` for a file outside the vault. As in Obsidian, its `path` is the filesystem
    path behind a `file:` prefix and `getRealPath()` strips it. Obsidian creates these itself, so a test builds one
    with `TExternalFile.create2__(vault, realPath)`, which does not add it to the vault. The watcher and the user
    list Obsidian keeps on it are not modeled.
  - **`Menu`, `Modal` and `PopoverSuggest` implement `onHistoryBack`**, the back gesture's handler: the menu hides,
    and the other two close, as in the app. Their subclasses inherit it.
  - **`DocumentFragment.prototype.find` answers `null` when nothing matches**, as the new declaration says, where the
    mock used to throw. `HTMLElement.prototype.find` is still declared non-nullable and still throws.
  - `SecretComponent.onChange`'s callback takes `string | null`, and `BasesView.createFileForView`'s frontmatter
    processor is also given the new file. `Side` gained `primary` and `secondary`, but `Workspace.ensureSideLeaf`
    still tests for `'left'` only, as Obsidian's does, so either one gets the right sidebar.
