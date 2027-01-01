# The vault and its adapters: files, folders, trash and attachment paths

The modeling gaps surfaced on 2026-07-02 (while converting `obsidian-advanced-note-composer` to the
real-bridge pattern) are now closed. A few affordances worth knowing:

- **`Vault.reconcile__()` syncs the in-memory tree from the adapter.** Direct `app.vault.adapter.*`
  moves/deletes/writes do NOT update `getAbstractFileByPath`/`getFileByPath` (as in real Obsidian, whose
  watcher is async). After such an op, call `app.vault.reconcile__()` to re-scan the adapter and
  reconcile the tree (firing `create`/`delete` events). Dot-prefixed paths (e.g. `.obsidian`) are
  excluded, mirroring real Obsidian.

- **`Vault.getAvailablePath` de-duplicates**, folder renames cascade to descendants, and
  `createFolder('a/b')` creates/links intermediate ancestors.
- **The vault refuses what Obsidian refuses** (2026-09-17, measured on a real Obsidian 1.14.2): `create` /
  `createBinary` throw `File already exists.` and `createFolder` throws `Folder already exists.` when the adapter
  reports anything at the path; the adapter's `copy` never overwrites a file, and `rename` onto an existing path throws
  `Destination file already exists!`. Seed a test vault with `createSync__` / `createFolderSync__`, which stay lenient
  on purpose. Deleting or trashing a folder stops tracking every descendant, firing `delete` for each before the
  folder, and every removed entry's `parent` is `null` by the time its `delete` fires; deleting or trashing the root
  does nothing; `copy` accepts folders; `getAllFolders()` leaves the root out unless passed `true`.
- **`Vault.recurseChildren(folder, callback)` is Obsidian's own walk, root included** (2026-09-24, read in Obsidian
  1.14.x's `app.js`). It is a stack seeded with `folder`, so **the folder itself is visited FIRST**, and each folder's
  children are concatenated onto the stack and popped, so **siblings are visited last-first**. `children` is read
  only after the callback ran on the folder, and the callback's return value stops nothing. The mock used to visit
  descendants only, first-to-last, which hid a consumer bug whose folder merge collected the source folder from the
  walk and moved it inside its own destination — every unit test green, the real app broken. A consumer that wants
  descendants only skips `entry === folder` itself, as it must against the real app. The mock's own folder
  `copy` does NOT use it: it walks a private descendants-only pre-order.
- **A folder's rename and its removal fire one event per entry, in TRACKING order** (2026-12-31, read in Obsidian
  1.16.3's `app.js` and measured on it over CDP). Tracking order is `fileMap`'s key order, not the tree's: Obsidian's
  adapter loops over its own `files` map, which every create, rename and delete keeps in step with `fileMap`.
  - **A rename fires for the folder FIRST, then for each descendant, and each entry moves right before its own event.** So
    during the folder's `rename` a child is still found at its OLD path, and only there, while the disk has already moved.
    A handler that acts on a child through the folder's event has to expect the child's own event after it.
  - **A removal fires for each descendant and then the folder LAST**, by `delete`, either `trash` or `trashFile`, and
    through `reconcile__()`. A subfolder goes before what it holds.
  - A renamed entry's `parent` is `null` when nothing is tracked at its new parent path, as in Obsidian.
- **The two adapters differ where Obsidian's do** (2026-09-17, read in Obsidian 1.14.2's `app.js`). `rmdir` of a
  missing path throws `ENOENT … lstat` on both. The desktop `FileSystemAdapter` (the one `App` uses) runs
  `fs.rm(path, { recursive })`, so `rmdir(path, false)` refuses ANY folder, an empty one included, with `EISDIR` —
  which means `vault.delete(folder)` throws unless passed `force: true`, exactly as in the app. A FILE handed
  to `rmdir` is deleted, `recursive` or not, because `fs.rm` removes one; only a folder answers `EISDIR` (measured
  2026-09-24 on Node 26.10.0). The mobile
  `CapacitorAdapter` ignores `recursive` and always removes the whole folder. The desktop adapter also refuses to copy
  a FILE into a missing folder (`ENOENT … copyfile`), while a copied folder still gets its parents created; the mobile
  copy is native and is left creating parents.
