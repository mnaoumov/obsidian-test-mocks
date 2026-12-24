/**
 * @file
 *
 * Mock of Obsidian's `FileManager`, which creates, renames and deletes files on the vault's behalf.
 */

import type {
  DataWriteOptions as DataWriteOptionsOriginal,
  FileManager as FileManagerOriginal,
  NewNoteOptions as NewNoteOptionsOriginal
} from 'obsidian';

import type { App } from './App.ts';
import type { TAbstractFile } from './TAbstractFile.ts';
import type { TFile } from './TFile.ts';

import { InMemoryAdapter } from '../internal/in-memory-adapter.ts';
import {
  noop,
  noopAsync
} from '../internal/noop.ts';
import { strictProxy } from '../internal/strict-proxy.ts';
import { ensureNonNullable } from '../internal/type-guards.ts';
import { normalizePath } from './functions/normalizePath.ts';
import { parseYaml } from './functions/parseYaml.ts';
import { stringifyYaml } from './functions/stringifyYaml.ts';
import { Notice } from './Notice.ts';
import { TFolder } from './TFolder.ts';
import { moment } from './vars/moment.ts';
import { Platform } from './vars/Platform.ts';

// Obsidian's `trashOption` vault setting, which decides where `trashFile` sends a file.
const TRASH_OPTION_CONFIG_KEY = 'trashOption';
const TRASH_OPTION_SYSTEM = 'system';
const TRASH_OPTION_LOCAL = 'local';
const TRASH_OPTION_NONE = 'none';

// Obsidian 1.16.0's `newFileTemplate` vault setting: the template every `createNewNote` note starts from.
const NEW_FILE_TEMPLATE_CONFIG_KEY = 'newFileTemplate';
// The `localStorage` key and length of the list of notes `createNewNote` made, newest last.
const NEW_NOTES_LOCAL_STORAGE_KEY = 'new-notes';
const NEW_NOTES_LIMIT = 10;
const MARKDOWN_EXTENSION = 'md';
// `plugins.fileExplorer.labelUntitledFile` in Obsidian's English locale.
const UNTITLED_FILE_NAME = 'Untitled';
// How long the missing-template notice stays, as in Obsidian.
const TEMPLATE_NOT_FOUND_NOTICE_DURATION_IN_MILLISECONDS = 10_000;
// The `{{date}}` and `{{time}}` formats a template gets with no Templates core plugin settings.
const DEFAULT_TEMPLATE_DATE_FORMAT = 'YYYY-MM-DD';
const DEFAULT_TEMPLATE_TIME_FORMAT = 'HH:mm';
// The characters a file name may not hold: on Windows, elsewhere, and the extra ones in the Android app.
const WINDOWS_INVALID_FILE_NAME_CHARACTERS = '*"\\/<>:|?';
const OTHER_INVALID_FILE_NAME_CHARACTERS = '\\/:';
const ANDROID_EXTRA_INVALID_FILE_NAME_CHARACTERS = '*?<>"';
const WINDOWS_RESERVED_FILE_NAME_REG_EXP = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
const NO_BREAK_SPACE = '\u{A0}';

/**
 * Mock of Obsidian's `FileManager`.
 *
 * Every operation goes straight to the mock `app.vault`, and no prompt is shown. The user preferences it reads are
 * `trashOption`, which {@link FileManager.trashFile} routes on exactly as Obsidian does, and `newFileTemplate`, which
 * {@link FileManager.createNewNote} starts a note from.
 */
export class FileManager {
  /**
   * The app whose vault the manager operates on.
   */
  public app: App;

  /**
   * Creates a file manager bound to an app. Use {@link FileManager.create__} from tests.
   *
   * @param app - The app whose vault the manager operates on.
   */
  protected constructor(app: App) {
    this.app = app;
    const self = strictProxy(this);
    self.constructor__(app);
    return self;
  }

  /**
   * Mock-only factory: creates a file manager, spyable via `vi.spyOn(FileManager, 'create__')`.
   *
   * @param app - The app whose vault the manager operates on.
   * @returns The new file manager.
   */
  public static create__(app: App): FileManager {
    return new FileManager(app);
  }

  /**
   * Mock-only: views a value typed as Obsidian's `FileManager` as this mock.
   *
   * @param value - The value typed as the original `FileManager`.
   * @returns The same object, typed as the mock.
   */
  public static fromOriginalType__(value: FileManagerOriginal): FileManager {
    return strictProxy(value, FileManager);
  }

  /**
   * Mock-only: views this mock as Obsidian's `FileManager` type.
   *
   * @returns The same object, typed as the original `FileManager`.
   */
  public asOriginalType__(): FileManagerOriginal {
    return strictProxy<FileManagerOriginal>(this);
  }

