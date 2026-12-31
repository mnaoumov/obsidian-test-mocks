# Bases values

- **Every Bases `Value` carries an icon, a key list and property access** (2026-09-17, read in Obsidian 1.14.2's
  `app.js`). `Value.icon` is the lucide name for the value's type, assigned per class in the constructor as
  Obsidian assigns it, so a subclass that declares none inherits the one above it: `lucide-file-question` on the
  base and on `NullValue`, `lucide-text` on `StringValue` and on `TagValue`, `lucide-binary`,
  `lucide-check-square`, `lucide-regex`, `lucide-calendar-range`, `lucide-file`, `lucide-code-2`,
  `lucide-image` on `IconValue` and `ImageValue`, `lucide-link` on `UrlValue` and `LinkValue`, and
  `lucide-list` on `ListValue` AND on `ObjectValue` — the app really does give an object the list icon.
  `DateValue` picks by its own `time`: `lucide-clock` with it, `lucide-calendar` without, which
  `RelativeDateValue` inherits. The one icon no EXPORTED class carries is `lucide-tags`, which belongs to
  the internal tag-list subclass below.
  - **`keys()` lists what a formula's `.` access can reach and `objectAccess(key)` reads it**, matched without
    regard to case. `StringValue` and `ListValue` add `length`; `DateValue` adds `year` / `month` (from `1`) /
    `day` / `hour` / `minute` / `second` / `millisecond` / `timestamp`, all local; `DurationValue` adds the
    eight units, each measured Obsidian's way by shifting *now* and taking moment's fractional difference, so a
    calendar unit depends on the current date; `ObjectValue` REPLACES the list with its own keys and routes
    access to `getInsensitive`, so an unknown key gives `NullValue.value` rather than `null`. Everything else
    inherits the base, which lists nothing and answers `null`.
  - **`FileValue.objectAccess` answers all fifteen keys Obsidian's does.** Ten come off the `TFile` itself;
    `folder` throws when the file has no parent folder, where Obsidian reads it unguarded. The other five —
    `links`, `embeds`, `backlinks`, `tags` and `properties` — go through `FileValue.getLinks` / `getEmbeds` /
    `getBacklinks` / `getTags` / `getProps`, and four of their habits are worth knowing:
    - **Each accessor MEMOIZES on first call and is never invalidated**, exactly as Obsidian's `_cachedLinks`
      and its four siblings do. A value built before the vault changed goes on answering what it answered
      then; build a fresh `FileValue` to see the new state.
    - **`links` reads the file's OWN cache, `backlinks` reads the link GRAPH.** So `links` lists frontmatter
      links, then body links, then embeds (`iterateRefsForFile`'s order — an embed is an outgoing link too),
      including links that resolve to nothing; `backlinks` walks `resolvedLinks` and therefore lists only
      resolved ones, once per source note, each shown by that note's short name.
    - **`tags` and `properties.tags` both print `#alpha` for a frontmatter `tags: [alpha]`**, by two
      different routes, as they do in Obsidian. `tags` goes through `parseFrontMatterTags`, which
      `#`-prefixes the text before a value is built; `properties` wraps the RAW frontmatter, and the
      `#`-prefix arrives later, from the `TagValue` constructor — it overwrites the wrapped text with its
      `#`-prefixed form, so `new TagValue('alpha').data` is `#alpha` and only the construction hooks still
      see the text as passed. The two routes therefore agree on display AND on `equals`, and matching was
      never in question: `tagMatches` normalizes on its own.
    - **`properties` carries the frontmatter evaluator**, which reads a string property as a wikilink, a URL
      or a date before falling back to the ordinary conversion, and reinstalls itself on every nested list
      and object so those readings reach the whole tree.

- **Every Bases value class carries Obsidian's own type NAME, and two members hang off it** (2026-09-18,
  `XG` and its subclasses in Obsidian 1.14.2's `app.js`). `Value.type` is the static Obsidian assigns per
  class; `obsidian.d.ts` declares it on `Value` and on four subclasses, and the mock used to assign it
  nowhere, so all seventeen read as `undefined`. The names are `Any` on the base and then `Null`, `String`,
  `Number`, `Boolean`, `List`, `Object`, `RegExp`, `Date`, `Duration`, `File`, `URL`, `Link`, `Image` and
  `HTML` - fourteen classes that own one.
  - **Five value classes deliberately have NONE of their own**, and inherit the nearest name above them
    exactly as they do in Obsidian: `NotNullValue` and `PrimitiveValue` answer `Any`, `RelativeDateValue`
    answers `Date`, and `IconValue` and `TagValue` answer `String`. So does the internal `TagsListValue`,
    which answers `List`. Adding a name to any of them would be inventing one.
  - **Two names in Obsidian's own list have no class here, and that is L1 rather than a gap**: `Markdown`
    and `Error`. `obsidian.d.ts` declares neither `MarkdownValue` nor `ErrorValue`, so neither becomes a
    `src/obsidian/` export, and their type names go with them.
  - **`Value.toString` is a STATIC on the class**, `return this.type`, so `String(StringValue)` is `'String'`
    and a subclass that declares no name of its own answers the inherited one. Neither `obsidian.d.ts` nor
    `obsidian-typings` declares it, and it is still a real Obsidian member rather than a mock-only one, so L4
    gives it its real name with no `__` suffix. It cannot move to `src/internal/` the way
    `ObjectValue.fromFrontMatter` did - a static whose whole effect is what `String(TheClass)` answers has to
    live on the class.
  - **`Value.prototype.type` is a separate accessor, and it answers the CONSTRUCTOR, not the string.** That
    is Obsidian's own oddity: `Object.defineProperty(e.prototype,"type",{get(){return this.constructor}})`,
    so the static `type` is a name and the instance `type` is a class object. The mock models both as they
    are; reconciling them would be inventing a third behavior. It reaches consumers through the strict proxy
    unchanged, because `constructor` is on the prototype chain and the trap passes it through.

- **Value comparison is Obsidian's own throughout, statics AND instances** (2026-09-17, `XG` and its
  subclasses in Obsidian 1.14.2's `app.js`). The statics answer identity first, then treat a missing value as
  equal only to another missing one - by truthiness, so an `undefined` the declared signature does not admit
  is answered rather than dereferenced - and then compare the two CLASSES before their contents.
  `looseEquals` tries strict equality first and then BOTH directions, `a.looseEquals(b) || b.looseEquals(a)`.
  - **The base instance pair answers `false`**, which is what makes the class test above load-bearing: each
    subclass's `equals` reads the other side's own fields (`other.data`, `other.time`, `other.file`) and
    never has to guard, because a value of another class cannot reach it through the static.
  - **Nine classes override, and they are Obsidian's implementations rather than approximations of them.**
    `PrimitiveValue` compares the wrapped data with `===` and loosely with `==`, so `BooleanValue(true)`
    loosely equals `NumberValue(1)` and `StringValue('1')`. `NullValue` equals every other null.
    `ObjectValue` compares key by key, `ListValue` element by element. `DateValue` compares the instant and
    whether the time is shown, and loosely drops to the day when either side hides it. `DurationValue`
    compares its seven components, and loosely compares LENGTH, so `1 month` loosely equals the 28 days it
    lasts in February. `FileValue` compares the `TFile` by IDENTITY, not by path. `UrlValue` and `LinkValue`
    weigh their display text, and a link its `sourcePath` too - so the same target written in two notes is
    two unequal links, which `looseEquals` then joins by resolving both. `DateValue`, `DurationValue`,
    `FileValue` and `LinkValue` each read a `StringValue` on the loose side, parsing it into their own type
    first.
  - **`RegExpValue` answers `false` to every comparison, its base's answer** - Obsidian gives it no override,
    so two values wrapping one pattern are unequal there and here.
  - **What this replaced was a string-form comparison on the base**, which stood in for all ten (2026-09-17,
    same read). It was wrong in ways the mock could observe: a date compared by how it PRINTS, a file by path
    rather than identity, a link with its `sourcePath` ignored, and `BooleanValue(true)` not loosely equal to
    `NumberValue(1)` because `'true'` is not `'1'`.

- **`NullValue` is a REAL singleton, and it prints `null`** (2026-09-18, `$G` in Obsidian 1.14.2's `app.js`).
  `NullValue.value` is the only way in: the constructor calls `super()` and then throws
  `Use NullValue.value instead of creating a new NullValue.` whenever `NullValue.value` is already set, which
  is Obsidian's message and Obsidian's ordering — a refused construction still fires `constructor__` and still
  assigns `icon` before it throws. The one call that gets through is the L5 `create__()` behind the
  `NullValue.value` initializer, which runs while the field is still unassigned, exactly as Obsidian's
  `NullValue.value = new NullValue()` does. The `@typescript-eslint/no-unnecessary-condition` waiver on that
  guard is the price: the field is declared non-nullable because it always is by the time a consumer can read
  it, and widening it would push an `undefined` onto every consumer that can never see one.
  - **Two things follow, and both are Obsidian's shape rather than gaps here.** `Value.equals` and
    `Value.looseEquals` answer from their identity check and never reach `NullValue.equals`, because both
    sides are necessarily the one object — `NullValue.test.ts` calls the override directly and says so, so the
    coverage is not quietly lost. And a mock that wants a null uses `NullValue.value`; `new NullValue()` in a
    consumer's test now throws.
  - **`toString()` answers `'null'`, not the empty string it used to.** The old doc asserted the empty string
    as intended behavior, so the claim was wrong as well as the answer. It is read further than it looks:
    `ListValue.join` — and through it `ListValue.toString` — writes it into the joined text, and
    `ListValue.unique` buckets by it, so `[null, 'a', undefined]` joins as `null|a|null` and uniques to one
    null rather than to an empty-string bucket.
  - **`BasesViewConfig.getEvaluatedFormula` was a third site of the same defect**: it built a fresh
    `NullValue` where Obsidian returns `$G.value` on each of its four non-evaluating paths (a missing key, a
    non-string value, a formula that parses to an error, a formula that throws). It now returns the singleton,
    which the guard would have forced anyway.
  - `NullValue.renderTo` DOES override, and has to: the base renders `setText(this.toString())`, so without
    the override every empty cell would show the word `null`. This bullet used to say the opposite, back when
    the mock's base rendered nothing; see the `renderTo` note below.

- **Every Bases value RENDERS now, and the render context builds the links** (2026-09-18, `XG` and the value
  region of Obsidian 1.14.2's `app.js`). `Value.renderTo` used to be a no-op on the base and on all sixteen
  subclasses, and the base's doc asserted that as intended. Obsidian has seventeen bodies: the base writes
  `el.setText(this.toString())`, and sixteen subclasses override it. Fourteen of those sixteen have a mock
  class, and all fourteen now carry Obsidian's own body.
  - **The base is the load-bearing change.** Giving it a real body changes what every subclass WITHOUT an
    override renders at once — `NotNullValue`, `PrimitiveValue`, `ObjectValue`, `DurationValue` and
    `RegExpValue` now render their string form, which is exactly what they do in the app, and none of them
    gets an override here because none gets one there. `NullValue` is the single subclass whose override
    renders LESS than the base, and dropping it would put the word `null` in every empty cell.
  - **Two of Obsidian's sixteen have no mock class, and that is L1 rather than a gap**: `ErrorValue` (a
    `.bases-formula-error` div with a warning icon, a message, a tooltip and click-to-copy) and
    `MarkdownValue`. `obsidian.d.ts` declares neither class, the same reason this file already gives for
    their two type NAMES being absent.
  - **What each of the fourteen renders.** `StringValue` writes `data` rather than `toString()` — the same
    text, Obsidian's own shape. `NumberValue` writes `∞` for an infinity and the ordinary string form for
    everything else, `NaN` included. `BooleanValue` builds a DISABLED checkbox whose `checked` is set as a
    PROPERTY, so the attribute stays absent and only `inputEl.checked` answers. `DateValue` builds a disabled
    `date` / `datetime-local` input, classed `mod-date` / `mod-datetime` by its own `time` flag;
    `RelativeDateValue` replaces it with a span carrying the same class and the relative text. `ListValue`
    builds a `.value-list-container` with one `.value-list-element` span per item and a `.value-list-gap`
    newline between each pair, rendering each item through its OWN `renderTo`, so a nested list nests a
    container. `IconValue` appends the icon its id resolves to, falling back to `question-mark-glyph`.
    `ImageValue` and `HTMLValue` are below. `TagValue`, `FileValue`, `UrlValue` and `LinkValue` do nothing but
    call the render context.
  - **`RenderContext` gained the `app` field and the three render helpers Obsidian's has** —
    `renderFileLink`, `renderExternalLink`, `renderTag` — all four real internals `obsidian-typings` declares
    and `obsidian.d.ts` omits, so per L4 they take their real names with no `__` suffix. `renderFileLink`
    builds the `span.internal-link` inside a `markdown-rendered` container, sets `data-href`, marks
    `is-unresolved`, suppresses a middle click's press default and opens the link through
    `Workspace.openLinkText` on a left or middle click. Note it resolves from the VAULT ROOT: Obsidian passes
    an empty source path, so a rendered `LinkValue` and `LinkValue.resolve` can disagree about a relative
    target.
  - **An embed size is not a label.** `renderFileLink` renders its display value into the link UNLESS the
    link resolves to an IMAGE and the display text parses as `200` or `200x100` — Obsidian's own guard, which
    is why `[[pic.png|200]]` shows the file name and `[[Note|200]]` shows `200`.
  - **Four pieces of Obsidian's wiring are deliberately NOT modeled**, each commented at its site: the
    context menus on a file link and an external link, `app.dragManager.handleDrag`, the `hover-link` trigger,
    the `window.open` click on an external link, and the global-search click on a tag. They need
    `App.dragManager`, `Workspace.handleExternalLinkContextMenu`, a translated menu label, a `window.open`
    jsdom does not have, and `App.internalPlugins` — which is unmocked ON PURPOSE (see
    [plugins.md](plugins.md)). A rendered external link and a rendered tag are therefore inert; everything about their markup is
    Obsidian's.
  - **`App.fixFileLinks` is implemented**, because `HTMLValue.renderTo` calls it. It walks
    `img, audio, video, source, iframe`, re-prefixes a desktop `file:///` src with
    `Platform.resourcePathPrefix`, and resolves an INTERNAL src through `MetadataCache.getFirstLinkpathDest` +
    `Vault.getResourcePath` — for the first four tags only, never for an `iframe`, which Obsidian walks and
    leaves alone.
  - **`ImageValue.renderTo`'s two branches are not symmetric, and the asymmetry is Obsidian's.** An internal
    path renders an `img` only when it resolves to a file whose extension is an image one, so a path that
    resolves to nothing — or to a note — renders NO element at all; an external source always gets its `img`.
    The mock's `Vault.getResourcePath` answers `''`, so an in-vault image renders an `img` with an empty
    `src`; spy on it for a test that needs a real path.
  - **The icon registry decides what an `IconValue` renders**, not the method. `src/internal/icon-registry.ts`
    starts EMPTY by design, so both the id and the `question-mark-glyph` fallback answer `null` and nothing is
    appended unless a test called `addIcon` first. Register the fallback and every unknown icon renders it,
    exactly as in the app.
  - Three helpers moved out of `src/internal/markdown-parser/markdown-parser.ts` into `src/internal/markdown-parser/link-target.ts` on the way
    (`isInternalLinkTarget`, `normalizeLinkTarget`, `decodeUriSafely`), because `App.fixFileLinks` and
    `ImageValue.renderTo` became their second and third callers; `src/internal/resource-path.ts` holds the
    image-extension list and the desktop `file:///` rewrite for the same reason.

- **`RegExpValue` KEEPS its pattern, and prints it** (2026-09-18, `lK` in Obsidian 1.14.2's `app.js`).
  Obsidian's constructor is `n.icon = "lucide-regex", n.regexp = t` and its `toString()` is
  `this.regexp.toString()`. The mock used to hand the `RegExp` to `constructor3__` and drop it, answering
  `''` — and said so in its class doc, so the omission read as intended rather than as the gap it was.
  `regexp` is declared by `obsidian-typings` as `@unofficial`, which makes it a real Obsidian member: per L4
  it takes its own name with no `__` suffix, and it left
  `scripts/obsidian-typings-unimplemented.json` in the same edit.
  - **The empty string was read further than the class.** `ListValue.unique` buckets by string form, so every
    regular expression in a list shared the `''` bucket — with any `StringValue('')` beside them — and
    `ListValue.join` / `toString` wrote nothing where a pattern belonged. Each pattern now keys its own
    bucket and prints as `/abc/gi`, flags included.
  - **Comparison is untouched, deliberately.** Obsidian gives `RegExpValue` no `equals` or `looseEquals`, so
    the base's `false` stands and two values wrapping one pattern stay unequal. Storing the pattern is not a
    reason to add an override Obsidian does not have.

- **`ListValue` does its own aggregating, quirks included** (2026-09-17, `iK` in Obsidian 1.14.2's `app.js`).
  `compare`, `slice`, `reverse`, `flatten`, `sort`, `unique`, `getNumbers`, `getDates`, `earliest`, `latest`,
  `sum`, `mean`, `median`, `min`, `max` and `stddev` are all Obsidian's own, and four of their habits surprise:
  - **`getNumbers` and `getDates` read the RAW elements**, never through `get`, so nothing is converted or
    cached by asking. Only a raw number or a `NumberValue` counts as a number — a numeric string does not —
    and only a raw string, a `StringValue` (parsed with `DateValue.parseFromString`) or a `DateValue` counts as
    a date.
  - **`mean` divides by the whole list's length**, not by the count of numbers, so `[1, 2, 3, 'x']` averages
    `1.5`. **`stddev` is the POPULATION deviation.**
  - **`unique` buckets by string form in a plain object** and reads the buckets back in key order, so elements
    whose string form is an integer come first, in numeric order: `['b', 2, 'a', 1]` uniques to `1, 2, b, a`.
    It answers CONVERTED elements, where `slice` / `reverse` / `flatten` / `sort` move the elements as they are.
  - **`sort` compares two numbers numerically and anything else through Obsidian's collator** (no locale,
    base sensitivity, numeric), so case and accents do not separate two elements and `item 9` sorts before
    `item 10`.
  - **`equals` and `looseEquals` are element-wise**, built on `compare`, so `['1, 2']` does not equal
    `[1, 2]`, and `looseEquals` unwraps a ONE-element list against a non-list value: `[1]` loosely equals
    `1`, `[1, 2]` equals nothing but a list. It is also the only override whose two DIRECTIONS disagree,
    which is what the static's `b.looseEquals(a)` second try exists for.

- **A tag list is a `ListValue` SUBCLASS, and that is what makes `contains` answer for a parent tag**
  (2026-09-17, `rK` / `oK` / `aK` in Obsidian 1.14.2's `app.js`). `FileValue.getTags` and a frontmatter
  `tags` property both answer `src/internal/bases-values/tags-list-value.ts`'s `TagsListValue`, not a plain list: it
  carries the `lucide-tags` icon where a list carries `lucide-list`, it wraps its elements EAGERLY where the
  base list converts one only when something reads it, and its `includes` tests each element with
  `TagValue.tagMatches` instead of `Value.looseEquals`. So a note tagged `#parent/child` satisfies
  `tags.contains("#parent")`. The declared return type stays `ListValue`, which is what `obsidian.d.ts` says
  and all `obsidian-typings` says too — neither declares the subclass, which is why it lives in
  `src/internal/` (L1).
  - **`tagMatches` runs on `#`-prefixed, lower-cased forms of BOTH sides**, so `#Parent` matches `parent`,
    and the character after the shorter tag must be the `/` that opens a nesting level — `#parenthesis`
    does not match `#parent`. The direction matters: the RECEIVER is the nested tag and the argument the
    parent. A plain `StringValue` is read as a tag too; anything else never matches.
  - **A frontmatter `tags: [null]` THROWS a `TypeError`, in Obsidian and here.** The tags branch filters
    `null` out before asking whether every element is a string, then hands the ORIGINAL array to the list,
    whose tag constructor dereferences each element. Reading that one property fails; the rest of the
    frontmatter is unaffected.
