import type {
  DataAdapter as DataAdapterOriginal,
  FileManager as FileManagerOriginal
} from 'obsidian';

import {
  afterEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { InMemoryAdapter } from '../internal/in-memory-adapter.ts';

import { castTo } from '../internal/castTo.ts';
import { strictProxy } from '../internal/strict-proxy.ts';
import { ensureNonNullable } from '../internal/type-guards.ts';
import { App } from './App.ts';
import { FileManager } from './FileManager.ts';
import { Notice } from './Notice.ts';
import { Platform } from './vars/Platform.ts';

// U+00A0 NO-BREAK SPACE, which Obsidian puts between the forbidden characters it lists.
const NO_BREAK_SPACE = '\u{A0}';

describe('FileManager', () => {
  function createApp(files?: Record<string, string>): App {
    return files ? App.createConfigured__({ files }) : App.createConfigured__();
  }

  describe('asOriginalType__', () => {
    it('should return the same instance typed as the original obsidian type', () => {
      const app = createApp();
      const original: FileManagerOriginal = app.fileManager.asOriginalType__();
      expect(original).toBe(app.fileManager);
    });
  });

  describe('fromOriginalType__', () => {
    it('should return the same instance typed as the mock type', () => {
      const app = createApp();
      const mock = FileManager.fromOriginalType__(app.fileManager.asOriginalType__());
      expect(mock).toBe(app.fileManager);
    });
  });

  describe('createNewNote', () => {
    afterEach(() => {
      Platform.isAndroidApp = false;
      Platform.isWin = true;
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('should create an empty Untitled note at the vault root, de-duplicating the name', async () => {
      const app = createApp();
      const first = await app.fileManager.createNewNote();
      const second = await app.fileManager.createNewNote();
      expect(first.path).toBe('Untitled.md');
      expect(second.path).toBe('Untitled 1.md');
      await expect(app.vault.read(first)).resolves.toBe('');
    });

    it('should put the note beside the source file', async () => {
      const app = createApp({ 'folder/source.md': '' });
      const file = await app.fileManager.createNewNote({ name: 'Note', sourcePath: 'folder/source.md' });
      expect(file.path).toBe('folder/Note.md');
    });

    it('should put the note in the given parent', async () => {
      const app = createApp({ 'parent/existing.md': '' });
      const parent = ensureNonNullable(app.vault.getFolderByPath('parent'));
      const file = await app.fileManager.createNewNote({ name: 'Note', parent: parent.asOriginalType2__(), sourcePath: 'other/source.md' });
      expect(file.path).toBe('parent/Note.md');
    });

    it('should read a name holding a slash from the vault root and create its folders', async () => {
      const app = createApp({ 'folder/source.md': '' });
      const file = await app.fileManager.createNewNote({ name: 'new/sub/Note', sourcePath: 'folder/source.md' });
      expect(file.path).toBe('new/sub/Note.md');
      expect(app.vault.getFolderByPath('new/sub')).not.toBeNull();
    });

    it('should drop a trailing .md and keep another extension in the name', async () => {
      const app = createApp();
      await expect(app.fileManager.createNewNote({ name: 'Note.md' })).resolves.toHaveProperty('path', 'Note.md');
      await expect(app.fileManager.createNewNote({ name: 'Board.canvas' })).resolves.toHaveProperty('path', 'Board.canvas.md');
    });

    it('should refuse a name holding a character the platform forbids', async () => {
      const app = createApp();
      await expect(app.fileManager.createNewNote({ name: 'a:b' })).rejects.toThrow(
        `File name cannot contain any of these characters: ${['*', '"', '\\', '/', '<', '>', ':', '|', '?'].join(NO_BREAK_SPACE)}`
      );
    });

    it('should refuse a Windows name ending with a dot or a space, or a reserved one', async () => {
      const app = createApp();
      await expect(app.fileManager.createNewNote({ name: 'Note.' })).rejects.toThrow('File name cannot contain');
      await expect(app.fileManager.createNewNote({ name: 'Note ' })).rejects.toThrow('File name cannot contain');
      await expect(app.fileManager.createNewNote({ name: 'folder/con.md' })).rejects.toThrow('File name cannot contain');
    });

    it('should apply the other platforms\' rules off Windows', async () => {
      const app = createApp();
      Platform.isWin = false;
      await expect(app.fileManager.createNewNote({ name: 'a*b.' })).resolves.toHaveProperty('path', 'a*b..md');
      await expect(app.fileManager.createNewNote({ name: 'a:b' })).rejects.toThrow(`File name cannot contain any of these characters: ${['\\', '/', ':'].join(NO_BREAK_SPACE)}`);
      Platform.isAndroidApp = true;
      await expect(app.fileManager.createNewNote({ name: 'a*b' })).rejects.toThrow('File name cannot contain');
    });

    it('should start the note from the template, filling in date and time', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 3, 14, 5));
      const app = createApp({ 'Templates/Daily.md': 'Made {{date}} {{TIME}} {{date:YYYY}} {{other}}' });
      app.vault.setConfig('newFileTemplate', 'Templates/Daily');
      const file = await app.fileManager.createNewNote({ name: 'Note' });
      await expect(app.vault.read(file)).resolves.toBe('Made 2026-12-03 14:05 2026 {{other}}');
    });

    it('should read a template path that already names the file', async () => {
      const app = createApp({ 'Templates/Plain.md': 'plain' });
      app.vault.setConfig('newFileTemplate', 'Templates/Plain.md');
      const file = await app.fileManager.createNewNote();
      await expect(app.vault.read(file)).resolves.toBe('plain');
    });

    it('should show a notice and leave the note empty when the template is missing', async () => {
      const app = createApp();
      app.vault.setConfig('newFileTemplate', 'Templates/Missing');
      const noticeSpy = vi.spyOn(Notice, 'create__');
      const file = await app.fileManager.createNewNote();
      expect(noticeSpy).toHaveBeenCalledExactlyOnceWith('Template file “Templates/Missing” not found.', 10_000);
      await expect(app.vault.read(file)).resolves.toBe('');
    });

    it('should remember the last ten new notes in local storage, newest last', async () => {
      const app = createApp();
      app.saveLocalStorage('new-notes', ['Note 0.md', ...Array.from({ length: 10 }, (_, index) => `Old ${String(index)}.md`)]);
      await app.fileManager.createNewNote({ name: 'Note 0' });
      expect(app.loadLocalStorage('new-notes')).toEqual([
        ...Array.from({ length: 9 }, (_, index) => `Old ${String(index + 1)}.md`),
        'Note 0.md'
      ]);
    });

    it('should start a new list when local storage holds no list', async () => {
      const app = createApp();
      app.saveLocalStorage('new-notes', 'garbage');
      await app.fileManager.createNewNote();
      expect(app.loadLocalStorage('new-notes')).toEqual(['Untitled.md']);
    });
  });

  describe('generateMarkdownLink', () => {
    it('should generate a simple wiki link', () => {
      const app = createApp({ 'note.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const link = app.fileManager.generateMarkdownLink(file, '');
      expect(link).toBe('[[note]]');
    });

    it('should include subpath when provided', () => {
      const app = createApp({ 'note.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const link = app.fileManager.generateMarkdownLink(file, '', 'heading');
      expect(link).toBe('[[note#heading]]');
    });

    it('should include alias when provided', () => {
      const app = createApp({ 'note.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const link = app.fileManager.generateMarkdownLink(file, '', undefined, 'display');
      expect(link).toBe('[[note|display]]');
    });

    it('should include both subpath and alias', () => {
      const app = createApp({ 'note.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const link = app.fileManager.generateMarkdownLink(file, '', 'heading', 'display');
      expect(link).toBe('[[note#heading|display]]');
    });
  });

  describe('getAvailablePathForAttachment', () => {
    it('should return the filename as-is', async () => {
      const app = createApp();
      const path = await app.fileManager.getAvailablePathForAttachment('image.png');
      expect(path).toBe('image.png');
    });
  });

  describe('getNewFileParent', () => {
    it('should return the parent folder when source path has a parent', () => {
      const app = createApp({ 'notes/file.md': '' });
      const folder = app.fileManager.getNewFileParent('notes/file.md');
      expect(folder.path).toBe('notes');
    });

    it('should return root when source path has no parent', () => {
      const app = createApp();
      const folder = app.fileManager.getNewFileParent('file.md');
      expect(folder.path).toBe('/');
    });

    it('should return root when parent folder does not exist', () => {
      const app = createApp();
      const folder = app.fileManager.getNewFileParent('nonexistent/file.md');
      expect(folder.path).toBe('/');
    });

    it('should return root when slash is at position 0', () => {
      const app = createApp();
      const folder = app.fileManager.getNewFileParent('/file.md');
      expect(folder.path).toBe('/');
    });
  });

  describe('loadTemplate', () => {
    it('should read a template with or without the extension', async () => {
      const app = createApp({ 'Templates/Daily.md': 'daily' });
      await expect(app.fileManager.loadTemplate('Templates/Daily')).resolves.toBe('daily');
      await expect(app.fileManager.loadTemplate('Templates/Daily.md')).resolves.toBe('daily');
    });

    it('should answer null when there is no such template', async () => {
      await expect(createApp().fileManager.loadTemplate('Templates/Missing')).resolves.toBeNull();
    });
  });

  describe('processFrontMatter', () => {
    it('should not write a note that comes out unchanged', async () => {
      const app = App.createConfigured__({ files: { 'note.md': '---\nkey: value\n---\nbody' } });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const handler = vi.fn();
      app.vault.on('modify', handler);
      await app.fileManager.processFrontMatter(file, (frontmatter) => {
        frontmatter['key'] = 'value';
      });
      expect(handler).not.toHaveBeenCalled();
    });

    it('should parse existing frontmatter and pass it to the callback', async () => {
      const app = createApp({ 'note.md': '---\ntitle: Hello\n---\nBody' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const callback = vi.fn();
      await app.fileManager.processFrontMatter(file, callback);
      expect(callback).toHaveBeenCalledWith(expect.objectContaining({ title: 'Hello' }));
    });

    it('should create frontmatter when none exists', async () => {
      const app = createApp({ 'note.md': 'Body content' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      await app.fileManager.processFrontMatter(file, (fm) => {
        fm['tags'] = ['test'];
      });
      const content = await app.vault.read(file);
      expect(content).toContain('tags:');
    });

    it('should write modified frontmatter back to the file', async () => {
      const app = createApp({ 'note.md': '---\ntitle: Old\n---\nBody' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      await app.fileManager.processFrontMatter(file, (fm) => {
        fm['title'] = 'New';
      });
      const content = await app.vault.read(file);
      expect(content).toContain('title: New');
    });

    it('should preserve body content after frontmatter update', async () => {
      const app = createApp({ 'note.md': '---\ntitle: Test\n---\nBody text' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      await app.fileManager.processFrontMatter(file, (fm) => {
        fm['added'] = true;
      });
      const content = await app.vault.read(file);
      expect(content).toContain('Body text');
    });

    it('should handle file with no body after frontmatter', async () => {
      const app = createApp({ 'note.md': '---\ntitle: Only\n---\n' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      await app.fileManager.processFrontMatter(file, (fm) => {
        fm['extra'] = 'value';
      });
      const content = await app.vault.read(file);
      expect(content).toContain('extra: value');
    });

    it('should handle file with empty body by producing trailing newline', async () => {
      const app = createApp({ 'note.md': '---\ntitle: Only\n---' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      await app.fileManager.processFrontMatter(file, (fm) => {
        fm['extra'] = 'value';
      });
      const content = await app.vault.read(file);
      expect(content).toContain('extra: value');
      expect(content).toMatch(/---\n$/);
    });

    it('should handle YAML that parses to a non-object by using empty object', async () => {
      const app = createApp({ 'note.md': '---\njust a string\n---\nBody' });
      const file = ensureNonNullable(app.vault.getFileByPath('note.md'));
      const callback = vi.fn();
      await app.fileManager.processFrontMatter(file, callback);
      // When YAML parses to a string (not an object), an empty frontmatter should be used
      expect(callback).toHaveBeenCalledWith({});
    });
  });

  describe('promptForDeletion', () => {
    it('should trash the file', async () => {
      const app = createApp({ 'delete-me.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('delete-me.md'));
      await app.fileManager.promptForDeletion(file);
      expect(app.vault.getFileByPath('delete-me.md')).toBeNull();
    });

    it('should resolve to true, as a confirmed prompt does', async () => {
      const app = createApp({ 'delete-me.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('delete-me.md'));
      await expect(app.fileManager.promptForDeletion(file)).resolves.toBe(true);
    });

    it('should resolve to false when trashFile removes nothing', async () => {
      const app = createApp();
      await expect(app.fileManager.promptForDeletion(app.vault.getRoot())).resolves.toBe(false);
    });

    it('should delete through trashFile', async () => {
      const app = createApp({ 'delete-me.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('delete-me.md'));
      // eslint-disable-next-line unicorn/consistent-boolean-name -- a spy on a method that answers a boolean is a spy, not a boolean.
      const trashSpy = vi.spyOn(app.fileManager, 'trashFile');
      await app.fileManager.promptForDeletion(file);
      expect(trashSpy).toHaveBeenCalledExactlyOnceWith(file);
    });
  });

  describe('renameFile', () => {
    it('should rename the file', async () => {
      const app = createApp({ 'old.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('old.md'));
      await app.fileManager.renameFile(file, 'new.md');
      expect(app.vault.getFileByPath('old.md')).toBeNull();
      expect(app.vault.getFileByPath('new.md')).not.toBeNull();
    });
  });

  describe('trashFile', () => {
    it('should trash the file', async () => {
      const app = createApp({ 'trash-me.md': '' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      await app.fileManager.trashFile(file);
      expect(app.vault.getFileByPath('trash-me.md')).toBeNull();
    });

    it('should use the system trash by default, through the adapter, and answer true', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      // eslint-disable-next-line unicorn/consistent-boolean-name -- a spy on a method that answers a boolean is a spy, not a boolean.
      const trashSystemSpy = vi.spyOn(app.vault.adapter, 'trashSystem');
      const trashSpy = vi.spyOn(app.vault, 'trash');
      const onDelete = vi.fn();
      app.vault.on('delete', onDelete);
      await expect(app.fileManager.trashFile(file)).resolves.toBe(true);
      expect(trashSystemSpy).toHaveBeenCalledExactlyOnceWith('trash-me.md');
      expect(trashSpy).not.toHaveBeenCalled();
      expect(onDelete).toHaveBeenCalledExactlyOnceWith(file);
      expect(app.vault.getFileByPath('trash-me.md')).toBeNull();
      await expect(app.vault.adapter.exists('.trash/trash-me.md')).resolves.toBe(false);
    });

    it('should leave the file and answer false when the system trash refuses it', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      castTo<InMemoryAdapter>(app.vault.adapter).isSystemTrashAvailable__ = false;
      await expect(app.fileManager.trashFile(file)).resolves.toBe(false);
      expect(app.vault.getFileByPath('trash-me.md')).toBe(file);
      await expect(app.vault.adapter.exists('.trash/trash-me.md')).resolves.toBe(false);
    });

    it('should not re-sync the tree after a system trash when the adapter is not an in-memory one', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      const reconcileSpy = vi.spyOn(app.vault, 'reconcile__');
      app.vault.adapter = strictProxy<DataAdapterOriginal>({ trashSystem: () => Promise.resolve(true) });
      await expect(app.fileManager.trashFile(file)).resolves.toBe(true);
      expect(reconcileSpy).not.toHaveBeenCalled();
    });

    it('should read system as local where the system trash cannot be used', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      Platform.isAndroidApp = true;
      try {
        const trashSpy = vi.spyOn(app.vault, 'trash');
        await expect(app.fileManager.trashFile(file)).resolves.toBe(true);
        expect(trashSpy).toHaveBeenCalledExactlyOnceWith(file, false);
        await expect(app.vault.adapter.read('.trash/trash-me.md')).resolves.toBe('content');
      } finally {
        Platform.isAndroidApp = false;
      }
    });

    it('should never remove the vault root, and answer false', async () => {
      const app = createApp();
      // eslint-disable-next-line unicorn/consistent-boolean-name -- a spy on a method that answers a boolean is a spy, not a boolean.
      const trashSystemSpy = vi.spyOn(app.vault.adapter, 'trashSystem');
      await expect(app.fileManager.trashFile(app.vault.getRoot())).resolves.toBe(false);
      expect(trashSystemSpy).not.toHaveBeenCalled();
    });

    it('should use the vault trash when trashOption is local', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      app.vault.setConfig('trashOption', 'local');
      const trashSpy = vi.spyOn(app.vault, 'trash');
      await app.fileManager.trashFile(file);
      expect(trashSpy).toHaveBeenCalledExactlyOnceWith(file, false);
      expect(app.vault.getFileByPath('trash-me.md')).toBeNull();
      await expect(app.vault.adapter.read('.trash/trash-me.md')).resolves.toBe('content');
    });

    it('should delete permanently when trashOption is none', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      app.vault.setConfig('trashOption', 'none');
      const trashSpy = vi.spyOn(app.vault, 'trash');
      const deleteSpy = vi.spyOn(app.vault, 'delete');
      await app.fileManager.trashFile(file);
      expect(trashSpy).not.toHaveBeenCalled();
      expect(deleteSpy).toHaveBeenCalledExactlyOnceWith(file, true);
      expect(app.vault.getFileByPath('trash-me.md')).toBeNull();
      await expect(app.vault.adapter.exists('.trash/trash-me.md')).resolves.toBe(false);
    });

    it('should do nothing when trashOption is set to an unrecognized value', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      app.vault.setConfig('trashOption', 'recycle-bin');
      const trashSpy = vi.spyOn(app.vault, 'trash');
      const deleteSpy = vi.spyOn(app.vault, 'delete');
      await app.fileManager.trashFile(file);
      expect(trashSpy).not.toHaveBeenCalled();
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(app.vault.getFileByPath('trash-me.md')).toBe(file);
    });

    it('should do nothing when trashOption is unset', async () => {
      const app = createApp({ 'trash-me.md': 'content' });
      const file = ensureNonNullable(app.vault.getFileByPath('trash-me.md'));
      app.vault.setConfig('trashOption', undefined);
      await app.fileManager.trashFile(file);
      expect(app.vault.getFileByPath('trash-me.md')).toBe(file);
    });
  });
});