  /**
   * Mock-only construction hook, called at the end of the constructor; a no-op meant for
   * `vi.spyOn(FileManager.prototype, 'constructor__')`.
   *
   * @param _app - The app the manager was created with.
   */
  public constructor__(_app: App): void {
    noop();
  }

  /**
   * Creates a Markdown note with the default location, name and template, as Obsidian 1.16.0 does.
   *
   * The name is checked against the platform's file-name rules first ({@link Platform.isWin} picks the Windows
   * ones), and a bad one throws `File name cannot contain any of these characters: ` followed by the characters.
   * Without `parent`, and with a name that holds no `/`, the note goes to {@link FileManager.getNewFileParent}. An
   * empty name becomes `Untitled`, a trailing `.md` is dropped, and the path is de-duplicated through
   * `vault.getAvailablePath`; a missing folder on it is created. The note starts from the vault's `newFileTemplate`
   * setting when one is set: the template's file (its path, then that path plus `.md`) is read, and `{{date}}` /
   * `{{time}}`, with or without a `:<format>`, are filled in with `moment`. A template that is not found leaves the
   * note empty and shows Obsidian's notice. The new path is recorded under the app's `new-notes` local-storage key,
   * the last ten kept.
   *
   * Obsidian creates a name with another extension, such as `Board.canvas`, as an empty file of that type when a core
   * plugin registered a creator for it. The mock has no core plugins, so, as in a vault with Canvas and Bases off,
   * every name becomes a Markdown note (`Board.canvas.md`).
   *
   * @param options - Where to create the note and what to call it.
   * @returns The new note.
   */
  public async createNewNote(options: NewNoteOptionsOriginal = {}): Promise<TFile> {
    const { name = '', sourcePath = '' } = options;
    if (!isValidFileName(name)) {
      throw new Error(`File name cannot contain any of these characters: ${getInvalidFileNameCharacters().split('').join(NO_BREAK_SPACE)}`);
    }
    let parent = options.parent ? TFolder.fromOriginalType2__(options.parent) : null;
    if (!parent && !name.includes('/')) {
      parent = this.getNewFileParent(sourcePath, name);
    }
    let content = '';
    const templatePath = this.app.vault.getConfig(NEW_FILE_TEMPLATE_CONFIG_KEY);
    if (typeof templatePath === 'string' && templatePath) {
      const template = await this.loadTemplate(templatePath);
      if (template === null) {
        Notice.create__(`Template file “${normalizePath(templatePath)}” not found.`, TEMPLATE_NOT_FOUND_NOTICE_DURATION_IN_MILLISECONDS);
      } else {
        content = fillTemplateDateAndTime(template);
      }
    }
    const file = await this.createNewMarkdownNote(parent, name, content);
    const newNotePaths = this.app.loadLocalStorage(NEW_NOTES_LOCAL_STORAGE_KEY);
    const rememberedPaths = (Array.isArray(newNotePaths) ? newNotePaths : []).filter((path) => path !== file.path);
    rememberedPaths.push(file.path);
    this.app.saveLocalStorage(NEW_NOTES_LOCAL_STORAGE_KEY, rememberedPaths.slice(-NEW_NOTES_LIMIT));
    return file;
  }

  /**
   * Generates a Markdown link to a file based on the user's preferences.
   *
   * The mock ignores preferences and the source path: it always emits a wikilink to the file's basename.
   *
   * @param file - The file to link to.
   * @param _sourcePath - The path of the note the link is stored in; ignored by the mock.
   * @param subpath - A heading or block subpath, appended after `#` when given.
   * @param alias - The display text, appended after `|` when non-empty.
   * @returns The wikilink, such as `[[note#heading|alias]]`.
   */
  public generateMarkdownLink(file: TFile, _sourcePath: string, subpath?: string, alias?: string): string {
    let link = file.basename;
    if (subpath) {
      link += `#${subpath}`;
    }
    return alias ? `[[${link}|${alias}]]` : `[[${link}]]`;
  }

  /**
   * Resolves a unique path for an attachment being saved, according to the user's attachment settings.
   *
   * The mock neither applies settings nor deduplicates: it returns `filename` unchanged.
   *
   * @param filename - The name of the attachment being saved.
   * @param _sourcePath - The path of the note the attachment belongs to; ignored by the mock.
   * @returns The attachment path, which in the mock is `filename` itself.
   */
  public async getAvailablePathForAttachment(filename: string, _sourcePath?: string): Promise<string> {
    await noopAsync();
    return filename;
  }

