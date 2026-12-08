import {
  describe,
  expect,
  it
} from 'vitest';

import { App } from '../obsidian/App.ts';
import {
  postSetup,
  postTeardown
} from './post-setup.ts';

describe('post-setup', () => {
  describe('postSetup()', () => {
    it('should set globalThis.app to a configured App instance', () => {
      // eslint-disable-next-line typescript-dev-toolkit/no-top-level-global -- `app` is Obsidian's own global, which the setup under test installs.
      delete (globalThis as Record<string, unknown>)['app'];

      postSetup();

      expect((globalThis as Record<string, unknown>)['app']).toBeInstanceOf(App);
    });
  });

  describe('postTeardown()', () => {
    it('should delete globalThis.app', () => {
      // eslint-disable-next-line typescript-dev-toolkit/no-top-level-global -- `app` is Obsidian's own global, which the teardown under test removes.
      (globalThis as Record<string, unknown>)['app'] = App.createConfigured__();

      postTeardown();

      expect((globalThis as Record<string, unknown>)['app']).toBeUndefined();
    });
  });
});
