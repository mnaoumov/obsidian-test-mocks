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
- **`MetadataCache.onCleanCache` calls back at once, and a test can hold it** (2026-12-06, `onCleanCache` /
  `checkCleanCache` / `isCacheClean` in Obsidian 1.15.x's `app.js`). It is what `@mnaoumov/obsidian-lib`'s
  `ensureMetadataCacheReady` awaits, so a consumer no longer needs a local stub. The mock indexes synchronously, so
  `isCacheClean()` is just `inProgressTaskCount === 0` (Obsidian also waits on its link resolver queue, which the mock
  does not have). To cover an unload before the cache is ready, raise `inProgressTaskCount`: callbacks queue in
  `onCleanCacheCallbacks` until it is `0` again and `finished` or `resolved` fires (or `checkCleanCache()` is called),
  which runs them first in first out, logging one that throws, as Obsidian does.
  - **`MetadataCache.initialized` is `true` from construction** (2026-12-24, `_preload` in Obsidian 1.16.2's `app.js`,
    which sets it right before the first `finished`). `ensureMetadataCacheReady` reads it first and awaits `finished`
    while it is `false`. The mock has no preload and triggers no `finished` of its own, so a test that sets it to
    `false` must set it back and trigger `finished` itself.

- **`MetadataCache.getFirstLinkpathDest` ignores case, as Obsidian's link index does** (2026-10-09, `getLinkpathDest`
  in Obsidian 1.14.x's `app.js`, which looks names up lower-cased and compares lower-cased paths). So `[[homepage]]`
  reaches `HomePage.md`, and the link graph records it as resolved. One deliberate departure: an EXACT-case match still
  wins over a case-folded one, where Obsidian has no case preference at all — the mock already ignores `sourcePath`, so
  it never reproduced Obsidian's candidate order, and exact-first keeps every earlier answer unchanged.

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
