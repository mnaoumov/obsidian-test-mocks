import type { MetadataCache as MetadataCacheOriginal } from 'obsidian';

import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { TFile } from './TFile.ts';

import {
  noop,
  noopAsync
} from '../internal/noop.ts';
import { ensureNonNullable } from '../internal/type-guards.ts';
import { App } from './App.ts';
import { MetadataCache } from './MetadataCache.ts';

const MICROTASK_FLUSH_COUNT = 5;
const HEADING_COUNT_2 = 2;
const EVENT_ARG_INDEX_CACHE = 2;
const ZERO_POSITION = { end: { col: 0, line: 0, offset: 0 }, start: { col: 0, line: 0, offset: 0 } };

/**
 * Flushes multiple microtask ticks to allow async event handlers to complete.
 * The vault event triggers an async read + parse chain that needs several ticks.
 */
async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < MICROTASK_FLUSH_COUNT; index++) {
    await noopAsync();
  }
}

/**
 * Logs the events that follow a change of the vault, in order, once those of the files created so far have passed.
 *
 * @param app - The app whose metadata cache to listen to.
 * @param log - The list each event is added to.
 */
async function logResolveEvents(app: App, log: unknown[]): Promise<void> {
  await flushMicrotasks();
  app.metadataCache.on('resolve', (file) => {
    log.push(`resolve ${(file as TFile).path}`);
  });
  for (const name of ['resolved', 'finished']) {
    app.metadataCache.on(name, () => {
      log.push(name);
    });
  }
}