  /**
   * Gets the folder new files should be created in, given the user's preferences.
   *
   * The mock always behaves like the "same folder as current file" preference: it returns the folder containing
   * `sourcePath` when that folder exists in the vault, and the vault root otherwise.
   *
   * @param sourcePath - The path of the currently open file, or an empty string when there is none.
   * @param _newFilePath - The path of the file about to be created; ignored by the mock.
   * @returns The folder to create the new file in.
   */
  public getNewFileParent(sourcePath: string, _newFilePath?: string): TFolder {
    const lastSlash = sourcePath.lastIndexOf('/');
    if (lastSlash > 0) {
      const parentPath = sourcePath.slice(0, lastSlash);
      const folder = this.app.vault.getFolderByPath(parentPath);
      if (folder) {
        return folder;
      }
    }
    return this.app.vault.getRoot();
  }

  /**
   * Reads a template note, trying the path as given and then with the `.md` extension added.
   *
   * @param templatePath - The template's path, with or without the extension.
   * @returns A promise with the template's text, or with `null` when neither file exists.
   */
  public async loadTemplate(templatePath: string): Promise<null | string> {
    const normalizedPath = normalizePath(templatePath);
    for (const path of [normalizedPath, `${normalizedPath}.${MARKDOWN_EXTENSION}`]) {
      const file = this.app.vault.getFileByPath(path);
      if (file) {
        return await this.app.vault.cachedRead(file);
      }
    }
    return null;
  }

