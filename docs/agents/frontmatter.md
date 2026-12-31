# Frontmatter: the block, its links, tags and aliases

- **`getFrontMatterInfo` is a port of Obsidian's own, and its `frontmatter` ends WITH the newline** (2026-09-24, `hg`
  in Obsidian 1.14.x's `app.js`). `to` is the index of the closing `---` itself, so `[from, to)` is exactly the region
  to replace, and splicing in `stringifyYaml()` output leaves no blank line before the delimiter. The mock used to stop
  one character short, excluding that newline, which is what put a spurious blank line into every mocked
  `setFrontmatter`. An EMPTY block (`---\n---\n`) exists too, with `frontmatter` `''`; the mock used to report none.

- **`frontmatterPosition` and the `yaml` section end at the end of the closing `---`** (2026-10-12, measured on a real
  Obsidian 1.14.4 over CDP and with its own metadata worker). So `---\na: 1\n---\ntext` ends both at line 2, column 3,
  offset 12, and a CRLF note ends them before the `\r`. The mock used to end them at the start of the next line, which is
  `getFrontMatterInfo(...).contentStart`.

- **The parser finds the frontmatter block with the worker's own tokenizer, not with `getFrontMatterInfo`** (2026-10-12,
  read in Obsidian 1.14.4's `worker.js` and `app.js`). The worker wants `---` and a line break to open the note, then
  takes the first later `---` that starts a line as the closing delimiter, whatever follows it on that line, and goes on
  tokenizing right after it. So `---` followed by spaces or a tab, `----` and `---x` all close the block there, where the
  public `getFrontMatterInfo`, a port of `app.js`'s own, still wants the line to end after the `---` and is left as it
  is. What follows the delimiter on its line is body: `---x` leaves a paragraph `x` starting at column 3. The opening
  `---` takes no trailing whitespace, and a closing `---` indented by a space closes nothing, in both.

