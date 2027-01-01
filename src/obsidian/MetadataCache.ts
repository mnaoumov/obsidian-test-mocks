/**
 * @file
 *
 * Mock of Obsidian's `MetadataCache`, which indexes each note's links, headings, tags and frontmatter.
 */

import type {
  CachedMetadata as CachedMetadataOriginal,
  MetadataCache as MetadataCacheOriginal,
  Reference as ReferenceOriginal
} from 'obsidian';

import type {
  FileCacheEntry,
  MaybeReturn
} from '../internal/types.ts';
import type { App } from './App.ts';
import type { TFile } from './TFile.ts';
import type { Vault } from './Vault.ts';

import { isExternalFilePath } from '../internal/external-file-path.ts';
import { splitFileName } from '../internal/file-name.ts';
import { parseMarkdownContent } from '../internal/markdown-parser/markdown-parser.ts';
import {
  noop,
  noopAsync
} from '../internal/noop.ts';
import { strictProxy } from '../internal/strict-proxy.ts';
import { Events } from './Events.ts';
import { iterateRefs } from './functions/iterateRefs.ts';
import { TFile as TFileClass } from './TFile.ts';

interface RelativePathParts {
  readonly folderPrefix: string;
  readonly rest: string;
}

/**
 * Mock of Obsidian's `MetadataCache`.
 *
 * It indexes Markdown files synchronously whenever the vault fires `create` or `modify`: the content is parsed by
 * the mock's own Markdown parser, the link graph is rebuilt for that file and `changed` is triggered. A created file
 * also resolves the links of other files that name it. The events that say so follow in one microtask, as they follow
 * later in Obsidian: `resolve` for each of those files, then `resolved`, and `finished` when a note was indexed. A file
 * that is not a note is recorded with no metadata, and triggers `resolve` only for the files that link to it.
 *
 * A renamed file takes its metadata and its outgoing links to the new path, and a deleted file drops them after
 * `deleted` is triggered. Both happen before any handler a test registers on the vault. The links of OTHER files that name
 * the renamed or deleted file are resolved again only after the event's handlers have run, as in Obsidian, so a handler
 * still finds who linked to the old path. That takes one microtask, so the graph is up to date once `await vault.rename(...)`
 * or `await vault.delete(...)` returns. It triggers `resolve` for each file resolved again, then `resolved`, and after a
 * delete `finished`.
 *
 * Because indexing is synchronous, the cache is clean except between a rename or a delete and the end of that microtask,
 * so {@link MetadataCache.onCleanCache} calls back at once. To hold it, the way a still-indexing Obsidian would, raise
 * {@link MetadataCache.inProgressTaskCount}; lower it again and trigger `finished` (or call
 * {@link MetadataCache.checkCleanCache}) to release the queued callbacks.
 */
export class MetadataCache extends Events {
  /**
   * The app the cache belongs to.
   */
  public app: App;

  /**
   * Mock-only: the parsed metadata of each indexed file, keyed by file path; what {@link MetadataCache.getCache}
   * and {@link MetadataCache.getFileCache} read.
   */
  public cache__ = new Map<string, CachedMetadataOriginal>();

  /**
   * The content hash, modification time and size recorded for each indexed file, keyed by file path.
   */
  public fileCache: Record<string, FileCacheEntry> = {};

  /**
   * Whether the initial load of the cache has finished. Obsidian starts it as `false` and sets it to `true` right
   * before it triggers `finished` for the first time. The mock has no initial load, so it is `true` from construction
   * and no `finished` is triggered for it. While it is `false`, a create or a modify triggers `changed` only, and nothing
   * triggers `finished`. To simulate a still-loading Obsidian, set it to `false`; to end the load, set it back to `true`
   * and trigger `finished`.
   */
  public initialized = true;

  /**
   * The number of indexing tasks in progress. The mock indexes synchronously, so it stays `0` unless a test raises it
   * to hold {@link MetadataCache.onCleanCache} callbacks, as a still-indexing Obsidian would.
   */
  public inProgressTaskCount = 0;

  /**
   * The parsed metadata keyed by content hash, so files with identical content share one entry.
   */
  public metadataCache: Record<string, CachedMetadataOriginal> = {};

  /**
   * The callbacks {@link MetadataCache.onCleanCache} queued while the cache was not clean, run in order by
   * {@link MetadataCache.checkCleanCache}.
   */
  public onCleanCacheCallbacks: (() => void)[] = [];

