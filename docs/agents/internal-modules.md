# What each module of `src/internal/` holds

Paths are relative to `src/internal/`. Four subjects have a folder of their own: `markdown-parser/` (the port of Obsidian's metadata worker behind `MetadataCache`), `views/` (the leaf and view machinery: the empty and unknown views, the view registry, the layout registry, the Markdown view's modes), `bases-values/` (the Bases `Value` helpers Obsidian keeps off its exported classes) and `html-sanitizer/`. Everything shared across subjects stays at the top.

- `app-create-configured-options.ts` — the options of `App.createConfigured__`, the mock-only factory that builds an `App` with a pre-populated vault
- `castTo.ts` — `castTo<T>()` utility for unsafe type bridging
- `delegated-event-registry.ts` — the delegated `on` / `off` shared by `Document.prototype` and `HTMLElement.prototype`: registrations live on the target's own `_EVENTS` record, under the name `obsidian-typings` declares, and events are filtered through `matchParent` as Obsidian does
- `views/empty-view.ts` — Obsidian's empty view, the "New tab" page every `WorkspaceLeaf` is born holding as `_empty`; an `obsidian-typings` interface with no `obsidian.d.ts` class, so it lives here rather than in `src/obsidian/` (L1)
- `bases-values/file-value-registry.ts` — the `WeakSet` that lets `LinkValue.looseEquals` recognize a `FileValue` without importing it. Obsidian decides that branch with an `instanceof`; the mock cannot, because `FileValue` already imports `LinkValue` to build one per backlink, so the reverse import would close a cycle through `front-matter-object-value.ts` and `link-value-from-reference.ts` as well. Same reasoning, same shape as `workspace-layout.ts`
- `bases-values/front-matter-object-value.ts` — the `ObjectValue` behind `FileValue.getProps`, with the evaluator that reads a frontmatter string as a wikilink, a URL or a date and reinstalls itself on every nested list and object. Obsidian spells it `ObjectValue.fromFrontMatter`, a static NEITHER `obsidian.d.ts` NOR `obsidian-typings` declares, so L1 keeps it off the exported class and L4 forbids the `__` suffix that would claim Obsidian lacks it — the same reasoning that puts `raw-value-evaluator.ts` here
- `external-file-path.ts` — the `file:` prefix of a file outside the vault and the test for it, which `TExternalFile`, `MetadataCache` and `WorkspaceLeaf` read
- `file-name.ts` — `splitFileName`, a file name's basename and lower-cased extension, which `TFile`, `MetadataCache`, `FileManager` and `FileValue` read
- `html-sanitizer/html-sanitizer.ts` — the sanitizer behind `sanitizeHTMLToDom`: a port of the DOMPurify 3.0.1 passes Obsidian runs, with Obsidian's config and its two load-time hooks. `html-sanitizer-allowlists.ts` holds DOMPurify's default allowlists, copied from Obsidian's `app.js` (and excluded from cspell)
- `icon-registry.ts` — shared `Map<string, string>` for icon storage (addIcon, removeIcon, getIcon, etc.). It starts empty: Obsidian's Lucide set and its own glyphs are deliberately not bundled, so their ids resolve to nothing
- `in-memory-adapter.ts` — in-memory filesystem base class for `FileSystemAdapter` and `CapacitorAdapter`
- `bases-values/raw-value-evaluator.ts` — the conversion behind `ListValue.lazyEvaluator` and `ObjectValue.lazyEvaluator`: a raw element or property wrapped into a `Value`. Obsidian has ONE such function and installs it on both classes, so it lives here rather than in either of them; it has to construct the classes that call it, which is the one import cycle it carries a waiver for
- `bases-values/link-value-from-reference.ts` — a cached link, embed or frontmatter-link reference wrapped as a `LinkValue`, behind `FileValue.getLinks` and `getEmbeds`. Obsidian spells it `LinkValue.fromReference`, undeclared in the same way `front-matter-object-value.ts` describes
- `markdown-parser/link-target.ts` — the three transforms Obsidian applies to a link target, shared by the frontmatter link reader, `App.fixFileLinks` and `ImageValue.renderTo`
- `markdown-parser/markdown-parser.ts` — `parseMarkdownContent`, which builds the `CachedMetadata` that `MetadataCache` serves out of what the other modules here find
- `markdown-parser/markdown-block-ids.ts` — the block ids of a note's sections and list items, and its `blocks` collection, assigned
  after parsing the way Obsidian's worker assigns them: an inline `^id` ending a paragraph's or a heading's text, and a
  standalone `^id` block given to the section before it and then dropped