describe('MetadataCache', () => {
  describe('auto-parse on vault create', () => {
    it('should populate cache when a markdown file is created', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '# Hello\n\nSome text with #tag1');

      // Wait for the async cache population
      await flushMicrotasks();

      const cache = app.metadataCache.getFileCache(file);
      expect(cache).not.toBeNull();
      expect(cache?.headings).toHaveLength(1);
      expect(cache?.headings?.[0]?.heading).toBe('Hello');
      expect(cache?.tags).toHaveLength(1);
      expect(cache?.tags?.[0]?.tag).toBe('#tag1');
    });

    it('should record a file that is not a note with no metadata', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('data.json', '{"key": "value"}');

      expect(app.metadataCache.getFileCache(file)).toEqual({});
      expect(app.metadataCache.fileCache['data.json']).toEqual({ hash: '', mtime: file.stat.mtime, size: file.stat.size });
      expect(app.metadataCache.resolvedLinks).toEqual({});

      await app.vault.modify(file, '{}');

      expect(app.metadataCache.fileCache['data.json']).toEqual({ hash: '', mtime: file.stat.mtime, size: 2 });
    });

    it('should populate cache when the frontmatter is invalid YAML', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('bad.md', '---\nkey: [unclosed\n---\n# Heading');

      const cache = app.metadataCache.getFileCache(file);
      expect(cache).not.toBeNull();
      expect(cache?.frontmatter).toBeUndefined();
      expect(cache?.frontmatterPosition).toBeUndefined();
      expect(cache?.headings?.[0]?.heading).toBe('Heading');
    });

    it('should populate cache synchronously (no tick needed)', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('sync.md', '# Sync');

      const cache = app.metadataCache.getFileCache(file);
      expect(cache?.headings?.[0]?.heading).toBe('Sync');
    });
  });

  describe('auto-parse on vault modify', () => {
    it('should update cache when a markdown file is modified', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '# Old Title');
      await flushMicrotasks();

      await app.vault.modify(file, '# New Title\n## Subtitle');
      await flushMicrotasks();

      const cache = app.metadataCache.getFileCache(file);
      expect(cache?.headings).toHaveLength(HEADING_COUNT_2);
      expect(cache?.headings?.[0]?.heading).toBe('New Title');
      expect(cache?.headings?.[1]?.heading).toBe('Subtitle');
    });
  });

  describe('changed event', () => {
    it('should fire changed event with file, content, and cache', async () => {
      const app = App.createConfigured__();
      let isEventFired = false;
      let receivedFile: unknown = null;
      let receivedContent: unknown = null;
      let receivedCache: unknown = null;

      app.metadataCache.on('changed', (...$arguments: unknown[]) => {
        isEventFired = true;
        receivedFile = $arguments[0];
        receivedContent = $arguments[1];
        receivedCache = $arguments[EVENT_ARG_INDEX_CACHE];
      });

      const file = await app.vault.create('test.md', '# Test');
      await flushMicrotasks();

      expect(isEventFired).toBe(true);
      expect(receivedFile).toBe(file);
      expect(receivedContent).toBe('# Test');
      expect(receivedCache).toBeDefined();
    });
  });

  describe('setCache__', () => {
    it('should allow manual cache override', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '# Auto');

      const manualCache = {
        headings: [{ heading: 'Manual', level: 1, position: ZERO_POSITION }]
      };
      app.metadataCache.setCache__(file.path, manualCache);

      const cache = app.metadataCache.getCache(file.path);
      expect(cache?.headings?.[0]?.heading).toBe('Manual');
    });

    it('should fire changed with the file, its content, and the cache', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '# Auto');

      let receivedFile: unknown = null;
      let receivedContent: unknown = null;
      let receivedCache: unknown = null;
      app.metadataCache.on('changed', (...$arguments: unknown[]) => {
        receivedFile = $arguments[0];
        receivedContent = $arguments[1];
        receivedCache = $arguments[EVENT_ARG_INDEX_CACHE];
      });

      const manualCache = { headings: [{ heading: 'Manual', level: 1, position: ZERO_POSITION }] };
      app.metadataCache.setCache__(file.path, manualCache);

      expect(receivedFile).toBe(file);
      expect(receivedContent).toBe('# Auto');
      expect(receivedCache).toBe(manualCache);
    });

    it('should refresh the link graph from the overridden cache', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('target.md', '# Target');
      const source = app.vault.createSync__('source.md', 'No links here');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({});

      app.metadataCache.setCache__(source.path, {
        links: [
          { link: 'target', original: '[[target]]', position: ZERO_POSITION },
          { link: 'missing', original: '[[missing]]', position: ZERO_POSITION }
        ]
      });

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'target.md': 1 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ missing: 1 });
    });

    it('should refresh the content-hash lookup so getCacheSafe sees the override', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '# Auto');

      const manualCache = { headings: [{ heading: 'Manual', level: 1, position: ZERO_POSITION }] };
      app.metadataCache.setCache__(file.path, manualCache);

      const hash = app.metadataCache.fileCache[file.path]?.hash ?? '';
      expect(app.metadataCache.metadataCache[hash]).toBe(manualCache);
    });

    it('should trigger the events that follow an index', async () => {
      const app = App.createConfigured__({ files: { 'note.md': '' } });
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      app.metadataCache.setCache__('note.md', {});
      expect(log).toEqual([]);
      await flushMicrotasks();
      expect(log).toEqual(['resolve note.md', 'resolved', 'finished']);
    });

    it('should throw when no file exists at the path', () => {
      const app = App.createConfigured__();

      expect(() => {
        app.metadataCache.setCache__('nonexistent.md', {});
      }).toThrow(new TypeError('setCache__ requires a file in the vault at "nonexistent.md"'));
    });
  });

  describe('frontmatter parsing', () => {
    it('should parse frontmatter on file creation', async () => {
      const app = App.createConfigured__();
      const content = '---\ntitle: My Note\ntags: [a, b]\n---\n\nBody';
      const file = await app.vault.create('note.md', content);
      await flushMicrotasks();

      const cache = app.metadataCache.getFileCache(file);
      expect(cache?.frontmatter?.['title']).toBe('My Note');
      expect(cache?.frontmatter?.['tags']).toEqual(['a', 'b']);
      expect(cache?.frontmatterPosition).toBeDefined();
    });
  });

  describe('links and embeds', () => {
    it('should parse wikilinks and embeds', async () => {
      const app = App.createConfigured__();
      const content = 'See [[Page]] and ![[image.png]]';
      const file = await app.vault.create('note.md', content);
      await flushMicrotasks();

      const cache = app.metadataCache.getFileCache(file);
      expect(cache?.links).toHaveLength(1);
      expect(cache?.links?.[0]?.link).toBe('Page');
      expect(cache?.embeds).toHaveLength(1);
      expect(cache?.embeds?.[0]?.link).toBe('image.png');
    });
  });

  describe('fileToLinktext', () => {
    it('should omit the md extension by default', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '');
      await flushMicrotasks();
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('note');
    });

    it('should keep the md extension when omitMdExtension is false', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '');
      await flushMicrotasks();
      expect(app.metadataCache.fileToLinktext(file, '', false)).toBe('note.md');
    });

    it('should fall back to the full path when the name is not unique', () => {
      const app = App.createConfigured__({ files: { 'a/note.md': '', 'b/note.md': '' } });
      const file = ensureNonNullable(app.vault.getFileByPath('a/note.md'));
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('a/note');
      expect(app.metadataCache.fileToLinktext(file, '', false)).toBe('a/note.md');
    });

    it('should match names case-insensitively when checking uniqueness', () => {
      const app = App.createConfigured__({ files: { 'a/Note.md': '', 'b/note.md': '' } });
      const file = ensureNonNullable(app.vault.getFileByPath('a/Note.md'));
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('a/Note');
    });

    it('should use the name of a root-level file even when the name is not unique', () => {
      const app = App.createConfigured__({ files: { 'folder/note.md': '', 'note.md': '' } });
      const rootFile = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const nestedFile = ensureNonNullable(app.vault.getFileByPath('folder/note.md'));
      expect(app.metadataCache.fileToLinktext(rootFile, '')).toBe('note');
      expect(app.metadataCache.fileToLinktext(nestedFile, '')).toBe('folder/note');
    });

    it('should use the full path of a non-markdown file whose name is not unique', () => {
      const app = App.createConfigured__({ files: { 'a/data.json': '{}', 'b/data.json': '{}' } });
      const file = ensureNonNullable(app.vault.getFileByPath('a/data.json'));
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('a/data.json');
    });

    it('should resolve a dotted markdown basename through its md name', () => {
      const app = App.createConfigured__({ files: { 'folder/v1.2.md': '' } });
      const file = ensureNonNullable(app.vault.getFileByPath('folder/v1.2.md'));
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('v1.2');
    });

    it('should use the full path when the name holds a subpath marker', () => {
      const app = App.createConfigured__({ files: { 'folder/a#b.md': '' } });
      const file = ensureNonNullable(app.vault.getFileByPath('folder/a#b.md'));
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('folder/a#b');
    });

    it('should return the full path when newLinkFormat is absolute', () => {
      const app = App.createConfigured__({ files: { 'folder/note.md': '' } });
      app.vault.setConfig('newLinkFormat', 'absolute');
      const file = ensureNonNullable(app.vault.getFileByPath('folder/note.md'));
      expect(app.metadataCache.fileToLinktext(file, 'other.md')).toBe('folder/note');
    });

    it('should return a path relative to the source note when newLinkFormat is relative', () => {
      const app = App.createConfigured__({ files: { 'a/b/note.md': '', 'a/c/source.md': '', 'root.md': '' } });
      app.vault.setConfig('newLinkFormat', 'relative');
      const note = ensureNonNullable(app.vault.getFileByPath('a/b/note.md'));
      const root = ensureNonNullable(app.vault.getFileByPath('root.md'));
      expect(app.metadataCache.fileToLinktext(note, 'a/c/source.md')).toBe('../b/note');
      expect(app.metadataCache.fileToLinktext(note, 'a/b/source.md')).toBe('note');
      expect(app.metadataCache.fileToLinktext(root, 'a/c/source.md')).toBe('../../root');
      expect(app.metadataCache.fileToLinktext(note, 'source.md')).toBe('a/b/note');
    });

    it('should return basename when omitMdExtension is true for md files', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '');
      await flushMicrotasks();
      expect(app.metadataCache.fileToLinktext(file, '', true)).toBe('note');
    });

    it('should return file name when omitMdExtension is true for non-md files', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('data.json', '{}');
      await flushMicrotasks();
      expect(app.metadataCache.fileToLinktext(file, '', true)).toBe('data.json');
    });
  });

  describe('getFirstLinkpathDest', () => {
    it('should find file by exact path', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '');
      await flushMicrotasks();
      const found = app.metadataCache.getFirstLinkpathDest('note.md', '');
      expect(found).toBe(file);
    });

    it('should find file by path with .md appended', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('note.md', '');
      await flushMicrotasks();
      const found = app.metadataCache.getFirstLinkpathDest('note', '');
      expect(found).toBe(file);
    });

    it('should find file by basename', async () => {
      const app = App.createConfigured__();
      await app.vault.createFolder('folder');
      const file = await app.vault.create('folder/note.md', '');
      await flushMicrotasks();
      const found = app.metadataCache.getFirstLinkpathDest('note', '');
      expect(found).toBe(file);
    });

    it('should return null when file is not found', () => {
      const app = App.createConfigured__();
      const found = app.metadataCache.getFirstLinkpathDest('nonexistent', '');
      expect(found).toBeNull();
    });

    it('should find file by basename regardless of case', async () => {
      const app = App.createConfigured__();
      await app.vault.createFolder('folder');
      const file = await app.vault.create('folder/HomePage.md', '');
      await flushMicrotasks();
      expect(app.metadataCache.getFirstLinkpathDest('homepage', '')).toBe(file);
      expect(app.metadataCache.getFirstLinkpathDest('HOMEPAGE.MD', '')).toBe(file);
    });

    it('should find file by path regardless of case', async () => {
      const app = App.createConfigured__();
      await app.vault.createFolder('Folder');
      const file = await app.vault.create('Folder/Note.md', '');
      await flushMicrotasks();
      expect(app.metadataCache.getFirstLinkpathDest('folder/note', '')).toBe(file);
      expect(app.metadataCache.getFirstLinkpathDest('folder/note.md', '')).toBe(file);
    });

    it('should not match the basename of a file that is not a note', async () => {
      const app = App.createConfigured__({ files: { 'LICENSE': '', 'note.png': '' } });
      app.vault.createSync__('source.md', '[[note]]');
      expect(app.metadataCache.getFirstLinkpathDest('note', '')).toBeNull();
      expect(app.metadataCache.getFirstLinkpathDest('LICENSE', '')).toBeNull();
      expect(app.metadataCache.getFirstLinkpathDest('note.png', '')?.path).toBe('note.png');

      await app.vault.create('note.md', '');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'note.md': 1 });
    });

    it('should try a name with a dot as it is, then with .md', () => {
      const app = App.createConfigured__({ files: { 'a/v1.2': '', 'b/dot.1.md': '', 'v1.2.md': '' } });
      expect(app.metadataCache.getFirstLinkpathDest('v1.2', '')?.path).toBe('a/v1.2');
      expect(app.metadataCache.getFirstLinkpathDest('dot.1', '')?.path).toBe('b/dot.1.md');
    });

    it('should resolve a case-folded link in the link graph', async () => {
      const app = App.createConfigured__();
      await app.vault.create('Target.md', '');
      await app.vault.create('source.md', '[[target]]');
      await flushMicrotasks();
      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'Target.md': 1 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({});
    });
  });

  // The expected answers were measured on Obsidian 1.16.3 with the same files, created in the same order.
  describe('getLinkpathDest', () => {
    const PATHS = [
      'a/sub/note.md',
      'b/sub/note.md',
      'b/Same.md',
      'a/v1.2',
      'x/v1.2.md',
      'bb/p.md',
      'a/p.md',
      'c/Pair.md',
      'dd/pair.md',
      't2/tie.md',
      't1/tie.md',
      'root.md',
      'a/root.md',
      'up/NOTE.MD',
      'up/Pic.PNG',
      'up/low.md',
      'source.md'
    ];

    function createApp(): App {
      return App.createConfigured__({ files: Object.fromEntries(PATHS.map((path) => [path, ''])) });
    }

    function getPaths(app: App, linkpath: string, sourcePath: string): string[] {
      return app.metadataCache.getLinkpathDest(linkpath, sourcePath).map((file) => file.path);
    }

    it.each([
      // The end of a path, the files near the source first, then the shorter paths.
      ['sub/note', '', ['a/sub/note.md', 'b/sub/note.md']],
      ['sub/note', 'b/x.md', ['b/sub/note.md', 'a/sub/note.md']],
      ['note', 'b/x.md', ['b/sub/note.md', 'up/NOTE.MD', 'a/sub/note.md']],
      ['note', 'a/x.md', ['a/sub/note.md', 'up/NOTE.MD', 'b/sub/note.md']],
      ['note', 'up/x.md', ['up/NOTE.MD', 'a/sub/note.md', 'b/sub/note.md']],
      ['wrong/same', '', []],
      ['same', '', ['b/Same.md']],
      ['sub/', '', []],
      // Plain string tests: a part of a folder name matches too.
      ['ub/note', '', ['a/sub/note.md', 'b/sub/note.md']],
      ['p', 'b/x.md', ['bb/p.md', 'a/p.md']],
      // Case gives no preference.
      ['pair', '', ['c/Pair.md', 'dd/pair.md']],
      ['Pair', 'dd/x.md', ['dd/pair.md', 'c/Pair.md']],
      // Paths of one length keep the order of creation.
      ['tie', '', ['t2/tie.md', 't1/tie.md']],
      // Relative links.
      ['./sub/note', 'b/x.md', ['b/sub/note.md']],
      ['../a/sub/note', 'b/x.md', ['a/sub/note.md']],
      ['./../a/sub/note', 'b/x.md', ['a/sub/note.md']],
      ['../../../a/sub/note', 'b/x.md', ['a/sub/note.md']],
      ['../sub/note', 'b/x.md', ['a/sub/note.md', 'b/sub/note.md']],
      ['./nope/note', 'b/x.md', []],
      ['./Same', 'a/x.md', []],
      ['./root', '', ['root.md']],
      ['./root', 'a/x.md', ['a/root.md']],
      // Full paths.
      ['root', 'a/x.md', ['root.md']],
      ['a/root', '', ['a/root.md']],
      ['up/note', '', ['up/NOTE.MD']],
      ['/b/same', '', ['b/Same.md']],
      ['/sub/note', '', []],
      ['/note', '', []],
      // A name with a dot is tried with `.md` only when no file has it.
      ['x/v1.2', '', []],
      ['x/v1.2.md', '', ['x/v1.2.md']],
      ['v1.2', 'x/y.md', ['a/v1.2']],
      ['pic.png', '', ['up/Pic.PNG']],
      // The link of a heading.
      ['', 'source.md', ['source.md']],
      ['', '', []],
      ['', 'missing.md', []]
    ])('should answer "%s" from "%s" with %j', (linkpath, sourcePath, expected) => {
      const app = createApp();
      expect(getPaths(app, linkpath, sourcePath)).toEqual(expected);
      expect(app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath)?.path ?? null).toBe(expected[0] ?? null);
    });

    it('should put a renamed file after the others of the same path length', async () => {
      const app = createApp();
      const file = ensureNonNullable(app.vault.getFileByPath('t2/tie.md'));
      await app.vault.rename(file, 't2/other.md');
      await app.vault.rename(file, 't2/tie.md');
      expect(getPaths(app, 'tie', '')).toEqual(['t1/tie.md', 't2/tie.md']);
    });

    it('should answer nothing from a file outside the vault', () => {
      expect(getPaths(createApp(), 'root', 'file:C:/folder/external.md')).toEqual([]);
    });
  });

  describe('a note whose extension is not in lower case', () => {
    it('should be indexed like any other note', async () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('NOTE.MD', '# Upper');
      expect(app.metadataCache.getFileCache(file)?.headings?.[0]?.heading).toBe('Upper');
      expect(app.metadataCache.fileToLinktext(file, '')).toBe('NOTE');
      expect(app.vault.getMarkdownFiles()).toEqual([file]);

      await app.vault.rename(file, 'note.txt');
      expect(app.metadataCache.getFileCache(file)).toEqual({});
    });

    it('should answer null while it is not indexed', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('NOTE.MD', '');
      app.metadataCache.cache__.delete(file.path);
      expect(app.metadataCache.getFileCache(file)).toBeNull();
    });
  });

  describe('getCache', () => {
    it('should keep the metadata written for a file that is not a note before it was created', () => {
      const app = App.createConfigured__();
      const cache = { links: [] };
      app.metadataCache.cache__.set('data.txt', cache);
      app.vault.createSync__('data.txt', '');
      expect(app.metadataCache.getCache('data.txt')).toBe(cache);
      expect(app.metadataCache.fileCache['data.txt']?.hash).toBe('');
    });

    it('should return null for unknown path', () => {
      const app = App.createConfigured__();
      expect(app.metadataCache.getCache('unknown.md')).toBeNull();
      expect(app.metadataCache.getCache('unknown.txt')).toBeNull();
    });
  });

  describe('getFileCache', () => {
    it('should return null for a note that was not indexed', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '');
      app.metadataCache.cache__.delete('note.md');
      expect(app.metadataCache.getFileCache(file)).toBeNull();
    });
  });

  describe('isSupportedFile', () => {
    it('should support a file whose extension opens in a registered view', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '');
      expect(app.metadataCache.isSupportedFile(file)).toBe(true);
    });

    it('should not support a file whose extension no view is registered for', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('board.canvas', '{}');
      expect(app.metadataCache.isSupportedFile(file)).toBe(false);
    });

    it('should support a file once a view is registered for its extension', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('board.canvas', '{}');
      app.viewRegistry.registerExtensions(['canvas'], 'markdown');
      expect(app.metadataCache.isSupportedFile(file)).toBe(true);
    });

    it('should support every file when showUnsupportedFiles is on', () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('data.xyz', '');
      app.vault.setConfig('showUnsupportedFiles', true);
      expect(app.metadataCache.isSupportedFile(file)).toBe(true);
    });
  });

  describe('iterateRefsForFile', () => {
    const NOTE_WITH_EVERY_REFERENCE_KIND = `---
homepage: "[[Fm]]"
---

[[Body]]

![[Embed]]
`;

    function createIndexedApp(): App {
      const app = App.createConfigured__();
      app.vault.createSync__('note.md', NOTE_WITH_EVERY_REFERENCE_KIND);
      return app;
    }

    function collectLinks(app: App, stopAt?: string): string[] {
      const links: string[] = [];
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      app.metadataCache.iterateRefsForFile(file, (reference) => {
        links.push(reference.link);
        return reference.link === stopAt;
      });
      return links;
    }

    it('should walk the frontmatter links, then the body links, then the embeds', () => {
      expect(collectLinks(createIndexedApp())).toEqual(['Fm', 'Body', 'Embed']);
    });

    it('should stop inside the frontmatter links when the callback answers true', () => {
      expect(collectLinks(createIndexedApp(), 'Fm')).toEqual(['Fm']);
    });

    it('should stop inside the body links when the callback answers true', () => {
      expect(collectLinks(createIndexedApp(), 'Body')).toEqual(['Fm', 'Body']);
    });

    it('should keep walking when the callback answers nothing', () => {
      const app = createIndexedApp();
      const links: string[] = [];
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      app.metadataCache.iterateRefsForFile(file, (reference) => {
        links.push(reference.link);
      });
      expect(links).toEqual(['Fm', 'Body', 'Embed']);
    });

    it('should walk a cache carrying only one of the three groups', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('note.md', '');
      app.metadataCache.setCache__('note.md', {
        links: [{ displayText: 'Only', link: 'Only', original: '[[Only]]', position: ZERO_POSITION }]
      });
      expect(collectLinks(app)).toEqual(['Only']);
    });

    it.each(['data.txt', 'note.md'])('should yield nothing for the unindexed file "%s"', (path) => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__(path, '[[target]]');
      app.metadataCache.cache__.delete(path);
      const links: string[] = [];
      app.metadataCache.iterateRefsForFile(file, (reference) => {
        links.push(reference.link);
      });
      expect(links).toEqual([]);
    });
  });

  describe('asOriginalType2__', () => {
    it('should return the same instance typed as the original', () => {
      const app = App.createConfigured__();
      const original: MetadataCacheOriginal = app.metadataCache.asOriginalType2__();
      expect(original).toBe(app.metadataCache);
    });
  });

  describe('fromOriginalType2__', () => {
    it('should return the same instance typed as the mock type', () => {
      const app = App.createConfigured__();
      const mock = MetadataCache.fromOriginalType2__(app.metadataCache.asOriginalType2__());
      expect(mock).toBe(app.metadataCache);
    });
  });

  describe('indexing', () => {
    it('should not parse non-TFile objects', async () => {
      const app = App.createConfigured__();
      // Trigger the vault create event with a non-TFile object
      app.vault.trigger('create', { path: 'fake.md' });
      await flushMicrotasks();
      expect(app.metadataCache.getCache('fake.md')).toBeNull();
    });

    it('should skip indexing when the file was removed before parsing', async () => {
      const app = App.createConfigured__();
      const file = await app.vault.create('will-remove.md', '# Title');

      // Remove the file from the adapter so a synchronous read fails.
      await app.vault.adapter.remove(file.path);

      // Re-triggering modify must not throw; indexing is skipped gracefully.
      expect(() => {
        app.vault.trigger('modify', file);
      }).not.toThrow();
    });
  });

  describe('resolvedLinks / unresolvedLinks', () => {
    it('should populate resolvedLinks for a resolvable wikilink', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('target.md', '# Target');
      app.vault.createSync__('source.md', 'See [[target]]');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'target.md': 1 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({});
    });

    it('should populate unresolvedLinks for a missing target', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('source.md', 'See [[missing]]');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({});
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ missing: 1 });
    });

    it('should record an unresolved link without its .md', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('source.md', '[[missing.md]] [[missing]] [[x/Gone.MD#h]] [[data.txt]] [[x/.md]]');

      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ 'data.txt': 1, 'missing': 2, 'x/.md': 1, 'x/Gone': 1 });
    });

    it('should count duplicate links', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('target.md', '# Target');
      app.vault.createSync__('source.md', '[[target]] and [[target]] again');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'target.md': 2 });
    });

    it('should count a pure heading link as a link of the note to itself', async () => {
      const app = App.createConfigured__();
      app.vault.createSync__('source.md', 'Jump to [[#Section]] and ![[#Section]]');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'source.md': 2 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({});

      await app.vault.rename(ensureNonNullable(app.vault.getFileByPath('source.md')), 'moved.md');

      expect(app.metadataCache.resolvedLinks).toEqual({ 'moved.md': { 'moved.md': 2 } });
    });

    it('should resolve a link to the file nearest to its source', async () => {
      const app = App.createConfigured__({ files: { 'a/note.md': '', 'b/source.md': '[[note]] [[../a/note]]' } });
      expect(app.metadataCache.resolvedLinks['b/source.md']).toEqual({ 'a/note.md': 2 });

      await app.vault.create('b/note.md', '');

      expect(app.metadataCache.resolvedLinks['b/source.md']).toEqual({ 'a/note.md': 1, 'b/note.md': 1 });
    });

    it('should resolve embeds', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('img.md', '# Img');
      app.vault.createSync__('source.md', '![[img]]');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'img.md': 1 });
    });

    it('should resolve frontmatter links', () => {
      const app = App.createConfigured__();
      app.vault.createSync__('target.md', '# Target');
      app.vault.createSync__('source.md', '---\nrel: "[[target]]"\n---\nBody');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'target.md': 1 });
    });
  });

  // The graphs, the caches of notes and the event orders below follow a run of the same steps on a real Obsidian 1.16.3.
  describe('vault create', () => {
    it('should resolve the links of other files that name the created file', async () => {
      const app = App.createConfigured__();
      app.vault.createSync__('source.md', '[[Target]] [[data.txt]] [[other]]');
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ 'data.txt': 1, 'other': 1, 'Target': 1 });

      await app.vault.createFolder('F');
      app.vault.createSync__('F/target.md', '');
      app.vault.createSync__('data.txt', '');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'data.txt': 1, 'F/target.md': 1 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ other: 1 });
    });

    it('should trigger resolve for the files that link to the created note and for the note itself', async () => {
      const app = App.createConfigured__({ files: { 'source.md': '[[target]]', 'unrelated.md': '' } });
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      app.metadataCache.on('changed', (file) => {
        log.push(`changed ${(file as TFile).path}`);
      });

      await app.vault.create('target.md', '');

      expect(log).toEqual(['changed target.md', 'resolve source.md', 'resolve target.md', 'resolved', 'finished']);
    });

    it('should trigger resolve only for the files that link to a created file that is not a note', async () => {
      const app = App.createConfigured__({ files: { 'source.md': '[[data.txt]]' } });
      const log: unknown[] = [];
      await logResolveEvents(app, log);

      await app.vault.create('other.txt', '');
      expect(log).toEqual([]);

      await app.vault.create('data.txt', '');
      expect(log).toEqual(['resolve source.md', 'resolved']);
    });

    it('should stay clean while the events are still to come', async () => {
      const app = App.createConfigured__();
      const log: unknown[] = [];
      await logResolveEvents(app, log);

      app.vault.createSync__('note.md', '');
      app.metadataCache.onCleanCache(() => {
        log.push('clean');
      });
      await flushMicrotasks();

      expect(log).toEqual(['clean', 'resolve note.md', 'resolved', 'finished']);
    });

    it('should keep a graph entry that a test edited before the events', async () => {
      const app = App.createConfigured__();
      app.vault.createSync__('note.md', '');
      app.metadataCache.resolvedLinks['note.md'] = { 'edited.md': 1 };

      await flushMicrotasks();

      expect(app.metadataCache.resolvedLinks['note.md']).toEqual({ 'edited.md': 1 });
    });

    it('should trigger no events for the files an app starts with', async () => {
      const app = App.createConfigured__({ files: { 'data.txt': '', 'note.md': '[[data.txt]]' } });
      const handler = vi.fn();
      for (const name of ['resolve', 'resolved', 'finished']) {
        app.metadataCache.on(name, handler);
      }

      await flushMicrotasks();

      expect(handler).not.toHaveBeenCalled();
      expect(app.metadataCache.initialized).toBe(true);
      expect(app.metadataCache.resolvedLinks).toEqual({ 'note.md': { 'data.txt': 1 } });
    });

    it('should trigger only changed while the initial load is simulated', async () => {
      const app = App.createConfigured__();
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      const changed = vi.fn();
      app.metadataCache.on('changed', changed);
      app.metadataCache.initialized = false;

      await app.vault.create('note.md', '');

      expect(changed).toHaveBeenCalledOnce();
      expect(log).toEqual([]);
    });

    it('should not trigger finished when a test starts to simulate a load before the events', async () => {
      const app = App.createConfigured__();
      const log: unknown[] = [];
      await logResolveEvents(app, log);

      app.vault.createSync__('note.md', '');
      app.metadataCache.initialized = false;
      await flushMicrotasks();

      expect(log).toEqual(['resolve note.md', 'resolved']);
    });
  });

  describe('vault modify', () => {
    it('should trigger resolve, resolved and finished after a note is modified', async () => {
      const app = App.createConfigured__({ files: { 'data.txt': '', 'note.md': '', 'source.md': '[[note]]' } });
      const log: unknown[] = [];
      await logResolveEvents(app, log);

      await app.vault.modify(ensureNonNullable(app.vault.getFileByPath('data.txt')), 'text');
      expect(log).toEqual([]);

      await app.vault.modify(ensureNonNullable(app.vault.getFileByPath('note.md')), '# Note');
      expect(log).toEqual(['resolve note.md', 'resolved', 'finished']);
    });
  });

  describe('vault rename', () => {
    it('should move the cache and the outgoing links before the handlers run', async () => {
      const app = App.createConfigured__();
      app.vault.createSync__('target.md', '# Target');
      const source = app.vault.createSync__('source.md', '# Source\n[[target]] [[missing]]');
      const cache = app.metadataCache.getFileCache(source);
      const fileCacheEntry = app.metadataCache.fileCache['source.md'];
      const changed = vi.fn();
      app.metadataCache.on('changed', changed);
      const seen: unknown[] = [];
      app.vault.on('rename', () => {
        seen.push(
          app.metadataCache.getFileCache(source),
          app.metadataCache.getCache('source.md'),
          Object.keys(app.metadataCache.fileCache),
          app.metadataCache.fileCache['source2.md'],
          { ...app.metadataCache.resolvedLinks },
          { ...app.metadataCache.unresolvedLinks }
        );
      });

      await app.vault.rename(source, 'source2.md');

      expect(seen).toEqual([
        cache,
        null,
        ['target.md', 'source2.md'],
        fileCacheEntry,
        { 'source2.md': { 'target.md': 1 }, 'target.md': {} },
        { 'source2.md': { missing: 1 }, 'target.md': {} }
      ]);
      expect(changed).not.toHaveBeenCalled();
    });

    it('should resolve links to the renamed file again only after the handlers ran', async () => {
      const app = App.createConfigured__();
      const target = app.vault.createSync__('target.md', '');
      app.vault.createSync__('source.md', '[[target]] [[target]] [[new]]');
      app.vault.createSync__('unrelated.md', '[[nowhere]]');
      const log: unknown[] = [];
      app.vault.on('rename', () => {
        log.push('rename', app.metadataCache.resolvedLinks['source.md'], app.metadataCache.isCacheClean());
      });
      await logResolveEvents(app, log);

      await app.vault.rename(target, 'new.md');

      expect(log).toEqual(['rename', { 'target.md': 2 }, false, 'resolve source.md', 'resolved']);
      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'new.md': 1 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ target: 2 });
      expect(app.metadataCache.isCacheClean()).toBe(true);
    });

    it('should follow a file moved under the same name', async () => {
      const app = App.createConfigured__();
      await app.vault.createFolder('F');
      const target = app.vault.createSync__('target.md', '');
      app.vault.createSync__('source.md', '[[target]]');

      await app.vault.rename(target, 'F/target.md');

      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'F/target.md': 1 });
    });

    it('should move every file of a renamed folder and resolve in one pass', async () => {
      const app = App.createConfigured__();
      const folder = await app.vault.createFolder('F');
      const a = app.vault.createSync__('F/a.md', '# A\n[[b]]');
      app.vault.createSync__('F/b.md', '');
      app.vault.createSync__('source.md', '[[a]] [[F/a]] [[F/b]]');
      const log: unknown[] = [];
      await logResolveEvents(app, log);

      await app.vault.rename(folder, 'G');

      expect(app.metadataCache.getFileCache(a)?.headings?.[0]?.heading).toBe('A');
      expect(app.metadataCache.resolvedLinks).toEqual({ 'G/a.md': { 'G/b.md': 1 }, 'G/b.md': {}, 'source.md': { 'G/a.md': 1 } });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ 'F/a': 1, 'F/b': 1 });
      expect(log).toEqual(['resolve source.md', 'resolve G/a.md', 'resolved']);
    });

    it('should hide the cache of a note renamed to another extension, and give it back', async () => {
      const app = App.createConfigured__();
      const target = app.vault.createSync__('target.md', '');
      const note = app.vault.createSync__('note.md', '# Note\n[[target]]');
      const cache = app.metadataCache.getFileCache(note);

      await app.vault.rename(note, 'note.txt');
      expect(app.metadataCache.getFileCache(note)).toEqual({});
      expect(app.metadataCache.resolvedLinks['note.txt']).toEqual({ 'target.md': 1 });

      await app.vault.rename(target, 'target2.md');
      expect(app.metadataCache.resolvedLinks['note.txt']).toEqual({});
      expect(app.metadataCache.unresolvedLinks['note.txt']).toEqual({});

      await app.vault.rename(note, 'note.md');
      expect(app.metadataCache.getFileCache(note)).toBe(cache);
    });

    it('should log a lookup that throws and finish the pass', async () => {
      const app = App.createConfigured__();
      const target = app.vault.createSync__('target.md', '');
      app.vault.createSync__('source.md', '[[target]]');
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      const error = new Error('lookup failed');
      vi.spyOn(app.metadataCache, 'getFirstLinkpathDest').mockImplementation(() => {
        throw error;
      });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(noop);

      await app.vault.rename(target, 'new.md');

      expect(consoleErrorSpy).toHaveBeenCalledExactlyOnceWith(error);
      expect(log).toEqual(['resolve source.md', 'resolved']);
      expect(app.metadataCache.isCacheClean()).toBe(true);
      consoleErrorSpy.mockRestore();
    });

    it('should not give back the metadata of content that was modified under another extension', async () => {
      const app = App.createConfigured__();
      const note = app.vault.createSync__('note.md', '# Old');
      await app.vault.rename(note, 'note.txt');
      await app.vault.modify(note, '# Newer');
      expect(app.metadataCache.fileCache['note.txt']).toEqual({ hash: '', mtime: note.stat.mtime, size: note.stat.size });

      await app.vault.rename(note, 'note.md');

      expect(app.metadataCache.getFileCache(note)).toBeNull();
    });

    it('should keep the metadata a test gave to a file that is not a note', async () => {
      const app = App.createConfigured__();
      const target = app.vault.createSync__('target.md', '');
      const canvas = app.vault.createSync__('a.canvas', '{}');
      const cache = { links: [{ link: 'target', original: '[[target]]', position: ZERO_POSITION }] };
      app.metadataCache.setCache__('a.canvas', cache);
      await app.vault.modify(canvas, '{ }');

      await app.vault.rename(canvas, 'b.canvas');
      await app.vault.createFolder('F');
      await app.vault.rename(target, 'F/target.md');

      expect(app.metadataCache.getFileCache(canvas)).toBe(cache);
      expect(app.metadataCache.resolvedLinks['b.canvas']).toEqual({ 'F/target.md': 1 });
    });

    it('should resolve the links under fake timers that replace queueMicrotask', async () => {
      vi.useFakeTimers({ toFake: ['queueMicrotask'] });
      try {
        const app = App.createConfigured__();
        const target = app.vault.createSync__('target.md', '');
        app.vault.createSync__('source.md', '[[target]]');

        await app.vault.rename(target, 'new.md');

        expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ target: 1 });
        expect(app.metadataCache.isCacheClean()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should answer null for a file renamed to a note when it has no cache entry', async () => {
      const app = App.createConfigured__({ files: { 'data.txt': '# Heading' } });
      app.metadataCache.fileCache = {};
      const file = ensureNonNullable(app.vault.getFileByPath('data.txt'));
      await app.vault.rename(file, 'data.md');
      expect(app.metadataCache.getFileCache(file)).toBeNull();
    });

    it('should not index a file renamed to a note', async () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('data.txt', '# Text');

      await app.vault.rename(file, 'data.md');

      expect(app.metadataCache.getFileCache(file)).toBeNull();
      expect(app.metadataCache.fileCache).toEqual({ 'data.md': { hash: '', mtime: file.stat.mtime, size: file.stat.size } });
    });

    it('should visit a file that a resolve handler queued in the same pass', async () => {
      const app = App.createConfigured__();
      const first = app.vault.createSync__('first.md', '');
      const second = app.vault.createSync__('second.md', '');
      app.vault.createSync__('source1.md', '[[first]]');
      app.vault.createSync__('source2.md', '[[second]]');
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      const ref = app.metadataCache.on('resolve', () => {
        app.metadataCache.offref(ref);
        app.vault.trigger('delete', second);
      });

      await app.vault.rename(first, 'renamed.md');

      expect(log).toEqual(['resolve source1.md', 'resolve source2.md', 'resolved', 'finished']);
    });
  });

  describe('vault delete', () => {
    it('should trigger deleted with the cache, then drop the file', async () => {
      const app = App.createConfigured__();
      app.vault.createSync__('target.md', '');
      const source = app.vault.createSync__('source.md', '# Source\n[[target]]');
      const cache = app.metadataCache.getFileCache(source);
      const log: unknown[] = [];
      const deleted = vi.fn();
      app.metadataCache.on('deleted', deleted);
      app.metadataCache.on('deleted', () => {
        log.push('deleted', app.metadataCache.getFileCache(source), app.metadataCache.resolvedLinks['source.md']);
      });
      app.vault.on('delete', () => {
        log.push('delete', app.metadataCache.getFileCache(source));
      });
      await logResolveEvents(app, log);

      await app.vault.delete(source);

      expect(deleted).toHaveBeenCalledExactlyOnceWith(source, cache);
      expect(log).toEqual(['deleted', cache, { 'target.md': 1 }, 'delete', null, 'resolved', 'finished']);
      expect(Object.keys(app.metadataCache.fileCache)).toEqual(['target.md']);
      expect(app.metadataCache.resolvedLinks).toEqual({ 'target.md': {} });
      expect(app.metadataCache.unresolvedLinks).toEqual({ 'target.md': {} });
    });

    it('should turn links to the deleted file unresolved after the handlers ran, and back once it is created again', async () => {
      const app = App.createConfigured__();
      const target = app.vault.createSync__('target.md', '');
      app.vault.createSync__('source.md', '[[target]]');
      const seen: unknown[] = [];
      app.vault.on('delete', () => {
        seen.push(app.metadataCache.resolvedLinks['source.md']);
      });

      await app.vault.delete(target);

      expect(seen).toEqual([{ 'target.md': 1 }]);
      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({});
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({ target: 1 });

      await app.vault.create('target.md', '');
      expect(app.metadataCache.resolvedLinks['source.md']).toEqual({ 'target.md': 1 });
      expect(app.metadataCache.unresolvedLinks['source.md']).toEqual({});
    });

    it('should drop every file of a deleted folder, a file queued before its own delete included', async () => {
      const app = App.createConfigured__();
      const folder = await app.vault.createFolder('F');
      app.vault.createSync__('F/target.md', '');
      app.vault.createSync__('F/source.md', '[[target]]');
      app.vault.createSync__('source.md', '[[target]]');
      const deletedPaths: string[] = [];
      app.metadataCache.on('deleted', (file) => {
        deletedPaths.push((file as TFile).path);
      });

      await app.vault.delete(folder, true);

      expect(deletedPaths).toEqual(['F/target.md', 'F/source.md']);
      expect(app.metadataCache.resolvedLinks).toEqual({ 'source.md': {} });
      expect(app.metadataCache.unresolvedLinks).toEqual({ 'source.md': { target: 1 } });
    });

    it('should trigger deleted with empty metadata for a file that is not a note', async () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('data.txt', '');
      const deleted = vi.fn();
      app.metadataCache.on('deleted', deleted);

      await app.vault.delete(file);

      expect(deleted).toHaveBeenCalledExactlyOnceWith(file, {});
    });

    it('should not trigger finished while a task is in progress', async () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '');
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      app.metadataCache.inProgressTaskCount = 1;

      await app.vault.delete(file);

      expect(log).toEqual(['resolved']);
    });

    it('should not trigger finished while the initial load is simulated', async () => {
      const app = App.createConfigured__();
      const file = app.vault.createSync__('note.md', '');
      const log: unknown[] = [];
      await logResolveEvents(app, log);
      app.metadataCache.initialized = false;

      await app.vault.delete(file);

      expect(log).toEqual(['resolved']);
    });

    it('should hold a clean-cache callback until the links are resolved again', async () => {
      const app = App.createConfigured__();
      const target = app.vault.createSync__('target.md', '');
      app.vault.createSync__('source.md', '[[target]]');
      const seen: unknown[] = [];
      app.vault.on('delete', () => {
        app.metadataCache.onCleanCache(() => {
          seen.push(app.metadataCache.resolvedLinks['source.md']);
        });
      });

      await app.vault.delete(target);

      expect(seen).toEqual([{}]);
    });
  });

  describe('constructor2__', () => {
    it('should be callable without throwing', () => {
      const app = App.createConfigured__();
      expect(() => {
        app.metadataCache.constructor2__(app, app.vault);
      }).not.toThrow();
    });
  });

  describe('getFirstLinkpathDest by file name', () => {
    it('should find file by its full name including extension', async () => {
      const app = App.createConfigured__();
      await app.vault.createFolder('folder');
      const file = await app.vault.create('folder/report.txt', '');
      await flushMicrotasks();
      const found = app.metadataCache.getFirstLinkpathDest('report.txt', '');
      expect(found).toBe(file);
    });

    it('should find file by f.name when basename does not match', async () => {
      const app = App.createConfigured__();
      await app.vault.createFolder('folder');
      await app.vault.create('folder/other.md', '');
      const file = await app.vault.create('folder/test.md', '');
      await flushMicrotasks();
      // Skips 'other.md' (neither basename nor name match),
      // then matches via f.name (basename is 'test', not 'test.md')
      const found = app.metadataCache.getFirstLinkpathDest('test.md', '');
      expect(found).toBe(file);
    });
  });
  describe('computeMetadataAsync', () => {
    it('should resolve rather than reject when the frontmatter is invalid YAML', async () => {
      const app = App.createConfigured__();
      const arrayBuffer = new TextEncoder().encode('---\nkey: [unclosed\n---\nBody').buffer;

      const cache = await app.metadataCache.computeMetadataAsync(arrayBuffer);

      expect(cache.frontmatter).toBeUndefined();
      expect(cache.sections?.find((section) => section.type === 'yaml')).toBeDefined();
    });

    it('should parse metadata from an ArrayBuffer', async () => {
      const app = App.createConfigured__();
      const arrayBuffer = new TextEncoder().encode('# Heading').buffer;

      const cache = await app.metadataCache.computeMetadataAsync(arrayBuffer);

      expect(cache.headings?.[0]?.heading).toBe('Heading');
    });
  });

  describe('initialized', () => {
    it('should be true for a freshly built app', () => {
      const app = App.createConfigured__();
      expect(app.metadataCache.initialized).toBe(true);
    });
  });

  describe('onCleanCache', () => {
    it('should call back at once while the cache is clean', () => {
      const app = App.createConfigured__();
      const calls: string[] = [];
      expect(app.metadataCache.isCacheClean()).toBe(true);
      app.metadataCache.onCleanCache(() => {
        calls.push('a');
      });
      expect(calls).toEqual(['a']);
      expect(app.metadataCache.onCleanCacheCallbacks).toEqual([]);
    });

    it('should hold callbacks while a task is in progress and release them on finished', () => {
      const app = App.createConfigured__();
      const calls: string[] = [];
      app.metadataCache.inProgressTaskCount = 1;
      expect(app.metadataCache.isCacheClean()).toBe(false);
      app.metadataCache.onCleanCache(() => {
        calls.push('a');
      });
      app.metadataCache.onCleanCache(() => {
        calls.push('b');
      });
      app.metadataCache.trigger('finished');
      expect(calls).toEqual([]);
      app.metadataCache.inProgressTaskCount = 0;
      app.metadataCache.trigger('finished');
      expect(calls).toEqual(['a', 'b']);
      expect(app.metadataCache.onCleanCacheCallbacks).toEqual([]);
    });

    it('should release held callbacks on resolved', () => {
      const app = App.createConfigured__();
      const calls: string[] = [];
      app.metadataCache.inProgressTaskCount = 1;
      app.metadataCache.onCleanCache(() => {
        calls.push('a');
      });
      app.metadataCache.inProgressTaskCount = 0;
      app.metadataCache.trigger('resolved');
      expect(calls).toEqual(['a']);
    });

    it('should log a throwing callback and still run the next one', () => {
      const app = App.createConfigured__();
      const calls: string[] = [];
      const error = new Error('boom');
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(noop);
      app.metadataCache.inProgressTaskCount = 1;
      app.metadataCache.onCleanCache(() => {
        throw error;
      });
      app.metadataCache.onCleanCache(() => {
        calls.push('b');
      });
      app.metadataCache.inProgressTaskCount = 0;
      app.metadataCache.checkCleanCache();
      expect(consoleErrorSpy).toHaveBeenCalledWith(error);
      expect(calls).toEqual(['b']);
      consoleErrorSpy.mockRestore();
    });

    it('should stop releasing when a callback makes the cache dirty again', () => {
      const app = App.createConfigured__();
      const calls: string[] = [];
      app.metadataCache.inProgressTaskCount = 1;
      app.metadataCache.onCleanCache(() => {
        calls.push('a');
        app.metadataCache.inProgressTaskCount = 1;
      });
      app.metadataCache.onCleanCache(() => {
        calls.push('b');
      });
      app.metadataCache.inProgressTaskCount = 0;
      app.metadataCache.checkCleanCache();
      expect(calls).toEqual(['a']);
      expect(app.metadataCache.onCleanCacheCallbacks).toHaveLength(1);
    });
  });
});
