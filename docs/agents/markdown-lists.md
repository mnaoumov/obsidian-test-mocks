# The Markdown parser: list items

- **A list item starts where its CONTAINER's content starts, and nests by content column** (2026-10-12, measured on a
  real Obsidian 1.14.4 over CDP). The mock used to start every item at its line start, so `position.start.col` was
  `0` for every item, and the parent lookup compared indents, which made `- A\n  - B\n  - C` report `B` as `C`'s
  parent. Each of the following changes what a consumer observes:
  - **A nested item's `position.start` is its parent's content column**, which is where the item's marker sits when it
    is indented exactly that far. `- B` indented two spaces under `- A` starts at column 2, and `* B` indented four
    spaces under `* A` also starts at column 2, with the extra two spaces inside the item. A top-level item keeps its
    indent and starts at the line start. A tab is never split, so under tabs the item starts at the first character at
    or past that column (`\t- B` under `- A` starts at column 1).
  - **The parent is the nearest open item whose content column the marker reaches**, CommonMark's containment rule.
    The content column is the marker's end plus the whitespace after it, up to four columns of it. So `-   A` takes a
    `- B` indented three spaces as a SIBLING, and an item opened as a sibling closes the one before it. Obsidian counts that whitespace even
    for an item with nothing after its marker, where strict CommonMark would not.
  - **An item is its nested list's parent only when it has more than one child** and no other block follows that list
    inside it (2026-10-12, the worker's own rule). So an item holding nothing but one nested list is no parent, and the
    list is rooted at its own first line, as if it stood alone: `- \n  - C` gives `C` the parent `-1`. An empty item
    gains a child from any later block it holds, a lazy line, a quote or a one-line comment among them
    (`- \ntext\n  1. G` gives `G` the parent `0`), and from a second nested list of another kind (`- \n  1. G\n  - C`
    parents both to `0`). A task item with no text after its checkbox is not empty.
  - **Obsidian strips an item's later lines before it reads them, and a nested item starts where that leaves it**
    (2026-10-12, `remark-parse` 8's list tokenizer, read in the worker). It strips each later line to the least indent
    among them, counting only lines indented past the item's container, and to at most the marker's width with the
    spaces after it. That width is one column wider for `1.` to `9.` followed by a single space, so `1. A\n    - D`
    starts `D` at column 4 where its content column is 3, while `1. A\n    - D\n   - E` starts it at 3. The same column
    decides an indented code block: `1. A\n       - D` is an item, and `1. A\n       - D\n   - K` makes `D` a paragraph
    line of `A`, because the later `- K`, indented three spaces, lowers it. A nested item's lines are measured from
    where its PARENT's strip leaves them, not from the parent's content column, which differs for a widened marker:
    in `9. C\n    1. R\n    text\n       - M`, `text` sits at the start of `C`'s stripped text, so it lowers nothing and
    `M` starts at column 7. Inside a blockquote the later lines are read past their quote prefixes the same way
    (2026-10-12), so `> 9. C\n>        - M\n>    - K` makes `M` a paragraph line of `C`.
  - **A list that starts on line 0 is rooted at `-1`, not `-0`.** Everywhere else the root parent is still the
    negative of the list's first line.

- **Blank lines alone never end a list; only content the list cannot hold does** (2026-10-12, measured on a real
  Obsidian 1.14.4 over CDP). The mock used to start a new list, with its own `list` section and root parent, at every
  line gap, so `- A\n\n- B` gave `B` the parent `-2` and two sections where Obsidian gives `-1` and one. Now:
  - **After a blank line, a line indented less than the list's root item's content ends the list**, and one indented
    at least that far stays inside it (`- A\n\n  text\n\n- B` is one list, `- A\n\n text\n\n- B` is two).
  - **With no blank line before it, only a heading, a code fence, a thematic break or a `%%` comment the line does not
    close ends a list.** Any other line is a lazy continuation of the item above, including a blockquote, a `$$` block,
    a one-line `%% … %%` comment, HTML and a table, so `- A\n> q\n- B` is one list.
  - **A top-level item of another kind starts a new list**, gap or no gap: another bullet character (`-` then `*`), or
    another ordered delimiter (`1.` then `2)`). A nested item may differ from its siblings without effect.
  - **A block after a nested list inside the same item re-roots that nested list at its own first line**, the way a
    list nested in an empty item is rooted. In `- A\n  - B\n\n  text`, `B`'s parent is `-1`, not `0`. A nested list
    that only further lists follow keeps its item as the parent.
  - **A list section ends at the end of the last line the list holds**, which is content after the last item when the
    list holds some, rather than at the last item (2026-10-12, 2,600 of 20,000 fuzzed notes differed here before). The
    end is that line's whole length, trailing whitespace included (`- A` then `x` and two spaces ends at 7), and a
    whitespace-only line indented to the root item's content is a line the list holds (`- A\n  - B` then a line of two
    spaces ends at 12, past `B`'s end).
  - **A nested item of another kind is no sibling**, so an item followed by one after a blank line keeps its last line
    as its end: in `1. A\n   - K\n\n    1. R`, `K` ends at 11, not at the blank line's start.

- **Lists inside a blockquote or callout are list items too** (2026-10-12, 60 shapes measured on a real Obsidian 1.14.4
  over CDP). The mock used to report no `listItems` for them at all. Now:
  - **An item starts just past the quote prefix**, which is each `>` plus the one optional space after it. In
    `> - A` the item starts at column 2, in `>- A` at column 1, and in `>  - A` at column 2, with the extra space inside
    the item. Nesting is decided by columns counted from that point, so `>   - B` under `> - A` is nested.
  - **A list belongs to one blockquote depth.** A list in a quote is its own list, rooted at its own first line, even
    when the quote sits inside an item of an outer list. So `- A\n> - B\n- C` gives `B` the parent `-1` and `C` stays
    `A`'s sibling. An item at a shallower depth ends every deeper list.
  - **A line outside the quote ends a quoted list** when it is blank, follows a blank line, or can interrupt a paragraph.
    Any other such line is a lazy continuation, so `> - A\ntext\n> - B` is one list.
  - **A quoted list has no `list` section.** The blockquote's own section is the only one Obsidian reports.
  - **A tab right after a `>`, or after its optional space, starts no item**, as measured: `>\t- A` and `> \t- A` give
    none, while `>  \t- A` gives one. A fenced block inside a quote is a code zone, so it holds no items, tags or links.
  - **That tab is four columns of indent wherever it sits** (2026-10-23, fuzzed against Obsidian 1.14.4's own metadata
    worker): `remark-parse` 8 reads the quote's content as text of its own, which the tab starts. So it opens an
    indented code block, and a `>` after it is no nested quote either: `>\t> - a` is one blockquote with no item, while
    `>  \t> * x` nests a quote holding an item. It counts as four columns for a list item the line continues too, so
    `> - a\n>\t- b` nests `b`. The pre-pass (`advanceLineColumn`) and the parser's quote prefix (`getQuoteLevelEnds`,
    through `isNestedQuoteMarkerIndented`) measure it the same way, since a disagreement between the two is a crash.
  - **A `>` past a line's quote prefix, before its first marker, opens a blockquote inside the item the line
    continues** (2026-10-23): in `>1. a\n>\t>1. b` the tab makes the second `>` no level of the line's prefix, and `b`
    is the root of a list one quote level down, starting just past it.

- **A list item's `position.end` covers what the item holds, not just its marker line** (2026-10-12, 100 shapes
  measured on a real Obsidian 1.14.4 over CDP, and checked against its own metadata worker, the `worker.js` shipped in the
  app's archive, which runs offline in Node and gives the same answers). The worker takes the end of the item's parsed node and
  then, for an item with more than one child, moves it back to the end of its last child that is NOT a list. So:
  - **A nested list never extends its parent's end.** In `- A\n  - B`, `A` ends at the end of `- A`. An item with
    nothing after its marker is the exception, because its only child is the nested list: `- \n  - B` ends where `B`
    does.
  - **Content after the marker line extends it**: a continuation line (`- A\n  more`), a lazy line (`- A\ntext`), and a
    block after a blank line (`- A\n\n  text`) all do, and a block after a nested list does too (`- A\n  - B\n\n  text`
    ends `A` at the end of `text`).
  - **A blank line indented at least as far as the item's content belongs to it**, so `- A\n  \n- B` ends `A` at the end
    of the `  ` line, while `- A\n \n- B` does not.
  - **An item that holds only its first paragraph and is followed, after blank lines, by its own SIBLING ends at the
    start of the first blank line**, past the containers' prefix: `- A\n\n- B` ends `A` at line 1, column 0, however
    many blank lines there are, and `> - A\n>\n> - B` ends it just past that line's `>`. A following item that is not
    its sibling, a paragraph, or the end of the note leaves the end at the last line, and an item with more than one
    child never takes it.
  - **A line indented four or more columns after a quoted list, outside the quote, ends the quote**, unless an item of
    an outer list holds that quote: `> - A\n    text` ends `A` at the end of `> - A`, and the line is an indented code
    block. An outer item continues on such a line, so `- A\n> - G\n    text` keeps it a lazy continuation of `G`.

- **No list item is found inside a block that hides it** (2026-10-12, measured on a real Obsidian 1.14.4 over CDP,
  fuzzed against its own metadata worker). Those blocks are a fenced code block, a `%%` comment, a `$$` math block,
  an HTML block and an indented code block, and `src/internal/markdown-parser/markdown-leaf-blocks.ts` finds them, container by
  container, before the list parser runs. Several of their habits are not CommonMark's:
  - **An HTML block hides items like a fence** (2026-10-12): one of the first five kinds up to the line holding its end
    marker (`<!-- c\n- a\n-->\n- b` has the one item `b`), and one of the last two up to the next empty line. A lazy
    line continuing an item opens one inside the item when it is one of the first six kinds, which interrupt the
    paragraph there, so `- a\n<div>\n  - n` has the one item `a`; a lazy `<span>` does not.
  - **Some list-shaped lines are something else** (2026-10-12). `remark-parse` tries a thematic break before a list
    item, so `* * *` and `- - -` are breaks, inside an item and a blockquote too. A table read where a block starts
    takes its rows, so `a | b\n- | -\n- c | d` is one table; a table cannot interrupt a paragraph, so the same rows inside
    an item after its first line are items. A link reference definition hides the lines its destination and title run
    onto, so `[c]:\n```\n- a` has the item `a` and no fence.
  - **An unclosed block runs to the end of its container**: the end of the note at the top level, the end of the list
    item or blockquote it sits in otherwise. So `%%\n- A` and `` ```\n- A `` have no items, and in
    `- A\n  ```\n  - B\n- C` the fence hides `B` and ends with `A`.
  - **A comment or a math block closed on the line that opens it is a paragraph**: `%% x %%` and `$$ x $$` hide
    nothing, and a `%% x %%` line after a list item is a lazy continuation of the item, not an interruption. A comment
    ends on the first later line that holds `%%`. A math block ends on the first later line whose only `$` run is the
    one it ends with, at least as long as the opening run, so `$$ x` and `$$ x $$` close nothing while `x $$` does. The
    note's last line opens no math block, since Obsidian wants a line break after the opener: `> - K\n$$` is a lazy
    continuation of `K`.
  - **Laziness reaches every open block, not just a paragraph**: in `- A\n  ```\nx\n  - B` the unindented `x` is a line
    of the fence, so `B` is hidden. Only a line that interrupts a paragraph, a blank line, or a line after one ends
    the block early.
  - **A lazy `$$` line opens a math block inside the item it continues**, so `- A\n$$\n  1. G` has the one item `A`;
    after a blockquote it ends the quote and opens one at the top level instead, unless that quote sits in an item, which
    then holds the math block. A lazy `>` line likewise opens a blockquote inside the item, which its later `>` lines
    continue, and a line that ends such a quote without an empty line before it stays in the item. An item that quote
    opens with nothing after its marker holds a lazy line after it (`+\n> - \na` ends the quoted item at 8), and a line
    that closes the outer item closes the quote and its item with it, so in `1. G` indented two spaces, then `> - a`,
    then `-` indented four spaces, the quoted item ends at 12, before the indented code (2026-10-13).
  - **A `$$` inside a list item opens a math block only when a line break follows it in the text the item gathers**
    (2026-10-12). Obsidian gathers an item's lines before it reads any block in them and drops trailing empty lines,
    so `1. G` indented two spaces, then `$$`, then a line of two spaces reads `$$` as a lazy paragraph line and ends
    `G` at 9. A line the item's strip leaves empty
    counts as empty (a tab under a two-column strip goes whole, so `+ L\n  - C\n$$\n\t` ends `C` at the `$$`), and a
    sibling after empty lines leaves one behind, so `- A\n$$\n\n- B` does open one. The same test decides whether a `$$`
    leaving a blockquote nested in an item ends the quote.
  - **A tab-led whitespace-only line continues a paragraph** outside a list item, because `remark-parse` 8 reads a tab
    as four columns of indent and takes the line without looking further: `text` indented one space, then a lone
    tab, then `9. C` is one paragraph.
  - **An item that ends inside an unclosed block before a sibling ends at the first empty line**, where an item with
    more than one child otherwise ends at its last child: `- A\n  ```\n\n- B` ends `A` at line 2, column 0. A line of
    whitespace inside a fence is a line of the code and extends the item.
  - **A marker indented four or more columns is an indented code block**, not an item, at the top level, and four or
    more columns past the content of the item above (`- A\n      - D`, a continuation of `A`), with one
    exception Obsidian makes: on a line that closes a list item, a marker of the item's kind at any indent is the next
    item (`-   A\n   - B\n    - C` has three items). A marker of another kind ends the list there and starts an
    indented code block (a `- K` indented three spaces, then a `1. R` indented four, has the one item `K`).
  - **Only a bullet or an ordered marker numbered exactly 1 interrupts a paragraph**, so `text\n2. B` and
    `- A\n  2. B` have no item `B`, while `text\n1. B` does.
  - Not modeled, and still found by the fuzz (13 of 20,000 list-shaped notes, from 52; 84 of 20,000 ordered and
    tab-indented ones, from 209): **a tab that a container takes only part of on a line that holds text.**
    `remark-parse` 8 strips a whole tab even when it takes only part of the tab's columns and then measures the rest
    afresh, so a later column shifts by a different amount on each line: `- A\n\t- D\n\t\n    text` nests `D` and lets
    it hold `text`. Only a whitespace-only line is measured that way here. Doing it for every line means comparing each
    line's columns level by level after each strip rather than as absolute visual columns, across both the pre-pass and
    the list parser, which a tab-indented item followed by space-indented content does not justify (decided 2026-10-12).
  - **A line after a blockquote that starts an ordered item not numbered 1 stays in the quote** (2026-10-12). Such an
    item cannot interrupt a blockquote, so Obsidian takes the line into the quote lazily and reads it there with the
    quote's prefix as if it had no width: as a quoted item after an item, a heading or an empty `>` line
    (`>\n9. C` is one blockquote holding the item, `> - q\n2. y` one holding two lists), as paragraph text after a
    paragraph (`> text\n9. C` has no item), as a line of an open fence, and as paragraph text of a quoted item it is
    indented to the content of (`> - q\n  2. y` is one item). A bullet, an item numbered 1, a thematic break and a line
    indented four or more columns still end the quote. The pre-pass records such lines in `lazyQuoteLines`.
  - **A line holding several markers starts an item at each, nested in the one before it** (2026-10-12): `- - x` is an
    item holding a nested item (`[0, 5, -1]` and `[2, 5, -1]`, the outer item holding nothing but the nested list), and
    `- - - x` three. `* * *` and `- - -` alone are still thematic breaks. The pre-pass records every marker's index in
    `itemMarkerIndexes`, and the parser reads each later marker's item off a copy of the line whose characters before
    the marker are spaces, so every column stays where it was. A later line that lowers the outer item's strip does not
    move such a nested item (2026-10-23): the item's own line is never stripped, so `1. - x\n y` starts the `-` at 3.
    The mock used to start it one column past the outer item's start, where the definition scan then found no marker
    and threw, leaving the note without a cache.
  - **A `>` between two markers on a line puts the later item in a blockquote** (2026-10-23, measured with Obsidian
    1.14.4's own metadata worker). In `- > 1. first` the `1.` item starts at column 4, just past the `>` and its one
    optional space, and is the root of a list of its own (`-1`) one quote level down. Such a `>` begins the content
    of the item before it, so any indent may precede it (`> 1.   > 1. x` nests a quote too), and a marker right after
    it takes no space (`1. >1. - x` starts the `1.` at column 4). The depth and the prefix come from the raw line,
    because the masked copy has lost the character after each `>`. Masking the `>` away along with everything else
    used to start that item at the outer item's content column, on the `>` itself, and the definition scan
    (`markdown-container-definitions.ts`) then found no marker there and threw, which left the whole note without a
    cache.

- **A list marker that ends its line opens an empty list item** (2026-10-12, measured on a real Obsidian 1.14.4 over CDP
  and fuzzed against its own metadata worker). `remark-parse` 8 wants whitespace, a line break or the end of the note
  after a marker, so `-\ntext`, `1.\ntext` and a lone `-` are each one item and a `list` section, where the mock used to
  read a paragraph. That also fixes `---\na: 1\n----\ntext`, whose fourth `-` is such an item. Four habits come with it:
  - **It interrupts a paragraph as an item with text does**, a bullet or an ordered marker numbered 1 (`a\n*\nb`).
  - **Its content starts right past the marker**, with no column for the space it lacks, so `-\n - b` nests `b` and
    `2.\n  - C` nests `C`.
  - **A lone `-` under one line of text, at no indent, is a setext underline**, because `remark-parse` 8 tries a setext
    heading before a list: `a\n-` is the heading `a`, and so is a lone `-` under a line that opens a block inside an
    item or a blockquote, under a lazy line an item holds after a block that is no paragraph, under `[x]: /u` and under
    `<div>`. A line followed by such an underline also ends a blockquote it would otherwise continue lazily
    (`> a\nb\n-`). Under two lines of text, or under a lazy line of a paragraph, it is still an item.
  - **A marker-like run that starts no item counts as indent** when the list decides whether a line stays in its item:
    `remark-parse` 8 adds the run's width before it finds no whitespace after it. So `-\n\n-x`, `- a\n\n1.x` and
    `-\n---` are each one item, while `10.\n\n9.x` is an item and a paragraph. It matters only next to an item whose
    content starts that close, which is mostly an empty one.

- **A tab after a list marker starts an item, and the marker's whitespace is `remark-parse` 8's, not CommonMark's**
  (2026-10-13, measured on a real Obsidian 1.14.4 over CDP and fuzzed against its own metadata worker). `-\tx`,
  `1.\tx` and `-\t` are each an item, and `- a\n-\tb` is two. Before that the mock read a paragraph, or folded the line
  into the item above. `getItemContentColumn` (`markdown-leaf-blocks.ts`) is the one place both the pre-pass and the
  list parser take the content column from:
  - **A tab right after the marker is the whole of its whitespace**, and the content starts at that tab's stop, so
    `-\tx` has its content at column 4: `-\tx\n  - y` is two siblings, and `-\tx\n\t- y` nests `y`.
  - **Only SPACES count after the marker**: one to four of them, and one column when there are more. A tab after them
    is content, so `- \tx` has its content at column 2 and nests a `- y` indented two spaces, where the mock used to skip the tab too and
    put the content at column 4. Likewise `-    \tv` stops at column 5, after its four spaces.
  - The item's lines are stripped to that tab's stop as well (`getBulletWidth`), past the indent and a widened marker.

- **A backtick fence whose info string holds a backtick does not end a list** (2026-10-13). It is no fence, so
  `- a\n``` a`b\nx` is one item holding all three lines. The list parser's own interrupting-line check used to read it as
  a fence, although the pre-pass already did not.

- **A kind-6 or kind-7 HTML block ends only before a line its containers strip to nothing** (2026-10-13, read in
  `remark-parse` 8's HTML tokenizer, whose end test for those kinds is `/^$/`). A line of spaces or a tab is one of its
  lines, so `<div>\n  \n- a` is one `html` section and no item. Inside a list item the line is first stripped as the item
  strips every later line, whole whitespace characters up to its removal width, so `- <div>\n \n  - b` still ends the
  block and nests `b`, while `- <div>\n   \n  - b` does not. A blockquote strips its `>` and one space, so after
  `> <div>` a `>` line with one space after it ends the block, and one with two spaces does not.

- **A line leaving a blockquote that a list item holds is measured after the item strips it** (2026-10-13). The rule
  that a line indented four or more columns ends a quoted list applies to the indent left once the outer item, which
  gathers the line lazily, has stripped it. So `-    v\n> > - K\n    text` keeps `text` in `K`: the item's content
  starts at column 5, its later lines are stripped by 4, and nothing is left of the indent.