- `markdown-parser/markdown-container-definitions.ts` — the link reference and footnote definitions inside a note's blockquotes,
  callouts, list items and footnote definitions: each container's lines with its prefix stripped, run through the
  top-level block scan, so `collectReferences` sees a nested definition as Obsidian's worker does
- `markdown-parser/markdown-inline-block-ids.ts` — which inline `^id`s a run of inline text holds: a port of `remark-parse` 8's inline
  tokenizer loop and the tokenizers Obsidian's worker runs in it, since the worker reads an id wherever a token
  boundary falls before its `^` and it runs to the end of the content being tokenized
- `markdown-parser/markdown-gap-blocks.ts` — the top-level blocks between the sections the parser found first (lists, frontmatter):
  paragraphs, blockquotes and callouts, fenced and indented code, comments, math, HTML, tables, thematic breaks, every
  heading, link reference definitions, footnote definitions and standalone block ids. Each tokenizer is a port of the one
  Obsidian's metadata worker runs, which is `remark-parse` 8 (`commonmark` and `gfm` on) plus Obsidian's own comment,
  math, footnote and block-id tokenizers, so a quirk there is a quirk here on purpose
- `markdown-parser/markdown-leaf-blocks.ts` — the container-aware pre-pass behind `parseMarkdownContent`'s list items: which lines start
  an item, and which a fenced code block, a `%%` comment, a `$$` math block, an HTML block, an indented code block, a
  table or a link reference definition hides. A regular expression cannot answer either, since an unclosed block runs to
  the end of the blockquote or list item around it
- `markdown-parser/markdown-references.ts` — a note's `footnotes`, `footnoteRefs` and `referenceLinks`, read off the top-level
  definitions the gap scan found and a scan of the inline text for `[^label]` references and `^[…]` inline footnotes,
  the latter a port of `remark-footnotes` 2's tokenizer, which the worker runs
- `noop.ts` — `noop()` / `noopAsync()` helpers for otherwise-empty method bodies (see L2)
- `plugins.ts` — the community-plugin registry behind `App.plugins`; an `obsidian-typings` interface with no `obsidian.d.ts` class, so it lives here rather than in `src/obsidian/` (L1, L7)
- `resource-path.ts` — which file extensions count as an image, and how a desktop `file:///` source becomes a path the renderer can load
- `setting-definition-renderer.ts` — renders declarative setting definitions the way Obsidian 1.13 does; drives `SettingTab.renderTab__()` / `refreshDomState()`
- `strict-proxy.ts` — `strictProxy()` mock wrapper that throws on unmocked property access (see L9)
- `bases-values/tags-list-value.ts` — the `ListValue` subclass behind `FileValue.getTags` and a frontmatter `tags` property: the `lucide-tags` icon and an `includes` built on `TagValue.tagMatches`, so a list holding `#parent/child` contains `#parent`. Anonymous in the shipped bundle and declared in NEITHER `obsidian.d.ts` NOR `obsidian-typings`, which both type those accessors as a plain `ListValue` — the same pair of reasons that puts `front-matter-object-value.ts` here
- `types.ts` — inlined type shapes (from obsidian-typings) to avoid augmentation side effects
- `type-guards.ts` — `assert()`, `ensureNonNullable()`, and similar guards
- `views/markdown-editor-set.ts` — the minimal line diff behind `MarkdownEditView.set`, for new text of the file it already shows
- `views/markdown-view-modes.ts` — the type of the modes a `MarkdownView` registers, declared by `obsidian-typings` only (L1)
- `views/unknown-view.ts` — Obsidian's unknown view, what a leaf shows for a view type nothing registered a creator for; it extends `EmptyView`, as in Obsidian, and lives here for the same reason
- `views/view-registry.ts` — the registry behind `App.viewRegistry`: which creator builds a view of a type, and which view type a file extension opens in. `WorkspaceLeaf.setViewState` and `openFile` read it, and it is an `obsidian-typings` interface with no `obsidian.d.ts` class (L1, L7)
- `views/workspace-layout.ts` — the registry the workspace layout tree walks with: the parent placeholder an unattached `WorkspaceItem` holds, and which items are `WorkspaceContainer`s. It exists because both checks are needed in `WorkspaceItem`, below which both classes sit, so an `instanceof` there would be an import cycle
