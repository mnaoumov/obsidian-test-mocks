# `MetadataCache`: indexing, links and references

- **`MetadataCache` indexes synchronously** on `create`/`modify` via `Vault.readSync__`, populating
  `cache__`, `resolvedLinks`/`unresolvedLinks`, and `frontmatterLinks`, plus the obsidian-typings
  internals `fileCache`/`metadataCache`/`computeMetadataAsync` — so `getFileCache`, the link graph, and
  `getCacheSafe` work with no tick needed. **`MetadataCache.setCache__(path, cache)` runs that SAME
  index** with a caller-supplied cache instead of a parsed one — both paths go through one private
  `applyCache`, so an override refreshes the link graph and the hash lookup too, and fires `changed`
  as `(file, content, cache)`, the shape real Obsidian emits. It therefore needs a file to already
  exist at `path` and throws a `TypeError` if none does; to seed a cache with no event at all, write
  into `cache__` directly.
- **The events after a create or a modify come in one microtask** (2026-12-31, `computeFileMetadataAsync` and `linkResolver` in
  Obsidian 1.16's `app.js`, and measured on 1.16.3 over CDP). `changed` fires synchronously with the indexing. Then the pass
  that a rename or a delete uses too triggers `resolve` for each file that links to the created file, `resolve` for the note
  itself, one `resolved`, and `finished`.
  - **`setCache__` triggers the same events**, since it goes through `applyCache` too.
  - **A handler of these events that writes a note starts the next pass**, in the app too. What ends it there is that
    `Vault.process` and `FileManager.processFrontMatter` write nothing when the text comes out unchanged (`process` of the
    adapter in `app.js`). The mock does the same. Without it such a handler never yields to a timer, so not even the test timeout fires.
  - **A file that is not a note** is never indexed, so creating one triggers `resolve` and `resolved` only when another file
    links to it, and modifying one triggers nothing.
  - **`isCacheClean()` stays `true` right after a create or a modify**, where Obsidian answers `false`. The index and the links are
    up to date, only the events are still to come, and `onCleanCache` has to call back at once for every consumer. So
    `isLinkGraphStale`, which only a rename or a delete sets, is apart from the queued pass.
  - **The pass does not resolve those links a second time**, because a test may have written its own `resolvedLinks` entry in
    between. Only the files in `filesWithStaleLinks` are resolved.
  - **Obsidian triggers `resolved` more often**: once for the files that link to the created note, before its `changed`, and once
    more for the note. Here one pass covers everything that happened in the same tick.
  - **The files of `App.createConfigured__({ files })` trigger none of it**, because they are the vault the app starts with and a
    handler a test registers on the next line would get events about them. `initialized` is `false` while they are written, and
    that is also what a test sets to simulate the load: then a create or a modify triggers `changed` only.
- **A file that is not a note answers `{}`, not `null`** (2026-12-31, `getCache`), as soon as the vault has it, and has a `fileCache`
  entry with an empty hash. It has no entry in the link graph. `null` means that there is no such file, or a note that was not
  indexed. What `setCache__` gave such a file wins over the `{}`. To give a canvas links use `setCache__`: an entry written into
  `resolvedLinks` is resolved from the cache again once a file it names is created, renamed or deleted.
- **An unresolved link is recorded without the `.md` of its name**, in any case (2026-12-31, `resolveLinks`): `[[missing.md]]`
  and `[[missing]]` are one entry, `missing`. Any other extension stays.
- **A rename moves a file's entries at once, and the links of OTHER files follow after the handlers** (2026-12-31, `onRename`,
  `onDelete` and `updateRelatedLinks` in Obsidian 1.16.3's `app.js`, and measured on it over CDP). The cache listens before
  any plugin does, so inside a vault `rename` or `delete` handler:
  - **The file itself is done.** After a rename `getFileCache(file)` answers the same metadata, `getCache(oldPath)` is
    `null`, and `fileCache`, `resolvedLinks` and `unresolvedLinks` hold the new path as the source. No `changed` fires. After a
    delete they hold nothing; `deleted` fired just before, as `(file, cache)`, while the cache and the links were still
    readable.
  - **The links that name it are not.** Every other note still lists the OLD path as its target, which is what lets a
    handler find the backlinks of a file that has just moved. Obsidian resolves them from a queue; the mock does it in one
    microtask, so `await vault.rename(...)` returns an updated graph, while the synchronous `reconcile__()` needs a tick.
    Do not make this pass synchronous: a handler that reads backlinks would work in the app and fail here.
  - **The one difference that stays:** Obsidian wakes its queue from a `setTimeout`, so there a handler still reads the old
    graph after a short `await`, and the graph is stale right after `await vault.rename(...)`. A timer here would make every
    test wait for it. The pass hangs off a promise, not `queueMicrotask`, because Jest's fake timers replace the latter.
  - **The events after it** are `resolve` for each file resolved again, then `resolved` (always, even with nothing to
    resolve), then `finished` after a delete. `isCacheClean()` is `false` until the pass ends.
  - Names alone decide which files are resolved again, without case or folder, for the old and the new name. So a rename onto
    a name that was unresolved resolves it.
  - **A `create` resolves the links that name the new file too**, as Obsidian's `onCreate` does, but synchronously, like the
    rest of the indexing.
  - A note renamed to another extension answers `{}` until it is renamed back; its content hash still finds the metadata,
    unless the file was modified in between. Metadata a test gave to a file that is not a note stays with it.
    A file renamed INTO a note is not indexed before its next `modify`, in Obsidian either.
- **`MetadataCache.onCleanCache` calls back at once, and a test can hold it** (2026-12-06, `onCleanCache` /
  `checkCleanCache` / `isCacheClean` in Obsidian 1.15.x's `app.js`). It is what `@mnaoumov/obsidian-lib`'s
  `ensureMetadataCacheReady` awaits, so a consumer no longer needs a local stub. The mock indexes synchronously, so
  `isCacheClean()` is `inProgressTaskCount === 0` with no links waiting to be resolved after a rename or a delete. To cover an unload before the cache is ready, raise `inProgressTaskCount`: callbacks queue in
  `onCleanCacheCallbacks` until it is `0` again and `finished` or `resolved` fires (or `checkCleanCache()` is called),
  which runs them first in first out, logging one that throws, as Obsidian does.
  - **`MetadataCache.initialized` is `true` from construction** (2026-12-24, `_preload` in Obsidian 1.16.2's `app.js`,
    which sets it right before the first `finished`). `ensureMetadataCacheReady` reads it first and awaits `finished`
    while it is `false`. The mock has no preload, and it triggers `finished` only while `initialized` is `true`, which it checks when the event is queued
    and again when it is due. So a test that sets it to `false` must set it back and trigger `finished` itself.

- **`MetadataCache.getLinkpathDest` is a port of Obsidian's**, quirks included (2026-12-31, `getLinkpathDest` in Obsidian
  1.16.3's `app.js`, and measured on it over CDP; the table in `MetadataCache.test.ts` holds the measured answers).
  `getFirstLinkpathDest` answers its first file, and `fileToLinktext` uses the short name only when it answers one file.
  - **A link names a whole file name**: the linkpath itself when its name holds a dot, then the linkpath plus `.md`. So
    `[[note]]` does not reach `note.png`, and `[[LICENSE]]` does not reach a file with no extension. The `.md` is not tried
    once ANY folder holds a file of the first name: with `a/v1.2` and `x/v1.2.md`, `[[x/v1.2]]` finds nothing.
  - **The order**: a full path, or a relative one that leads to a file, answers that file alone. Otherwise the files whose
    path ends with the linkpath, those near the source first, then the shorter paths, then the order the vault holds them
    in, which a rename moves to the end.
  - **The folder and path-end tests are plain string tests.** From `b/x.md`, `bb/p.md` counts as near, and `ub/note` reaches
    `a/sub/note.md`. For a `./` or `../` link, near means the folder the link leads to.
  - **Case gives no preference.** The mock used to let an exact-case match win (until 2026-12-31), because it ignored the
    source path and had no order of its own. It has Obsidian's now, so `[[pair]]` reaches `c/Pair.md` before
    `dd/pair.md`.
  - **An empty linkpath is the source itself**, so `[[#Heading]]` counts in the link graph as a link of the note to itself.
    A backlink walk in a handler therefore meets the note's own path, in the app too.
  - **From a file outside the vault it answers nothing.** Obsidian looks beside that file among the external files it has
    loaded, and the mock keeps no list of those.

- **`stripHeadingForLink` is a port of Obsidian's own** (2026-11-26, `Wi` in Obsidian 1.15.1's `app.js`). Every `:`,
  `#`, `|`, `^`, `\`, line break, `%%`, `[[` and `]]` becomes a space, whitespace runs collapse to one space, and the
  result is trimmed, so `Open questions: what #next?` reads `Open questions what next?`. A lone `[` or `]` is KEPT. The
  mock used to delete `[`, `]`, `|`, `#`, `^` and `\` outright and keep `:`, line breaks and `%%`, so `A|B` read `AB`
  where Obsidian reads `A B`.

- **`MetadataCache.iterateRefsForFile` is implemented, in the shape Obsidian has** (2026-09-17, `app.js:101047`
  and its helper at `47201` in Obsidian 1.14.2, prettified). The `obsidian-typings` augmentation used to say
  `iterateRefsForFile(path: string, callback: (reference: ReferenceCache) => void): void`, wrong on all three
  counts; since `@obsidian-typings/obsidian-public-1.13.7` 1.11.0 (through `obsidian-typings` 6.38.0,
  2026-09-24) it declares the shape below, and `FileManager.iterateAllRefs` — which had no runtime
  implementation — is gone from it. Obsidian takes a **`TFile`** — it reads `file.extension` to look up `this.linkUpdaters[...]` and passes
  `file.path` on — the callback is a **predicate** whose `true` stops the walk, and it receives the file's
  **frontmatter links first**, which are `FrontmatterLinkCache extends Reference` and carry no `position`, so
  they are not `ReferenceCache` at all. The mock implements what Obsidian has (L4), so the settled shape is
  `iterateRefsForFile(file: TFile, callback: (reference: Reference) => MaybeReturn<boolean>): void`, which the
  declaration now matches. The conformance test compares member NAMES only, so it never saw the old mismatch.
  - **The `linkUpdaters` branch is unreachable here, permanently.** Obsidian hands the whole walk to the
    updater registered for the file's extension and reads the metadata cache only as a fallback; this package
    has no such registry and nothing registers one, so every file — `.canvas` included — is walked through its
    cached metadata. That is the only behavior available, not a gap waiting to be filled.
  - **`MetadataCache.isSupportedFile(file)` is Obsidian's own view-registry question** (2026-09-24, read in
    Obsidian 1.14.x's `app.js`): the vault's `showUnsupportedFiles` setting, or else
    `viewRegistry.isExtensionRegistered(file.extension)`. It is the per-file gate of Obsidian's `getLinkSuggestions` walk. Since the mock registry holds
    only the Markdown view, a `.canvas`, image or PDF file answers `false` until a test registers a view for its
    extension, which is the honest answer for a vault with no such view, not a gap.
  - **`FileValue.getLinks` is now the one-line walk Obsidian writes** over that member, rather than its own
    read of `getFileCache`. Same list, same order, same memo — what changes is that the order lives in one
    place instead of being restated by each caller.