  /**
   * Atomically reads, modifies and saves a note's frontmatter.
   *
   * The mock reads the note from the vault, parses its leading `---` block as YAML (an empty object when there is
   * none), lets `$function` mutate that object, and writes the note back with the re-serialized frontmatter
   * followed by the original body.
   *
   * @param file - The Markdown file to modify.
   * @param $function - A callback that mutates the frontmatter object synchronously.
   * @param options - Write options passed on to `vault.modify`.
   */
  public async processFrontMatter(file: TFile, $function: (frontmatter: Record<string, unknown>) => void, options?: DataWriteOptionsOriginal): Promise<void> {
    const content = await this.app.vault.read(file);
    let frontmatter: Record<string, unknown> = {};
    let body = content;

    const fmMatch = /^---\r?\n(?<yaml>[\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
    if (fmMatch) {
      const yamlString = ensureNonNullable(fmMatch.groups?.['yaml']);
      const parsed = parseYaml(yamlString);
      if (parsed && typeof parsed === 'object') {
        frontmatter = parsed as Record<string, unknown>;
      }
      body = content.slice(fmMatch[0].length);
    }

    $function(frontmatter);

    const yamlOutput = stringifyYaml(frontmatter);
    const newContent = `---\n${yamlOutput}---${body ? `\n${body}` : '\n'}`;
    await this.app.vault.modify(file, newContent, options);
  }

  /**
   * Asks the user to confirm deleting a file or folder, and deletes it if they do.
   *
   * The mock shows no prompt: it behaves as if the user confirmed, deleting the file through
   * {@link FileManager.trashFile} right away, as Obsidian does when its confirmation prompt is turned off.
   *
   * Obsidian's own `promptDelete` and `deleteUnlinkedAttachments` settings are deliberately not modeled — the mock
   * has no dialogue to show, so the only faithful answer it can give is the one it already gives. Set `trashOption`
   * to choose where the file goes.
   *
   * @param file - The file or folder to delete.
   * @returns Whether the file was deleted: what {@link FileManager.trashFile} answers, as in Obsidian 1.16.0.
   */
  public async promptForDeletion(file: TAbstractFile): Promise<boolean> {
    return await this.trashFile(file);
  }

  /**
   * Renames or moves a file, updating links to it according to the user's preferences.
   *
   * The mock delegates to `vault.rename` and does not update any links.
   *
   * @param file - The file or folder to rename.
   * @param newPath - The new vault path.
   */
  public async renameFile(file: TAbstractFile, newPath: string): Promise<void> {
    await this.app.vault.rename(file, newPath);
  }

  /**
   * Removes a file or folder according to the user's trash preference (the vault's `.trash` folder or the system
   * trash).
   *
   * Routes on the vault's `trashOption` setting exactly as Obsidian 1.16.0 does. The vault root is never removed, and
   * answers `false`. `system` (the default) goes straight to `adapter.trashSystem`, with NO fallback to the vault's
   * `.trash` folder: when the adapter answers `false` the file stays where it is and this answers `false` (Obsidian
   * also shows a notice there, which the mock does not). Where {@link Platform.canUseSystemTrash} is `false`, in the
   * Android app, `system` is read as `local`. `local` trashes through `vault.trash(file, false)`, and `none` deletes
   * permanently through `vault.delete(file, true)`. Any other value does **nothing at all** and still answers `true`
   * — Obsidian's three branches have no `else`.
   *
   * Obsidian leaves updating the vault tree after a system trash to its file watcher. The mock has none, so it
   * re-syncs the tree from an in-memory adapter right away through `vault.reconcile__()`, which fires `delete`.
   *
   * @param file - The file or folder to remove.
   * @returns Whether the file was removed.
   */
  public async trashFile(file: TAbstractFile): Promise<boolean> {
    const { vault } = this.app;
    if (file === vault.getRoot()) {
      return false;
    }
    let trashOption = vault.getConfig(TRASH_OPTION_CONFIG_KEY);
    if (trashOption === TRASH_OPTION_SYSTEM && !Platform.canUseSystemTrash) {
      trashOption = TRASH_OPTION_LOCAL;
    }
    switch (trashOption) {
      case TRASH_OPTION_LOCAL: {
        await this.app.vault.trash(file, false);
        break;
      }
      case TRASH_OPTION_NONE: {
        await this.app.vault.delete(file, true);
        break;
      }
      case TRASH_OPTION_SYSTEM: {
        if (!await vault.adapter.trashSystem(file.path)) {
          return false;
        }
        if (vault.adapter instanceof InMemoryAdapter) {
          vault.reconcile__();
        }
        break;
      }
      default: {
        break;
      }
    }
    return true;
  }

  private async createNewMarkdownNote(parent: null | TFolder, name: string, content: string): Promise<TFile> {
    const { vault } = this.app;
    const prefix = (parent ?? vault.getRoot()).getParentPrefix();
    let baseName = name.trim();
    if (baseName) {
      if (getExtension(baseName) === MARKDOWN_EXTENSION) {
        baseName = stripExtension(baseName);
      }
      baseName = normalizePath(baseName);
    } else {
      baseName = UNTITLED_FILE_NAME;
    }
    const path = vault.getAvailablePath(prefix + baseName, MARKDOWN_EXTENSION);
    const slashIndex = path.lastIndexOf('/');
    let folder = vault.getRoot();
    if (slashIndex !== -1) {
      const folderPath = path.slice(0, slashIndex);
      const existing = vault.getAbstractFileByPathInsensitive(folderPath);
      folder = existing instanceof TFolder ? existing : await vault.createFolder(folderPath);
    }
    return await vault.create(folder.getParentPrefix() + path.slice(slashIndex + 1), content);
  }
}

function fillTemplateDateAndTime(template: string): string {
  let now: moment.Moment | null = null;
  return template.replaceAll(/\{\{(?<kind>date|time)(?::(?<format>.*?))?\}\}/gi, (_match: string, kind: number | string, format: number | string | undefined) => {
    now ??= moment();
    if (format) {
      return now.format(String(format));
    }
    return now.format(String(kind).toLowerCase() === 'date' ? DEFAULT_TEMPLATE_DATE_FORMAT : DEFAULT_TEMPLATE_TIME_FORMAT);
  });
}

function getExtension(name: string): string {
  const dotIndex = name.lastIndexOf('.');
  return [-1, 0, name.length - 1].includes(dotIndex) ? '' : name.slice(dotIndex + 1).toLowerCase();
}

function getInvalidFileNameCharacters(): string {
  if (Platform.isWin) {
    return WINDOWS_INVALID_FILE_NAME_CHARACTERS;
  }
  return OTHER_INVALID_FILE_NAME_CHARACTERS + (Platform.isAndroidApp ? ANDROID_EXTRA_INVALID_FILE_NAME_CHARACTERS : '');
}

function isValidFileName(name: string): boolean {
  if (Platform.isWin) {
    if ([' ', '.'].includes(name.at(-1) ?? '')) {
      return false;
    }
    const fileName = name.slice(name.lastIndexOf('/') + 1);
    if (WINDOWS_RESERVED_FILE_NAME_REG_EXP.test(stripExtension(fileName))) {
      return false;
    }
  }
  const invalidCharacters = getInvalidFileNameCharacters();
  // `/` separates folders, so it is checked only inside each segment, where it can never occur.
  const segments = name.replaceAll('/', '');
  for (const character of invalidCharacters) {
    if (segments.includes(character)) {
      return false;
    }
  }
  return true;
}

function stripExtension(name: string): string {
  const dotIndex = name.lastIndexOf('.');
  return [-1, 0, name.length - 1].includes(dotIndex) ? name : name.slice(0, dotIndex);
}
