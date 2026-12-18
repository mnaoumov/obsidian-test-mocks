import {
  describe,
  expect,
  it
} from 'vitest';

import { loadPixi } from './loadPixi.ts';

describe('loadPixi', () => {
  it('should resolve with an object', async () => {
    const result = await loadPixi();
    expect(result).toEqual({});
  });
});