  /**
   * The resolved links: maps each source file path to the destination file paths it links to, with link counts.
   */
  public resolvedLinks: Record<string, Record<string, number>> = {};

  /**
   * The unresolved links: maps each source file path to the link paths that match no file, with link counts.
   */
  public unresolvedLinks: Record<string, Record<string, number>> = {};

  private readonly filesToResolve = new Set<TFile>();
  private readonly filesWithStaleLinks = new Set<TFile>();
  private isFinishedEventQueued = false;
  private isLinkGraphStale = false;
  private isResolvePassQueued = false;

  /**
   * Creates a metadata cache that follows a vault's files as they are created, modified, renamed or deleted. Use
   * {@link MetadataCache.create2__} from tests.
   *
   * @param app - The app the cache belongs to.
   * @param vault - The vault whose events keep the cache up to date.
   */
  protected constructor(app: App, vault: Vault) {
    super();
    this.app = app;
    vault.on('create', (...data: unknown[]) => {
      this.handleCreate(data[0]);
    });
    vault.on('modify', (...data: unknown[]) => {
      this.handleModify(data[0]);
    });
    vault.on('delete', (...data: unknown[]) => {
      this.handleDelete(data[0]);
    });
    vault.on('rename', (...data: unknown[]) => {
      this.handleRename(data[0], data[1] as string);
    });
    // Obsidian re-checks the queued clean-cache callbacks whenever indexing finishes or links resolve.
    this.on('finished', () => {
      this.checkCleanCache();
    });
    this.on('resolved', () => {
      this.checkCleanCache();
    });
    const self = strictProxy(this);
    self.constructor2__(app, vault);
    return self;
  }

  /**
   * Mock-only factory: creates a metadata cache, spyable via `vi.spyOn(MetadataCache, 'create2__')`. The subclass
   * variant of {@link Events.create__}.
   *
   * @param app - The app the cache belongs to.
   * @param vault - The vault to index.
   * @returns The new metadata cache.
   */
  public static create2__(app: App, vault: Vault): MetadataCache {
    return new MetadataCache(app, vault);
  }

  /**
   * Mock-only: views a value typed as Obsidian's `MetadataCache` as this mock.
   *
   * @param value - The value typed as the original `MetadataCache`.
   * @returns The same object, typed as the mock.
   */
  public static fromOriginalType2__(value: MetadataCacheOriginal): MetadataCache {
    return strictProxy(value, MetadataCache);
  }

  /**
   * Mock-only: views this mock as Obsidian's `MetadataCache` type.
   *
   * @returns The same object, typed as the original `MetadataCache`.
   */
  public asOriginalType2__(): MetadataCacheOriginal {
    return strictProxy<MetadataCacheOriginal>(this);
  }

  /**
   * Runs the queued {@link MetadataCache.onCleanCache} callbacks, first in first out, for as long as the cache stays
   * clean. As in Obsidian, a callback that throws is logged and the next one still runs.
   */
  public checkCleanCache(): void {
    while (this.onCleanCacheCallbacks.length > 0 && this.isCacheClean()) {
      const callback = this.onCleanCacheCallbacks.shift();
      try {
        callback?.();
      } catch (error) {
        console.error(error);
      }
    }
  }

  /**
   * Parses a file's raw bytes into metadata, the way Obsidian does when it indexes a file.
   *
   * @param arrayBuffer - The file's raw content.
   * @returns The parsed metadata.
   */
  public async computeMetadataAsync(arrayBuffer: ArrayBuffer): Promise<CachedMetadataOriginal> {
    await noopAsync();
    const content = new TextDecoder().decode(arrayBuffer);
    return parseMarkdownContent(content);
  }

  /**
   * Mock-only construction hook, called at the end of the constructor; a no-op meant for
   * `vi.spyOn(MetadataCache.prototype, 'constructor2__')`.
   *
   * @param _app - The app the cache was created with.
   * @param _vault - The vault the cache was created with.
   */
  public constructor2__(_app: App, _vault: Vault): void {
    noop();
  }

