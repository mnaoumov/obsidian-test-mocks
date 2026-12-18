/**
 * @file
 *
 * Mock of Obsidian's `loadPixi`.
 */

import { noopAsync } from '../../internal/noop.ts';

/**
 * Loads the PixiJS library and resolves to the global `PIXI` object. The mock loads nothing.
 *
 * @returns A promise resolving to an empty object standing in for `PIXI`.
 */
export async function loadPixi(): Promise<unknown> {
  await noopAsync();
  return {};
}
