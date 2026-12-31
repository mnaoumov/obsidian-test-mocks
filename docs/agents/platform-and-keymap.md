# `Platform` and `Keymap`

- **`Platform` carries twenty-two members beyond the thirteen `obsidian.d.ts` declares** (2026-09-18, read in Obsidian
  1.14.2's `app.js`, the literal and the desktop bootstrap that fills it; read again in 1.16.2 on 2026-12-24). All
  twenty-two are real Obsidian internals `obsidian-typings` declares as `PlatformEx`, so per L4 each takes its real name
  with no `__` suffix.
  - **`hasPhysicalKeyboard` is `true`**, the honest default beside `isDesktopApp: true`: the desktop bootstrap sets
    it, the emulate-mobile path resets it to `false`, and mobile detects it asynchronously — the `false` the app's
    own literal starts from is a pre-bootstrap placeholder no running app is observed in. **Set it to `false` to
    drive the affordances Obsidian gates on a soft keyboard**, of which `Setting.addText`'s `Enter`-blur is the one
    modeled so far; restore it afterwards, as `Keymap`'s suite does for `isMacOS`.
  - **All eight `can*` members are getters**, each re-evaluating Obsidian's own derivation on every read, which is how
    Obsidian writes them too — so flipping a flag in a test moves them, instead of freezing an answer at import time.
    Restore the flag afterwards, as `Keymap`'s suite does for `isMacOS`:

    | member | derivation | flip this to move it |
    | --- | --- | --- |
    | `canPinSidebar` | `isMobile && !isPhone` | `isMobile`, `isPhone` |
    | `canExportPdf` | `isDesktopApp \|\| isMobileApp` | `isDesktopApp`, `isMobileApp` |
    | `canOpenExternalFiles` | `isDesktopApp && isDesktop` | `isDesktopApp`, `isDesktop` |
    | `canPopoutWindow` | `isDesktopApp && isDesktop` | `isDesktopApp`, `isDesktop` |
    | `canDisplayRibbon` | `!isPhone` | `isPhone` |
    | `canSplit` | `!isPhone \|\| isFoldOpen` | `isPhone`, `isFoldOpen` |
    | `canStackTabs` | `!isPhone` | `isPhone` |
    | `canUseSystemTrash` | `!isAndroidApp` | `isAndroidApp` |

    **`supportsIndexedDb` is a getter** for a different reason: it reports whatever `window.indexedDB` the test
    environment actually has. That one IS a departure — Obsidian evaluates it once at startup — taken so that a
    suite which stubs or removes `indexedDB` is believed. **That is the rule for a member whose honest value is a live
    environment fact**; a frozen constant is for one the environment has no answer to (`build`, `manufacturer`,
    `model`) or one where the mock deliberately asserts a platform (`isWin`, `isDesktopApp`).
  - **`version` is a getter returning `apiVersion`**, not a copy of it, so the two cannot drift and there is exactly
    one place to bump.
  - **`build` is `''`, deliberately, and it is the one member that asserts something a running app would not.**
    Obsidian fills it with the INSTALLER version, which moves independently of `version`; the mock has no honest
    answer for that, so it keeps the empty string the app's own literal starts from. Read it expecting `''`.
  - **`deviceName`, `osName` and `osVersion` are the host machine's**, from `node:os`'s `hostname()`, `version()`
    and `release()` — the same three calls, in the same order, the desktop bootstrap makes. `osName` is the
    DESCRIPTIVE version string (`Windows 11 Pro`) and `osVersion` the kernel release (`10.0.26200`), so the pairing
    looks transposed and is not. They are machine-dependent by construction: assert them against `node:os`, never
    against a literal. This is **the only `node:os` import in the published library** and carries a written waiver
    for `import-x/no-nodejs-modules` — that ban exists so `dist` stays runnable anywhere, and a browser-based test
    runner would now need `node:os` shimmed.
  - **`mobileSoftKeyboardVisible` is `false`, `manufacturer` and `model` are `''`** — the values the desktop bundle
    leaves them at, since nothing outside the mobile app ever assigns them.
  - **`hasHaptics`, `isFoldable`, `isFoldOpen` and `isFoldHalfOpen` are `false`** (2026-12-24): only the mobile app's
    haptics plugin sets the first, and only a foldable iPhone the other three. An unfolded one keeps `isPhone` and
    still splits, so set `isPhone` and `isFoldOpen` together to simulate it.
  - **A member `PlatformEx` declares but `app.js` never names is not carried** (2026-12-24). The mock had
    `mobileDeviceHeight` and `mobileKeyboardHeight` on the typings' word alone, over values it derived itself, until
    `obsidian-typings` 6.69.0 dropped both because Obsidian 1.16.2's `app.js` holds neither. L4 asks whether Obsidian
    has the member, so check `app.js` before adding one, and report a declaration with nothing behind it upstream.
  - **`canOpenExternalFiles` arrived last** (2026-10-05). The app's literal carried it all along, but until
    `obsidian-typings` 6.39.0 — the first release whose public chain reaches a 1.14.x build — only the catalyst
    typings declared it, so L1 / L4 kept it off the surface. It took the route `Setting.setIcon` took: declared
    upstream first, implemented here only once a consumer-visible release carried the declaration.
  - **`obsidian-typings-conformance.test.ts` compares the member NAMES with `PlatformEx` in both directions**
    (2026-12-24), so a typings upgrade that adds or drops one goes red. It cannot see a changed VALUE or derivation:
    1.16.x's `canSplit` and `canExportPdf` had both drifted unnoticed, so read the whole `Platform` literal in `app.js`
    when that test fails or a new Obsidian is tracked.

- **`Keymap.isModifier` / `Keymap.isModEvent` read the event.** They were unconditional `false` stubs
  until 2026-07-27, which made every modifier-branching behavior untestable without a spy — and let a
  test that forgot the spy silently exercise only the no-modifier path while looking green. Both now
  mirror the real implementation: `Mod` resolves to `metaKey` when `Platform.isMacOS` (flip that mock
  to exercise macOS) and `ctrlKey` otherwise; `isModEvent` returns `'tab'` for a middle click, `false`
  without `Mod`, `'tab'` for `Mod`, `'split'` for `Mod+Alt`, and `'window'` for `Mod+Alt+Shift`.
