---
title: Test Runner Setup
description: Wire the mocks into Vitest, Jest, or any other test framework that can alias a module.
sidebar:
    order: 2
---

Three things have to be in place before a test can run plugin code:

1. The test environment has a DOM, which `jsdom` provides.
2. `import ... from 'obsidian'` resolves to the mocks. The `obsidian` package has types but no code, so this takes an alias in the runner's config: a setup file runs too late to change how an import resolves.
3. The prototype extensions and globals Obsidian installs are applied, which the setup entry point does.

## Vitest

Install `jsdom`:

```bash
npm install --save-dev jsdom
```

Then set the environment, the alias and the setup file:

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      obsidian: 'obsidian-test-mocks/obsidian'
    }
  },
  test: {
    environment: 'jsdom',
    server: {
      deps: {
        inline: ['@obsidian-typings', '@mnaoumov/obsidian-lib']
      }
    },
    setupFiles: ['obsidian-test-mocks/vitest-setup']
  }
});
```

> [!NOTE]
> The `server.deps.inline` setting tells Vitest to bundle `@obsidian-typings` and `@mnaoumov/obsidian-lib`
> into the test transform pipeline instead of treating them as external Node.js imports. Without this,
> Vitest may fail to resolve these transitive dependencies at runtime. Add any other packages that cause
> `Cannot find module` errors during test setup to this list.

> [!NOTE]
> Without the alias, Vite stops before any test runs, with `Failed to resolve entry for package "obsidian"` or `Failed to resolve import "obsidian"`.

## Jest

Install the `jsdom` environment:

```bash
npm install --save-dev jest-environment-jsdom
```

Then set the environment, the alias and the setup file:

```javascript
module.exports = {
  moduleNameMapper: {
    '^obsidian$': 'obsidian-test-mocks/obsidian'
  },
  setupFiles: ['obsidian-test-mocks/jest-setup'],
  testEnvironment: 'jsdom'
};
```

> [!NOTE]
> Jest 29 also needs `testEnvironmentOptions: { customExportConditions: ['node', 'node-addons'] }`. Without it, its `jsdom` environment loads the browser build of the `yaml` dependency, which is an ES module, and stops with `Cannot use import statement outside a module`.

## Other frameworks

With a different framework, run the tests in a DOM environment and do the other two steps yourself, using the generic `setup` entry point:

1. **Prototype/global patching** — call `setup()` / `teardown()` in your lifecycle hooks:

   ```typescript
   import {
     setup,
     teardown
   } from 'obsidian-test-mocks/setup';

   beforeAll(() => setup());
   afterAll(() => teardown());
   ```

2. **Module aliasing** — redirect `import ... from 'obsidian'` to the mocks so that your production code
   under test receives mock implementations. Configure it at the config level, as the examples above do
   with `resolve.alias` and `moduleNameMapper`.

> [!WARNING]
>
> If your test framework does not support module mocking or aliasing, it cannot be used with this library.
>
> Production code under test does `import { ... } from 'obsidian'`, and without module aliasing those
> imports will not resolve to the mocks.