  /**
   * Generates the linktext for a file, following the vault's `newLinkFormat` setting as Obsidian does: the full path
   * for `absolute`, a path relative to the source note's folder for `relative`, and otherwise (Obsidian's default,
   * shortest) the file name when a link by that name resolves to exactly this file, or the full path when it does
   * not.
   *
   * @param file - The file to link to.
   * @param sourcePath - The path of the note the link is in.
   * @param omitMdExtension - Whether to drop the `.md` extension from a Markdown file's name or path; `true` by
   * default, as in Obsidian.
   * @returns The linktext.
   */
  public fileToLinktext(file: TFile, sourcePath: string, omitMdExtension = true): string {
    const shouldOmitExtension = omitMdExtension && file.extension === 'md';
    const path = shouldOmitExtension ? file.path.slice(0, -MD_EXTENSION_SUFFIX.length) : file.path;
    const newLinkFormat = this.app.vault.getConfig('newLinkFormat');

    if (newLinkFormat === 'absolute') {
      return path;
    }

    if (newLinkFormat === 'relative') {
      let prefix = '';
      let folder = getParentPath(sourcePath);
      while (folder !== '' && folder !== '/' && !path.startsWith(`${folder}/`)) {
        prefix = `../${prefix}`;
        folder = getParentPath(folder);
      }
      return prefix + (path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : path);
    }

    const name = shouldOmitExtension ? file.basename : file.name;
    const destinations = this.getLinkpathDest(stripSubpath(name), sourcePath);
    return destinations.length === 1 && destinations[0] === file ? name : path;
  }

  /**
   * Gets the cached metadata of a file by path.
   *
   * @param path - The file's vault path.
   * @returns The file's metadata, `{}` for a file that is not a note, or `null` when the vault has no such file or the
   * note has not been indexed.
   */
  public getCache(path: string): CachedMetadataOriginal | null {
    const cache = this.cache__.get(path);
    if (cache) {
      return cache;
    }
    return !isNotePath(path) && Object.hasOwn(this.fileCache, path) ? {} : null;
  }

  /**
   * Gets the cached metadata of a file.
   *
   * @param file - The file to look up.
   * @returns The file's metadata, as {@link MetadataCache.getCache} answers it for the file's path.
   */
  public getFileCache(file: TFile): CachedMetadataOriginal | null {
    return this.getCache(file.path);
  }

  /**
   * Gets the best-matching file for a linkpath: the first one {@link MetadataCache.getLinkpathDest} answers.
   *
   * @param linkpath - The path part of a link, without any `#` subpath.
   * @param sourcePath - The path of the note the link is in.
   * @returns The matching file, or `null` when none matches.
   */
  // eslint-disable-next-line unicorn/name-replacements -- `getFirstLinkpathDest` is Obsidian's own spelling; the mock has to answer to the name callers actually use.
  public getFirstLinkpathDest(linkpath: string, sourcePath: string): null | TFile {
    return this.getLinkpathDest(linkpath, sourcePath)[0] ?? null;
  }

  /**
   * Gets every file a linkpath can mean, the best match first. Ported from Obsidian, quirks included.
   *
   * - An empty linkpath, as in `[[#Heading]]`, means the source file itself.
   * - Files are looked up by their whole name, ignoring case: the linkpath's own name when it holds a dot, and the name plus
   *   `.md` when that finds none. So `[[note]]` never reaches `note.png`, and `[[x/v1.2]]` does not reach `x/v1.2.md`
   *   while another folder holds a file named `v1.2`.
   * - A linkpath that is a file's full path, or a `./` or `../` path that leads to one from the source's folder, answers
   *   that file alone. One that starts with `/` answers nothing else.
   * - Otherwise it answers the files whose path ends with the linkpath: first those whose path starts with the source's
   *   folder, then the others, the shorter paths first in both groups. For a `./` or `../` path it is the folder that path
   *   leads to.
   * - From a file outside the vault it answers nothing. Obsidian finds a file beside that one when it has loaded it, and the
   *   mock loads no such files.
   *
   * @param linkpath - The path part of a link, without any `#` subpath.
   * @param sourcePath - The path of the note the link is in.
   * @returns The matching files; empty when none matches.
   */
  // eslint-disable-next-line unicorn/name-replacements -- `getLinkpathDest` is Obsidian's own spelling; the mock has to answer to the name callers actually use.
  public getLinkpathDest(linkpath: string, sourcePath: string): TFile[] {
    const sourceFile = linkpath === '' ? this.app.vault.getFileByPath(sourcePath) : null;
    if (sourceFile) {
      return [sourceFile];
    }
    if (isExternalFilePath(sourcePath)) {
      return [];
    }

    let target = linkpath.toLowerCase();
    let candidates = getFileName(target).includes('.') ? this.getFilesNamed(getFileName(target)) : [];
    if (candidates.length === 0) {
      target += MD_EXTENSION_SUFFIX;
      candidates = this.getFilesNamed(getFileName(target));
    }

    let nearFolder = getParentPath(sourcePath).toLowerCase();
    if (target.startsWith('./') || target.startsWith('../')) {
      // As in Obsidian, the files near the source are then those of the folder the link leads to.
      const { folderPrefix, rest } = resolveRelativePath(target, nearFolder);
      nearFolder = folderPrefix;
      target = folderPrefix + rest;
    }
    if (target.startsWith('/')) {
      target = target.slice(1);
    }

    const exactMatch = candidates.find((file) => file.path.toLowerCase() === target);
    if (exactMatch) {
      return [exactMatch];
    }
    if (linkpath.startsWith('/')) {
      return [];
    }

    // Plain string tests, as in Obsidian: `b` is also the start of `bb/note.md`, and `ub/note.md` the end of `sub/note.md`.
    const matches = candidates
      .filter((file) => file.path.toLowerCase().endsWith(target))
      .sort((file1, file2) => file1.path.length - file2.path.length);
    const nearFiles = new Set(matches.filter((file) => file.path.toLowerCase().startsWith(nearFolder)));
    return [...nearFiles, ...matches.filter((file) => !nearFiles.has(file))];
  }

