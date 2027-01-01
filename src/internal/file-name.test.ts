import {
  describe,
  expect,
  it
} from 'vitest';

import { splitFileName } from './file-name.ts';

describe('splitFileName', () => {
  it.each([
    ['note.md', 'note', 'md'],
    ['v1.2.md', 'v1.2', 'md'],
    ['NOTE.MD', 'NOTE', 'md'],
    ['LICENSE', 'LICENSE', ''],
    ['.gitignore', '.gitignore', ''],
    ['trailing.', 'trailing.', ''],
    ['', '', '']
  ])('should split "%s"', (name, basename, extension) => {
    expect(splitFileName(name)).toEqual({ basename, extension });
  });
});