- **Frontmatter links are an EXACT port of Obsidian's own reader, not the approximation the rest of this
  parser is** (2026-09-17, read in Obsidian 1.14.2's `app.js`). Four of its properties look like defects
  and are not, so do not "fix" them back:
  - **The WHOLE value is the link, or there is none.** A wikilink is recognized only when the value starts
    with `[[` and ends with `]]`, so `related: see [[Target]] later` links to nothing. Obsidian never scans
    inside a frontmatter value the way it scans a note's body.
  - **`displayText` is ALWAYS set**, even with no `|`: it is the target, with each `#` shown as ` > `, so
    `[[Note#Section]]` displays as `Note > Section`. This is why a frontmatter `[[Target]]` round-trips
    through `FileValue.getLinks` as `[[Target|Target]]` rather than bare.
  - **A markdown link counts too**, when its target is internal — explicitly relative, or free of a `:`.
    An `<...>` target is unwrapped and the target is `decodeURI`-d, so `[Shown](<A%20B.md>)` links to
    `A B.md`.
  - **The walk reaches ANY depth**, arrays and objects alike, keying each find by its dotted path
    (`meta.related.0`).

  One deliberate divergence, commented at the site: Obsidian reads the target's capture group unguarded,
  so a value of `[Shown]()` throws a `TypeError` out of its metadata parse; the mock reads it as no link
  instead, rather than losing a whole note's metadata in a consumer's test.

- **A frontmatter block that is not well-formed YAML does NOT throw** (2026-09-18, read in Obsidian
  1.14.2's `app.js`). Obsidian's frontmatter parse wraps its `parseYaml` in a `try` and answers `null`,
  so invalid YAML lands in exactly the branch a non-object block takes and the note still gets a cache —
  body, headings, links and the `yaml` section included. `src/internal/markdown-parser/markdown-parser.ts` mirrors that in
  `parseFrontmatterYaml`, and the branch it falls into is the no-frontmatter one described below.
  Before the guard it called `parseYaml` unguarded, which broke both entry points at once:
  `MetadataCache.computeMetadataAsync` — public API that never rejects there — rejected with the
  `YAMLParseError`, and indexing such a note through the vault's `create` event left it with NO cache at
  all, because `Events.tryTrigger` swallowed the throw and threw it again from a timer as an uncaught
  exception.

  `FileManager.processFrontMatter` is deliberately NOT guarded the same way: Obsidian's own
  implementation parses with no `try`, so a broken block throws out of it there exactly as it does here.

- **A frontmatter block that is not a plain object leaves NEITHER `frontmatter` NOR `frontmatterPosition`
  behind** (2026-09-18, read in Obsidian 1.14.2's `app.js`). Obsidian's frontmatter parse answers falsy for
  every such block — a scalar, `null`, an empty or whitespace-only block, invalid YAML, and a YAML
  SEQUENCE — and its cache builder writes `frontmatter`, `frontmatterPosition` and `frontmatterLinks`
  behind that one guard. So all of those shapes give a cache that reads exactly like a note with no
  frontmatter at all, while the `yaml` SECTION is still pushed: the sections loop walks every child of the
  parsed document regardless of what the frontmatter parse made of the first one.

  **A SEQUENCE is in that list by name, not by implication** (2026-09-18). An array passes a
  `typeof x === 'object'` test, so it takes a deliberate `!Array.isArray()` to exclude — which is exactly
  what Obsidian's parse spells out: `if (n && "object" == typeof n && !Array.isArray(n)) return n || void 0`.
  A note whose whole block is `- a`/`- b` therefore has NO frontmatter in the cache, not a `frontmatter`
  holding `['a', 'b']`. The mock stored the array until this was measured, and nothing would have reported
  it: `FrontMatterCache` is `{ [key: string]: any }`, which an array satisfies structurally, and every
  `frontmatter['key']` read on one answers `undefined` without complaint.

  This matters because a consumer branches on `cache.frontmatter` being PRESENT, and slices the block off
  with `frontmatterPosition`. The mock used to store an empty record and a position here, which reads as a
  note that has frontmatter holding nothing — a different answer from Obsidian's, and the reason
  `getFileCache(file).frontmatter` was truthy for a note whose block is `just a string`. Nothing on the
  consuming side needed changing when it was dropped: `parseFrontMatterTags`, `parseFrontMatterEntry` (so
  `parseFrontMatterStringArray` and `parseFrontMatterAliases` through it), `getAllTags`,
  `FileValue.getTags` and `FileValue.getProps` were all written for the no-frontmatter case already, and
  that is the same shape.

  The empty record it replaced was NOT a mistake at the time — it was itself a fix for a `strictProxy`
  stored there, whose `get` trap threw on every absent-key read. Both a plain `{}` and an absent record
  cure that; the measurement against `app.js` is what chose between them.

- **The three tag readers are Obsidian's own, and two of their habits catch a consumer out** (2026-09-17,
  `mg` / `yg` / `Ug` in Obsidian 1.14.2's `app.js`).
  - **`parseFrontMatterTags` reads ONLY a `tags` key, case-insensitively**, and there is no `tag` fallback —
    Obsidian never looks for one, so `tag: foo` yields nothing while `Tags: foo` yields `#foo`. It goes
    through `parseFrontMatterStringArray`, which TRIMS every entry, and then drops every entry that is empty
    and every entry holding a space, because a tag cannot contain one. So a `tags` list whose every entry is
    dropped answers an EMPTY ARRAY, while `null` means there was no `tags` entry at all, or a falsy one.
  - **`getAllTags` lists the FRONTMATTER tags first and the body tags second** — the opposite order to
    `FileValue.getTags`, which reads the body first, and both match their Obsidian counterparts. It returns
    `null` only for a falsy cache and an empty array for a cache carrying no tags, which is how a caller
    tells "no cache" from "no tags"; its parameter is widened to `CachedMetadata | null` for that reason,
    since `obsidian.d.ts` declares it non-nullable while `MetadataCache.getFileCache` really does answer
    `null`. It never deduplicates: a tag in both the frontmatter and the body appears twice.

- **The rest of the `parseFrontMatter*` family reads exactly what Obsidian's own does, and three of its
  habits catch a consumer out** (2026-09-18, `vg` / `mg` / `gg` in Obsidian 1.14.2's `app.js`).
  - **`parseFrontMatterAliases` reads ONLY an `aliases` key, case-insensitively**, and there is no `alias`
    fallback — the same defect the tag reader had, and Obsidian looks for one no more here than there, so
    `alias: foo` yields nothing while `Aliases: foo` yields `foo`. It goes through
    `parseFrontMatterStringArray` too, so every alias is TRIMMED, and then drops every entry that is empty
    once trimmed. A list whose every entry is dropped answers an EMPTY ARRAY; `null` means there was no
    `aliases` entry at all, or one that is neither a string nor a list. Unlike the tag reader it keeps an
    alias holding a space, which is a perfectly good alias.
  - **`parseFrontMatterStringArray` answers `null` for any FALSY entry**, before it ever looks at the
    entry's type — so `aliases: ''` and `tags: ''` are `null`, not `['']` and not `[]`. An entry-less list
    is not falsy and still answers `[]`.
  - **`parseFrontMatterEntry` only reads an OWN key, and returns what is stored verbatim.** It guards with
    `Object.hasOwn`, so `parseFrontMatterEntry(fm, 'toString')` answers `null` rather than the prototype's
    method, and a key explicitly present holding `undefined` reads as `undefined` rather than `null` — the
    one way a caller can tell a key that is there from a key that is not.