  /**
   * Checks whether no indexing task is in progress and, as in Obsidian, no links wait to be resolved again after a
   * rename or a delete. Right after a create or a modify it is `true`, unlike in Obsidian: the mock has already indexed the
   * file and resolved the links, and only the events are still to come.
   *
   * @returns Whether the cache is clean.
   */
  public isCacheClean(): boolean {
    return this.inProgressTaskCount === 0 && !this.isLinkGraphStale;
  }

  /**
   * Checks whether a file can be a link target at all — the per-file test Obsidian's own `getLinkSuggestions` walk
   * applies.
   *
   * As in Obsidian, it is a view-registry question rather than an extension list: a file is supported when the vault's
   * `showUnsupportedFiles` setting is on, or when its extension opens in a registered view type. The mock's registry
   * starts with only Obsidian's Markdown view, so out of the box only `md` answers `true`; register a view for an
   * extension (`Plugin.registerExtensions`, or `app.viewRegistry` directly) to make it supported, the way Obsidian's
   * canvas, image, PDF and media views do in the app.
   *
   * @param file - The file to check.
   * @returns Whether the file is supported.
   */
  public isSupportedFile(file: TFile): boolean {
    return Boolean(this.app.vault.getConfig('showUnsupportedFiles')) || this.app.viewRegistry.isExtensionRegistered(file.extension);
  }

  /**
   * Iterates the file's own outgoing references, stopping as soon as the callback answers `true`.
   *
   * Obsidian looks the file's extension up in `MetadataCache.linkUpdaters` first and hands the whole walk to that
   * updater when one is registered, reading the metadata cache only as a fallback. **The mock always takes that
   * fallback branch** — nothing here registers a link updater, and there is no registry to register one in — so a
   * `.canvas` file is walked through its cached metadata like any other. That is the only behavior available here,
   * not an omission waiting to be rediscovered.
   *
   * @param file - The file whose references to walk. An unindexed one yields nothing.
   * @param callback - Called with each reference — the file's frontmatter links first, then its body links, then
   * its embeds. Returning exactly `true` stops the walk, as {@link iterateRefs} does; any other value,
   * `undefined` included, continues it.
   */
  public iterateRefsForFile(file: TFile, callback: (reference: ReferenceOriginal) => MaybeReturn<boolean>): void {
    const cache = this.getFileCache(file);
    if (!cache) {
      return;
    }
    for (const references of [cache.frontmatterLinks, cache.links, cache.embeds]) {
      if (iterateRefs(references ?? [], callback)) {
        return;
      }
    }
  }

  /**
   * Calls back once the cache is clean: at once when it already is, which is the case unless a rename or a delete has
   * just happened or a test raised {@link MetadataCache.inProgressTaskCount}, and otherwise from
   * {@link MetadataCache.checkCleanCache}. This is what `@mnaoumov/obsidian-lib`'s `ensureMetadataCacheReady` awaits.
   *
   * @param onCleanCacheCallback - The callback to run when the cache is clean.
   */
  public onCleanCache(onCleanCacheCallback: () => void): void {
    if (this.isCacheClean()) {
      onCleanCacheCallback();
    } else {
      this.onCleanCacheCallbacks.push(onCleanCacheCallback);
    }
  }

