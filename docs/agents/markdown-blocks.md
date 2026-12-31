# The Markdown parser: positions, sections, headings, footnotes and block ids

- **Reference `position.end.offset` is exclusive.** `src/internal/markdown-parser/markdown-parser.ts` reports every
  cache position (links, embeds, headings, tags, list items, sections, frontmatter) with an
  **exclusive** end offset (`start + length`), matching Obsidian, so
  `content.slice(start.offset, end.offset)` reconstructs a reference's `original` exactly. This is what
  lets `@mnaoumov/obsidian-lib`'s `editLinks` write path (`applyFileChanges` → `validateChanges`) match the
  sliced source against `reference.original`.

- **A note with CRLF or lone-CR line breaks parses as its LF form does** (2026-10-12, measured with Obsidian 1.14.4's
  own metadata worker). Obsidian takes `\r\n`, `\n` and a lone `\r` as one line break each, and reports every position
  in the ORIGINAL text, a line ending before its `\r`. `parseMarkdownContent` parses a copy with each break turned into
  `\n`, which keeps every line and column, and moves each position back to the same line and column of the original.
  Before that, a CRLF note had no list items or list sections at all, since `.*$` stops at the `\r`, and its code fences
  went unrecognized, so a tag inside one was reported. A lone-`\r` note collapsed onto line 0. A link whose text spans a
  line break keeps the `\r\n` in `original` and shows `\n` in `displayText`, as Obsidian does.

- **The blocks around the lists are read by Obsidian's own block grammar** (2026-10-12, read in Obsidian
  1.14.4's `worker.js` and fuzzed against it: 15,000 notes with no list item and no frontmatter agree). That worker is
  `remark-parse` 8 with `commonmark` and `gfm` on and two block tokenizers of Obsidian's own, and
  `src/internal/markdown-parser/markdown-gap-blocks.ts` ports each tokenizer it runs. The mock used to split a gap at blank lines and
  trim each part, which lost the indent, missed every block that interrupts a paragraph, and typed only four kinds. Now:
  - **A section starts at its line start, indent included, and ends at its last line's end, trailing whitespace
    included.** a quote indented three spaces starts at column 0, and a paragraph line with two trailing spaces ends after them.
  - **A line opening with a tab, or with four spaces, is indented code**, outside a paragraph, which takes it as a
    continuation. A tab after a space indents nothing, so a line opening with a space and a tab is a paragraph. A
    block's last line holding only its indent belongs to it only when a line break follows (2026-10-12): a `code` line
    indented four spaces, then a lone tab, ends the block at the end of `code`, and with a line break after the tab at
    the end of the tab.
  - **A paragraph is interrupted** by a thematic break, an ATX heading, a fence, a comment, a math block, a blockquote and
    an HTML block of the first six CommonMark kinds, so `para\n> q` is two sections. A table and an inline tag such as
    `<span>` are not interruptions.
  - **A blockquote takes lazy lines** until a blank line, or a line that opens indented code, a fence, a comment, a math
    block, an ATX or setext heading, a thematic break or one of those HTML blocks.
  - **New section types**: `html`, `table`, `comment` and `math`, besides `paragraph`, `blockquote`, `callout`, `code`,
    `thematicBreak` and `heading`. An unclosed fence, comment, math block or HTML block of the first five kinds runs to
    the end of the gap, its final line break included. A comment ends just past its closing `%%`, and the rest of that
    line starts a paragraph. A math opener needs a line break after it, so a note ending in `$$` is a paragraph.
  - **A table row needs a `|` past its first character, and keeps the header's choice of a leading `|`**, so a table
    whose header is `a|b` ends at a row `|x|y|`.
  - **Setext headings and ATX headings the heading regex misses are headings**: `a\n===`, an empty `#`, and `# x` indented two spaces each
    get a `heading` section and a `HeadingCache`. A setext heading needs exactly one line of text, so `a\nb\n---` is a
    paragraph and a thematic break, and an underline with trailing spaces is no underline. Every ATX heading's text drops
    its closing `#` run, as Obsidian's does (`# A #` is `A`), and `#\nText` is an empty heading and a paragraph, where
    the heading regex used to carry `\s+` across the line break and read a heading `Text`.
  - **Every heading comes from the same scan** (2026-10-12), so a heading line inside an unclosed fence, comment, math
    block or HTML block is a line of that block and no heading at all: `<!-- c\n# H` is one `html` section, as in
    Obsidian. A regular expression over the whole note used to find headings first, which split such a block in two.
  - **`definition` and `footnoteDefinition` sections** (2026-10-12, ports of the worker's tokenizers). Neither interrupts a
    paragraph, so `para\n[a]: /u` stays one paragraph. A definition's destination and title may each follow a line
    break, even an empty one before the destination, and a title that opens and never closes spoils the whole definition
    rather than being left out (`[a]: /u\n"title` is a paragraph). A footnote definition takes lazy lines and lines
    indented four columns, and ends at an empty line followed by a line indented less, or at a line that starts another
    block, a bullet or an item numbered 1 among them but no comment and no block id: the worker installed its footnote
    tokenizer before those two existed. An empty first line (`[^1]:`) ends it at once.

- **`referenceLinks`, `footnotes` and `footnoteRefs` are filled** (2026-10-12, read in Obsidian 1.14.4's `worker.js`, which
  runs `remark-footnotes` 2 with inline notes on, and fuzzed against it). Four habits catch a consumer out:
  - **A reference counts only when a definition carries its label.** `a[^x]` with no `[^x]:` anywhere is plain text and
    no `footnoteRefs` entry. Labels match ignoring case, and both entries are keyed by the label lower-cased; a
    `referenceLinks` entry keeps its label as written, escapes and spaces included, and its `link` is the destination
    unescaped with its character references decoded (`/u\_x&amp;` reads `/u_x&`). A named reference is decoded through
    the document, so with no `document` it stays as written.
  - **An inline footnote `^[text]` is a `footnotes` entry at its TEXT, keyed `[inline<n>`**, where `n` counts the inline
    footnotes and the definitions first referenced before it in the note, so `a[^1] ^[x]` keys the second `[inline1`. An
    empty `^[]` is a `footnoteRefs` entry keyed `''` instead. A reference or an inline footnote inside an inline
    footnote counts for nothing.
  - **A note that references any footnote gets two more sections, `text` and `element`, both empty**, on the line after
    its last block, at column 0, and at the offset that block ends at, which is not that line's start. The last block
    counts even when it is a standalone block id, which is dropped only afterwards. The `element` section is the list of
    footnotes the worker renders, and it takes the last block id in the footnotes it copies there, an id ending an
    inline footnote's text included, which the paragraph holding that footnote does not take. So
    `[^n]: x ^id\n\nt[^n]` gives `blocks.id` the `element` section's position, not the definition's.
  - **A definition inside a blockquote, a callout, a list item or a footnote definition counts** (2026-10-13), at any
    depth, as it does in the worker, which walks the whole tree: `- [a]: /u\n> [^1]: z\n\nq[^1]` has a reference link at
    2, a footnote at 12, just past the quote prefix, and a resolved reference. Each container's lines are read with its prefix stripped,
    a callout's header line left out, and run through the same block scan as the top level, so a definition still
    cannot interrupt a paragraph there (`> q\n> [a]: /u` has none). An item's later lines lose the least indent among
    them up to its marker's width, which is one column wider for a widened ordered marker (`1. x\n\n    [a]: /u` puts it
    at 10), and an item's checkbox is no part of its text (`- [ ] [a]: /u`).
  - Approximated: a list inside a footnote definition is not one the parser finds, so a definition in its items is
    missed, and the inline scan knows escapes, code spans and fenced code but no other inline construct.