- **Neither `create` nor `createBinary` invents a missing folder on the desktop adapter** (2026-09-24, read in
  Obsidian 1.14.2's `app.js`). The vault checks nothing about the parent: both call `adapter.write` /
  `adapter.writeBinary` straight after the exists check, and the desktop adapter's `fs.writeFile` is what rejects. So the
  desktop mock's `write`, `writeBinary`, `append` and `appendBinary` refuse a path whose folder does not exist with
  `ENOENT: no such file or directory, open '<full path>'`, and with `ENOTDIR: not a directory, open …` when a file
  sits where that folder would be, before anything is written, tracked or fired. `mkdir` stays recursive, as the app's
  is. Until then the mock created the parents silently, so a writer that never called `createFolder` passed every unit
  suite and failed on a real device. **A suite that writes into a folder it never created now goes red on purpose**:
  create the folder first (`vault.createFolder`, `adapter.mkdir`), or seed with `createSync__`, whose adapter write
  stays lenient. The mobile `CapacitorAdapter` also rejects in the app, through its native plugin, but that message has
  never been measured, so the mobile mock still creates parents rather than invent a message.

- **Trashing routes through the adapter, and the local trash is a real `.trash` folder** (2026-09-17, read in
  Obsidian 1.14.2's `app.js`). `Vault.trash(file, true)` calls `adapter.trashSystem` and falls back to
  `adapter.trashLocal` only when it answers `false`; `Vault.trash(file, false)` goes straight to `trashLocal`. The
  mock used to call `adapter.remove` / `adapter.rmdir` itself, so neither member was ever reached and a spy on
  either saw nothing. `InMemoryAdapter.trashLocal` now MOVES the entry into the vault's `.trash` folder, creating
  it first as both real adapters do — `note.md` becomes `.trash/note.md`, the next one `.trash/note 2.md`
  (numbered from 2, extension last), and a folder moves with everything under it — so a trashed file is still
  readable through the adapter, while `.trash` stays a dot path the vault never tracks. `trashSystem` removes the
  entry outright, recursively for a folder, and answers `true`; it answers `false`, changing nothing, for a path
  that does not exist or when the mock-only `InMemoryAdapter.isSystemTrashAvailable__` is turned off, which is how
  a test reaches the fallback.
  - **`FileManager.trashFile` routes on the vault's `trashOption` setting, and answers whether it removed the file**
    (Obsidian 1.16.0, where it returns `Promise<boolean>`): `system` (the modeled default) calls
    `adapter.trashSystem` directly, with **no fallback to `.trash`**, so a `false` from the adapter leaves the file in
    place and answers `false`; on success the mock runs `vault.reconcile__()`, standing in for Obsidian's watcher.
    `Platform.canUseSystemTrash` (`!isAndroidApp`) turns `system` into `local` in the Android app. `local` calls
    `vault.trash(file, false)` and `none` calls `vault.delete(file, true)`. The vault root is never removed and
    answers `false`. **Any other value does nothing at all** and answers `true`: Obsidian's three branches have no
    `else`. `promptForDeletion` answers what `trashFile` answers. `promptDelete` and `deleteUnlinkedAttachments`, the other two keys the real
    `promptForDeletion` reads, are deliberately NOT modeled: the mock has no dialogue, so it can only ever behave as
    `promptDelete: false`, which is exactly what it already does.

- **Attachment-path resolution is modeled end to end** (added 2026-07-28) — anything calling
  `@mnaoumov/obsidian-lib`'s `getAttachmentFilePath` / `getAttachmentFolderPath` / `isAtProperAttachmentPath`
  against the mocks used to die on a strict-proxy read, forcing every consumer to hand-seed the surface.
  All four are obsidian-typings internals rather than `obsidian.d.ts` members, so per L4 they live on the
  mocks under their real, un-suffixed names:
  - **`Vault.getConfig(key)` / `Vault.setConfig(key, value)`**, backed by the `config` bag. Exactly three keys
    carry a modeled default, each Obsidian's own: `attachmentFolderPath` (`/`), `focusNewTab` (`true`) and
    `trashOption` (`system`). Every other `ConfigItem` reads as `undefined` until a test sets it — do NOT assume
    the bag mirrors Obsidian's full defaults. A key earns a default here when some mock READS it; the three above
    are read by attachment-path resolution, `Workspace.createLeafInTabGroup` and `FileManager.trashFile`.
  - **`Vault.getAvailablePath(basePath, extension)`** — Obsidian's de-duplicator (plain name, then a
    `" 1"` / `" 2"` suffix, …). Note `@mnaoumov/obsidian-lib`'s own `getAvailablePath(app, path)` helper DELEGATES to this
    member, so a consumer cannot seed it by calling that helper — it would recurse until the stack blows.
  - **`Vault.getAvailablePathForAttachments(fileName, extension, file)`** — the real resolution, not a
    throwing placeholder. `/` → vault root, `./` (and `.`) → the note's own folder, `./sub` → a
    sub-folder of the note's folder, anything else → that fixed folder; the target folder is **created
    when missing** (real Obsidian does this), a `null` file resolves as a root-level note does, and the
    result runs through `getAvailablePath`. That library only ever reads this function's `extended` member (an
    attachment-location plugin installs it) and falls back to its own resolution when absent — so the
    plain function is what a test exercises, and it now answers faithfully.
  - **`TFolder.getParentPrefix()`** — `''` for the root, `` `${path}/` `` otherwise. On the prototype,
    because folders are created by the vault as fixtures are built, never handed to the test to seed.

  Every path above was confirmed against a real Obsidian 1.13.4 over CDP; `Vault.test.ts` asserts that
  table verbatim.

- **`Vault.process` and `FileManager.processFrontMatter` write nothing when the text comes out unchanged** (2026-12-31,
  `process` of the adapter in Obsidian 1.16.3's `app.js`), so no `modify` fires. `Vault.modify` always writes.
- **A file's extension is in lower case, and a dot that starts or ends its name makes none** (2026-12-31, `ge` and `Dt` in
  Obsidian 1.16.3's `app.js`, the case measured on it). So `NOTE.MD` is a note: its `extension` is `md`, `getMarkdownFiles`
  lists it and `MetadataCache` indexes it, while `name` and `path` keep the case. `.gitignore` has an empty extension. Both
  parts come from `splitFileName` in `src/internal/file-name.ts`; use it, and not `path.endsWith('.md')`, to tell a note.
- **`normalizePath` is a port of Obsidian's own, and the root is `/`** (2026-10-16, `Fl` in Obsidian 1.14.x's
  `app.js`). It collapses every run of `\` and `/` to one `/`, strips the leading and trailing ones, answers `/` for a
  path left empty (so `normalizePath('')` and `normalizePath('/')` are both `/`), turns a no-break space (U+00A0) or a
  narrow no-break space (U+202F) into a plain space, and puts the result in NFC. The mock used to answer `''` for the
  root and do neither of the last two, so a consumer could not unit-test a decomposed (NFD) name and had to add
  `|| '/'` after the call.