  /**
   * Indexes a caller-supplied metadata cache for `path` as though Obsidian had just parsed the file,
   * overriding whatever the automatic parse produced.
   *
   * This runs the SAME bookkeeping the automatic index does — it writes `cache__`, refreshes
   * `fileCache` / `metadataCache` and the `resolvedLinks` / `unresolvedLinks` graph, and fires
   * `changed` as `(file, content, cache)`, the shape real Obsidian emits — so a consumer's handler
   * and a later `getCacheSafe` both see the override rather than a stale parse. `resolve`, `resolved` and `finished`
   * follow in one microtask, as after a modify.
   *
   * The file's own content is read from the vault and passed as the event's `data`; only the metadata
   * is overridden, never the bytes.
   *
   * @param path - The path of an EXISTING file to override the metadata of.
   * @param cache - The metadata to index for it.
   * @throws A `TypeError` if no file exists at `path` — there is no `file` to put on the event, and a
   * `changed` event without one is a shape no real Obsidian consumer is written against.
   */
  public setCache__(path: string, cache: CachedMetadataOriginal): void {
    const file = this.app.vault.getFileByPath(path);
    if (!file) {
      throw new TypeError(`setCache__ requires a file in the vault at "${path}"`);
    }
    this.applyCache(file, this.app.vault.readSync__(file), cache);
  }

  /**
   * Records `cache` as `file`'s metadata and brings every derived structure with it, the way Obsidian
   * does when it finishes indexing a file. The single owner of that bookkeeping — both the automatic
   * parse and the manual `setCache__` override go through here, so neither can drift from the other.
   *
   * @param file - The file being indexed.
   * @param content - The file's content, passed on as the `changed` event's `data`.
   * @param cache - The metadata to record.
   */
  private applyCache(file: TFile, content: string, cache: CachedMetadataOriginal): void {
    this.cache__.set(file.path, cache);
    const hash = hashContent(content);
    this.fileCache[file.path] = { hash, mtime: file.stat.mtime, size: file.stat.size };
    this.metadataCache[hash] = cache;
    this.updateLinks(file.path, cache);
    this.queueFinishedEvent();
    this.queueResolveEvents([file]);
    this.trigger('changed', file, content, cache);
  }

  /**
   * Gets the files with a link, resolved or not, whose target has one of the given file names. As in Obsidian, only the
   * name is compared, ignoring case and the folder, so the result can hold a file whose links come out the same.
   *
   * @param names - The file names, with their extensions.
   * @returns The files whose links have to be resolved again.
   */
  private getFilesLinkingTo(names: string[]): TFile[] {
    const fileNames = names.map((name) => name.toLowerCase());
    // A link that matches no file is recorded without its `.md`.
    const linkNames = fileNames.flatMap((name) => name.endsWith(MD_EXTENSION_SUFFIX) ? [name, name.slice(0, -MD_EXTENSION_SUFFIX.length)] : name);
    const sourcePaths = new Set([
      ...getSourcesLinkingTo(this.resolvedLinks, fileNames),
      ...getSourcesLinkingTo(this.unresolvedLinks, linkNames)
    ]);
    return [...sourcePaths].map((path) => this.app.vault.getFileByPath(path)).filter((file) => file !== null);
  }

  private getFilesNamed(lowerCaseName: string): TFile[] {
    return this.app.vault.getFiles().filter((candidate) => candidate.name.toLowerCase() === lowerCaseName);
  }

  private handleCreate(file: unknown): void {
    if (file instanceof TFileClass) {
      const linkingFiles = this.getFilesLinkingTo([file.name]);
      for (const linkingFile of linkingFiles) {
        this.resolveLinks(linkingFile);
      }
      this.queueResolveEvents(linkingFiles);
    }
    this.indexFile(file);
  }