- **Block ids are assigned, and `blocks` is filled** (2026-10-12, read in Obsidian 1.14.4's `worker.js` and fuzzed
  against it). An id is `^` and a run of letters, digits and `-`, and `blocks` keys each one lower-cased, sections first
  and list items after them, each entry sharing its section's or item's `position`. Five habits catch a consumer out:
  - **Inline, the id must END the text** of a paragraph or a heading, with the `^` at a token boundary: starting the
    text, following whitespace, or right after any other inline token (2026-10-13). So `para ^abc` and `para\n^abc` take
    `abc`, and so do `a\*^abc` (an escape), ``a`c`^abc`` (a code span), `a*b*^abc`, `a[[w]]^abc`, `a #t^abc` and
    `x@y.z^abc`, while `a ^x\nb`, `para^abc`, `a*^abc`, `a\q^abc` (no escape) and `para ^abc` followed by trailing spaces
    take nothing. A heading keeps the id in its `heading` text (`# H ^id` reads `H ^id`).
  - **An id can also end the CONTENT of an inline token**, since emphasis, strong, a `~~` deletion, a highlight, a `%%`
    comment and a link's text are each tokenized on their own: `*a ^x* b` gives the paragraph `x`. A `comment` section
    takes the id ending what it holds, as does a comment block inside a quote, an item or a footnote definition, which
    interrupts the paragraph before it. An inline footnote's text is still the footnote list's, not the paragraph's.
    `src/internal/markdown-parser/markdown-inline-block-ids.ts` ports the worker's inline tokenizer loop to decide all of this; a link's
    destination, an HTML tag, an autolink and a bare URL are approximated there, since only where they end matters.
  - **A standalone id goes to the top-level section before it, whatever that is** - a code block, a definition, a list,
    even the frontmatter's `yaml` section - and leaves no section of its own. It needs the end of the note or an empty
    line after it, so `^abc\n- a` is a paragraph `^abc`, which takes `abc` inline. A note that opens with one keeps no
    trace of it, and one after an inline id overrides it.
  - **A section takes the LAST id inside it**, so `> a ^x\n>\n> b ^y` gives the blockquote `y`, and a table takes the id
    ending a cell. **A list item takes the FIRST** among its own blocks, the lists nested in it left out, while the list
    section takes none but a standalone id after it. An item in a quoted list takes none at all: only the blockquote
    does.
  - Approximated: the mock reads ids off the text rather than off a parsed tree, so a `^id` ending an unclosed fence,
    or an HTML block, inside a blockquote or an item counts here and not in Obsidian.

- **A callout gets a `callout` section, not a `blockquote` one** (2026-10-12, measured on a real Obsidian 1.14.4 over
  CDP and read in its `worker.js`). Obsidian's blockquote tokenizer tests the block's FIRST line only: past the `>` and
  the one optional space after it, the line must open with `[!`, a non-empty type, `]`, an optional `+` / `-`, then
  whitespace or the end of the line. So `> [!NOTE]`, `>[!note]` and `> [!tip]- Fold` are callouts, while `>  [!note]`,
  `>\t[!note]`, `> [!]`, `> [!note]x`, a header on a later line, and `> > [!note]` (the outer block stays a blockquote)
  are not.
