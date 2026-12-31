/**
 * @file
 *
 * Vitest setup entry point: installs Obsidian's global helpers and the mocked `app`, and redirects imports of
 * `obsidian` to this package's mocks. Vite resolves an import before any setup file can mock it, so the config also needs
 * `resolve.alias` to point the types-only `obsidian` package at `obsidian-test-mocks/obsidian`.
 */

import { vi } from 'vitest';

import { setup } from './setup.ts';

setup();

// eslint-disable-next-line no-restricted-syntax -- Dynamic import required by vi.mock factory to resolve the module on demand.
vi.mock('obsidian', async () => await import('../obsidian/index.ts'));