  private handleDelete(file: unknown): void {
    if (!(file instanceof TFileClass)) {
      return;
    }
    // Obsidian triggers `deleted` first, so its handlers can still read the file's cache and links.
    this.trigger('deleted', file, this.getFileCache(file));
    this.cache__.delete(file.path);
    /* eslint-disable @typescript-eslint/no-dynamic-delete -- Obsidian's own shape: plain objects keyed by file path. */
    delete this.fileCache[file.path];
    delete this.resolvedLinks[file.path];
    delete this.unresolvedLinks[file.path];
    /* eslint-enable @typescript-eslint/no-dynamic-delete -- Restores the rule after the deletions. */
    this.queueFinishedEvent();
    this.queueLinkResolution([file.name]);
  }

  private handleModify(file: unknown): void {
    this.indexFile(file);
  }

  private handleRename(file: unknown, oldPath: string): void {
    if (!(file instanceof TFileClass)) {
      return;
    }
    moveKey(this.fileCache, oldPath, file.path);
    moveKey(this.resolvedLinks, oldPath, file.path);
    moveKey(this.unresolvedLinks, oldPath, file.path);

    const cache = this.cache__.get(oldPath);
    this.cache__.delete(oldPath);
    if (file.extension === 'md') {
      // Obsidian finds the metadata by content hash, so a note renamed to another extension and back has it again.
      const noteCache = cache ?? this.metadataCache[this.fileCache[file.path]?.hash ?? ''];
      if (noteCache) {
        this.cache__.set(file.path, noteCache);
      }
    } else if (cache && !isNotePath(oldPath)) {
      // Only `setCache__` or a direct write gives such a file metadata, so it stays with the file.
      this.cache__.set(file.path, cache);
    }
    this.queueLinkResolution([getFileName(oldPath), file.name]);
  }

  private indexFile(file: unknown): void {
    if (!(file instanceof TFileClass)) {
      return;
    }
    if (file.extension !== 'md') {
      // Obsidian keeps no hash for such a file, so a former note loses the metadata it had. What a test gave it stays.
      const hash = this.cache__.has(file.path) ? this.fileCache[file.path]?.hash ?? '' : '';
      this.fileCache[file.path] = { hash, mtime: file.stat.mtime, size: file.stat.size };
      return;
    }
    let content: string;
    try {
      content = this.app.vault.readSync__(file);
    } catch {
      // The file was removed before indexing; leave the cache untouched.
      return;
    }
    this.applyCache(file, content, parseMarkdownContent(content));
  }

  // Obsidian triggers `finished` once nothing is being indexed.
  private isIdle(): boolean {
    return this.initialized && this.inProgressTaskCount === 0;
  }

  private queueFinishedEvent(): void {
    this.isFinishedEventQueued ||= this.isIdle();
  }

  /**
   * Schedules the links that name a renamed or deleted file to be resolved again, in a microtask, so that every handler of
   * the vault event still sees the graph as it was, up to its first `await`. All events of one folder operation share one
   * pass.
   *
   * @param names - The file names the links may point to.
   */
  private queueLinkResolution(names: string[]): void {
    this.isLinkGraphStale = true;
    for (const file of this.getFilesLinkingTo(names)) {
      this.filesToResolve.add(file);
      this.filesWithStaleLinks.add(file);
    }
    this.queueResolvePass();
  }

  /**
   * Schedules the `resolve` events of files whose links are already up to date, and the `resolved` after them. There are
   * none while the initial load is simulated, when Obsidian does not watch the vault yet.
   *
   * @param files - The files whose links were resolved.
   */
  private queueResolveEvents(files: TFile[]): void {
    if (!this.initialized || files.length === 0) {
      return;
    }
    for (const file of files) {
      this.filesToResolve.add(file);
    }
    this.queueResolvePass();
  }

  private queueResolvePass(): void {
    if (this.isResolvePassQueued) {
      return;
    }
    this.isResolvePassQueued = true;
    // A promise rather than `queueMicrotask`, which Jest's fake timers replace.
    noopAsync().then(() => {
      this.runResolvePass();
    }).catch(console.error);
  }

  private resolveLinks(file: TFile): void {
    // There is no cache when the file was deleted since it was queued, or is a note that was never indexed.
    const cache = this.getFileCache(file);
    if (cache) {
      this.updateLinks(file.path, cache);
    }
  }

  private runResolvePass(): void {
    // A file that a `resolve` handler queues is visited in this same loop.
    for (const file of this.filesToResolve) {
      this.filesToResolve.delete(file);
      // The links of a created or modified file are up to date, and a test may have edited its graph entry since.
      if (this.filesWithStaleLinks.delete(file)) {
        try {
          this.resolveLinks(file);
        } catch (error) {
          // As in Obsidian, a failure is logged and the pass goes on.
          console.error(error);
        }
      }
      this.trigger('resolve', file);
    }
    // A test may have started to simulate a load since the event was queued.
    const shouldTriggerFinished = this.isFinishedEventQueued && this.isIdle();
    this.isFinishedEventQueued = false;
    this.isLinkGraphStale = false;
    this.isResolvePassQueued = false;
    this.trigger('resolved');
    if (shouldTriggerFinished) {
      this.trigger('finished');
    }
  }

  private updateLinks(sourcePath: string, cache: CachedMetadataOriginal): void {
    const resolved: Record<string, number> = {};
    const unresolved: Record<string, number> = {};
    const references = [...(cache.links ?? []), ...(cache.embeds ?? []), ...(cache.frontmatterLinks ?? [])];
    for (const reference of references) {
      const linkpath = stripSubpath(reference.link);
      const destination = this.getFirstLinkpathDest(linkpath, sourcePath);
      if (destination) {
        resolved[destination.path] = (resolved[destination.path] ?? 0) + 1;
      } else {
        const target = stripMdExtension(linkpath);
        unresolved[target] = (unresolved[target] ?? 0) + 1;
      }
    }
    this.resolvedLinks[sourcePath] = resolved;
    this.unresolvedLinks[sourcePath] = unresolved;
  }
}

const HASH_INITIAL = 5381;
const HASH_MULTIPLIER = 33;
const HASH_MODULUS = 2_147_483_647;
const HEX_RADIX = 16;
const MD_EXTENSION_SUFFIX = '.md';

// The last segment of a path.
function getFileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

// The folder part of a path, `''` for a root-level path.
function getParentPath(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

// The source paths in a link graph that have a target with one of the lower-cased names.
function getSourcesLinkingTo(graph: Record<string, Record<string, number>>, lowerCaseNames: string[]): string[] {
  return Object.entries(graph)
    .filter(([, targets]) => Object.keys(targets).some((target) => lowerCaseNames.includes(getFileName(target).toLowerCase())))
    .map(([sourcePath]) => sourcePath);
}

/**
 * Deterministic djb2-style hash of file content, used to key `metadataCache`.
 * Uses modular arithmetic (no bitwise ops) to stay within a safe integer.
 *
 * @param content - The file content to hash.
 * @returns The hash, as a hexadecimal string.
 */
function hashContent(content: string): string {
  let hash = HASH_INITIAL;
  for (let index = 0; index < content.length; index++) {
    // eslint-disable-next-line unicorn/prefer-code-point -- This hash has to stay stable and defined over UTF-16 code UNITS; `codePointAt` would both change every hash and return `undefined` mid-surrogate.
    hash = (hash * HASH_MULTIPLIER + content.charCodeAt(index)) % HASH_MODULUS;
  }
  return hash.toString(HEX_RADIX);
}

// Whether a path is a Markdown file's, in any case.
function isNotePath(path: string): boolean {
  return splitFileName(getFileName(path)).extension === 'md';
}

// Moves a record's entry to another key, when there is one.
function moveKey<T>(record: Record<string, T>, oldKey: string, newKey: string): void {
  if (!Object.hasOwn(record, oldKey)) {
    return;
  }
  record[newKey] = record[oldKey] as T;
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Obsidian's own shape: plain objects keyed by file path.
  delete record[oldKey];
}

// The folder a `./` or `../` path leads to, with its trailing slash, and the rest of the path. Going up from the root stays there.
function resolveRelativePath(path: string, sourceFolder: string): RelativePathParts {
  let folder = sourceFolder;
  let rest = path.startsWith('./') ? path.slice('./'.length) : path;
  while (rest.startsWith('../')) {
    rest = rest.slice('../'.length);
    folder = getParentPath(folder);
  }
  return { folderPrefix: folder === '' ? '' : `${folder}/`, rest };
}

// A linkpath without the `.md` of its file name, in any case.
function stripMdExtension(linkpath: string): string {
  return isNotePath(linkpath) ? linkpath.slice(0, -MD_EXTENSION_SUFFIX.length) : linkpath;
}

// A linkpath without its `#` subpath.
function stripSubpath(linkpath: string): string {
  const index = linkpath.indexOf('#');
  return index === -1 ? linkpath : linkpath.slice(0, index);
}
