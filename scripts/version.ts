import type { ReleaseType } from 'semver';
import type {
  PackageJson,
  Promisable,
  UndefinedOnPartialDeep
} from 'type-fest';

import { renderGroupedChangelogSection } from '@mnaoumov/typescript-dev-toolkit/changelog-grouping';
import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import { getPackageManagerRunCommand } from '@mnaoumov/typescript-dev-toolkit/package-manager';
import {
  execFromRoot,
  getRootFolder
} from '@mnaoumov/typescript-dev-toolkit/root';
import { toChangelogCommitEntry } from '@mnaoumov/typescript-dev-toolkit/version';
import { toPosixPath } from '@mnaoumov/typescript-lib/path';
import { existsSync } from 'node:fs';
import {
  readFile,
  writeFile
} from 'node:fs/promises';
import {
  join,
  resolve as resolvePosix
} from 'node:path/posix';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import {
  inc,
  prerelease
} from 'semver';

import {
  assertNonNullable,
  ensureNonNullable
} from '../src/internal/type-guards.ts';
import { extractChangelogSection } from './helpers/changelog-section.ts';
import { parseNpmPackFilename } from './helpers/npm-pack.ts';

interface ParsedArguments {
  readonly shouldEditChangelog: boolean;
  readonly versionUpdateType: string;
}

const DEFAULT_PREID = 'beta';

/**
 * Skips the interactive changelog review, so a release can run unattended.
 *
 * `updateChangelog` otherwise opens the changelog in an editor and waits for it to close, which no
 * scripted release can satisfy. Named after the flag the `@mnaoumov/typescript-dev-toolkit/version` release takes.
 */
const NO_CHANGELOG_EDITING_FLAG = '--no-changelog-editing';

const VersionUpdateType = {
  Invalid: 'invalid',
  Major: 'major',
  Manual: 'manual',
  Minor: 'minor',
  Patch: 'patch',
  PreMajor: 'premajor',
  PreMinor: 'preminor',
  PrePatch: 'prepatch',
  PreRelease: 'prerelease'
} as const;

type VersionUpdateType = (typeof VersionUpdateType)[keyof typeof VersionUpdateType];

async function addGitTag(newVersion: string): Promise<void> {
  await execFromRoot(`git tag -a ${newVersion} -m ${newVersion} --force`, { isQuiet: true });
}

async function addUpdatedFilesToGit(newVersion: string): Promise<void> {
  await execFromRoot(['git', 'add', '--all'], { isQuiet: true });
  await execFromRoot(['git', 'commit', '-m', `chore: release ${newVersion}`, '--allow-empty'], { isQuiet: true });
}

async function assertGitHubCliInstalled(): Promise<void> {
  try {
    await execFromRoot('gh --version', { isQuiet: true });
  } catch {
    throw new Error('GitHub CLI is not installed. Please install it from https://cli.github.com/');
  }
}

async function assertGitInstalled(): Promise<void> {
  try {
    await execFromRoot('git --version', { isQuiet: true });
  } catch {
    throw new Error('Git is not installed. Please install it from https://git-scm.com/');
  }
}

async function assertGitRepoClean(): Promise<void> {
  try {
    const stdout = await execFromRoot('git status --porcelain --untracked-files=all', { isQuiet: true });
    if (stdout) {
      throw new Error();
    }
  } catch {
    throw new Error('Git repository is not clean. Please commit or stash your changes before releasing a new version.');
  }
}

async function getNewVersion(versionUpdateType: string): Promise<string> {
  const versionType = getVersionUpdateType(versionUpdateType);
  if (versionType === VersionUpdateType.Manual) {
    return versionUpdateType;
  }

  const packageJson = await readPackageJson();
  const currentVersion = packageJson.version ?? '';

  const releaseType = versionType as ReleaseType;
  const isPreReleaseType = releaseType.startsWith('pre');
  const newVersion = isPreReleaseType
    ? inc(currentVersion, releaseType, DEFAULT_PREID)
    : inc(currentVersion, releaseType);
  assertNonNullable(newVersion, `Failed to increment version from '${currentVersion}' with type '${versionType}'`);

  return newVersion;
}

async function getReleaseNotes(newVersion: string): Promise<string> {
  const changelogPath = resolvePathFromRootSafe('CHANGELOG.md');
  const content = await readFile(changelogPath, 'utf-8');
  // Read up to the next `## ` heading by line: a grouped section carries `### ` subheadings, which a
  // `\n\n##` pattern would stop at.
  const section = extractChangelogSection(content, newVersion);
  let releaseNotes = section ? `${section}\n\n` : '';

  const tagOutput = await execFromRoot('git tag --sort=-creatordate', { isQuiet: true });
  const tags = tagOutput.split(/\r?\n/);
  const previousVersion = tags[1];

  const repoUrl = await execFromRoot('gh repo view --json url -q .url', { isQuiet: true });

  const changesUrl = previousVersion ? `${repoUrl}/compare/${previousVersion}...${newVersion}` : `${repoUrl}/commits/${newVersion}`;

  releaseNotes += `**Full Changelog**: ${changesUrl}`;
  return releaseNotes;
}

function getVersionUpdateType(versionUpdateType: string): VersionUpdateType {
  const versionUpdateTypeEnum = Object.values(VersionUpdateType).find((value) => value === versionUpdateType);
  switch (versionUpdateTypeEnum) {
    case VersionUpdateType.Major:
    case VersionUpdateType.Minor:
    case VersionUpdateType.Patch:
    case VersionUpdateType.PreMajor:
    case VersionUpdateType.PreMinor:
    case VersionUpdateType.PrePatch:
    case VersionUpdateType.PreRelease: {
      return versionUpdateTypeEnum;
    }

    default: {
      return /^\d+\.\d+\.\d+(?:-[\w\d.-]+)?$/.test(versionUpdateType) ? VersionUpdateType.Manual : VersionUpdateType.Invalid;
    }
  }
}

async function gitPush(): Promise<void> {
  await execFromRoot('git push --follow-tags --force', { isQuiet: true });
}

function isPreRelease(version: string): boolean {
  return prerelease(version) !== null;
}

async function main(): Promise<void> {
  const [, , ...$arguments] = process.argv;
  const {
    shouldEditChangelog,
    versionUpdateType
  } = parseArguments($arguments);
  await updateVersion(versionUpdateType, { shouldEditChangelog });
}

function parseArguments($arguments: readonly string[]): ParsedArguments {
  return {
    shouldEditChangelog: !$arguments.includes(NO_CHANGELOG_EDITING_FLAG),
    versionUpdateType: $arguments.find((argument) => argument !== NO_CHANGELOG_EDITING_FLAG) ?? ''
  };
}

async function publishGitHubRelease(newVersion: string): Promise<void> {
  const resultOutput = await execFromRoot(['npm', 'pack', '--pack-destination', 'dist', '--json'], { isQuiet: true });
  let filePaths = [
    join('dist', parseNpmPackFilename(resultOutput))
  ];

  filePaths = filePaths.filter((filePath) => existsSync(resolvePathFromRootSafe(filePath)));

  await execFromRoot([
    'gh',
    'release',
    'create',
    newVersion,
    ...filePaths,
    '--title',
    `v${newVersion}`,
    ...(isPreRelease(newVersion) ? ['--prerelease'] : []),
    '--notes-file',
    '-'
  ], {
    isQuiet: true,
    stdin: await getReleaseNotes(newVersion)
  });
}

async function updateChangelog(newVersion: string, options: UpdateChangelogOptions = {}): Promise<void> {
  const HEADER_LINES_COUNT = 2;
  const changelogPath = resolvePathFromRootSafe('CHANGELOG.md');
  let previousChangelogLines: string[];
  if (existsSync(changelogPath)) {
    const content = await readFile(changelogPath, 'utf-8');
    previousChangelogLines = content.split('\n').slice(HEADER_LINES_COUNT);
    if (previousChangelogLines.at(-1) === '') {
      previousChangelogLines.pop();
    }
  } else {
    previousChangelogLines = [];
  }

  const lastTag = (previousChangelogLines[0] ?? '').replaceAll('## ', '');
  const commitRange = lastTag ? `${lastTag}..HEAD` : 'HEAD';
  const commitMessagesString = await execFromRoot(`git log ${commitRange} --format=%B --first-parent -z`, { isQuiet: true });
  const commitMessages = commitMessagesString.split('\0').filter(Boolean);

  // The toolkit's grouped layout, the same one `@mnaoumov/typescript-dev-toolkit/version` writes for other
  // repos: a summary line, the entries sorted under `### New` / `### Fixed` / ..., maintenance commits counted.
  let newChangeLog = `# CHANGELOG\n\n## ${newVersion}\n\n`;
  newChangeLog += `${renderGroupedChangelogSection(commitMessages.map((message) => toChangelogCommitEntry(message)))}\n`;

  if (previousChangelogLines.length > 0) {
    newChangeLog += '\n';
    for (const line of previousChangelogLines) {
      newChangeLog += `${line}\n`;
    }
  }

  await writeFile(changelogPath, newChangeLog, 'utf-8');

  // The generated entry is already grouped from the commit messages; the review below is an opportunity to reword it,
  // not a required step, so an unattended release can decline it.
  if (!(options.shouldEditChangelog ?? true)) {
    return;
  }

  const codeVersion = await execFromRoot('code --version', {
    isQuiet: true,
    shouldIgnoreExitCode: true
  });

  if (codeVersion) {
    console.log('Please update the CHANGELOG.md file. Close Visual Studio Code when you are done...');
    await execFromRoot(['code', '-w', changelogPath], {
      isQuiet: true,
      shouldIgnoreExitCode: true
    });
  } else {
    console.log('Could not find Visual Studio Code in your PATH. Using console mode instead.');
    await createInterface(process.stdin, process.stdout).question(
      'Please update the CHANGELOG.md file. Press Enter when you are done...'
    );
  }
}

async function updateVersion(versionUpdateType: string | undefined, options: UpdateVersionOptions): Promise<void> {
  if (!versionUpdateType) {
    const npmOldVersion = process.env['npm_old_version'];
    const npmNewVersion = process.env['npm_new_version'];

    if (npmOldVersion && npmNewVersion) {
      await updateVersionInFiles(npmOldVersion);
      await updateVersion(npmNewVersion, options);
      return;
    }

    throw new Error('No version update type provided');
  }

  validate(versionUpdateType);
  await assertGitInstalled();
  await assertGitRepoClean();
  await assertGitHubCliInstalled();
  await npmRun('check:dependencies');
  await npmRun('format:check');
  await npmRun('spellcheck');
  await npmRun('lint:md');
  await npmRun('build');
  await npmRun('check:quick-start');
  await npmRun('lint');
  await npmRun('test:coverage');

  const newVersion = await getNewVersion(versionUpdateType);
  await updateVersionInFiles(newVersion);
  await updateChangelog(newVersion, options);
  await addUpdatedFilesToGit(newVersion);
  await addGitTag(newVersion);
  await gitPush();
  await publishGitHubRelease(newVersion);
  /*
   * Publishing to npm is NOT done here: the `publish-npm.yml` workflow picks the release up and publishes
   * the tarball attached to it through npm trusted publishing (OIDC), which only authenticates from CI.
   */
}

async function updateVersionInFiles(newVersion: string): Promise<void> {
  await editPackageJson((packageJson) => {
    packageJson.version = newVersion;
  });

  await editPackageLockJson(update, { shouldSkipIfMissing: true });
  await editNpmShrinkWrapJson(update, { shouldSkipIfMissing: true });

  function update(packageLockJson: PackageLockJson): void {
    packageLockJson.version = newVersion;
    const defaultPackage = packageLockJson.packages?.[''];
    if (defaultPackage) {
      defaultPackage.version = newVersion;
    }
  }
}

function validate(versionUpdateType: string): void {
  if (getVersionUpdateType(versionUpdateType) === VersionUpdateType.Invalid) {
    throw new Error(
      'Invalid version update type. Please use \'major\', \'minor\', \'patch\', \'premajor\', \'preminor\', \'prepatch\', \'prerelease\', or \'x.y.z[-suffix]\' format.'
    );
  }
}

await wrapCliTask(main);

interface EditJsonOptions {
  readonly shouldSkipIfMissing?: boolean;
}

interface EditPackageJsonOptions {
  readonly cwd?: string;
  readonly shouldSkipIfMissing?: boolean;
}

interface PackageLockJson extends Partial<PackageJson> {
  readonly packages?: Record<string, PackageJson>;
}

interface UpdateChangelogOptions {
  readonly shouldEditChangelog?: boolean;
}

interface UpdateVersionOptions {
  readonly shouldEditChangelog?: boolean;
}

export function resolve(...pathSegments: string[]): string {
  const WINDOWS_POSIX_LIKE_PATH_REG_EXP = /[a-zA-Z]:\/[^:]*$/;
  let path = resolvePosix(...pathSegments);
  path = toPosixPath(path);
  const match = WINDOWS_POSIX_LIKE_PATH_REG_EXP.exec(path);
  return match?.[0] ?? path;
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- It makes `editFn` strongly typed.
async function editJson<T>(
  path: string,
  editFunction: (data: T) => Promisable<void>,
  options: EditJsonOptions = {}
): Promise<void> {
  const {
    shouldSkipIfMissing
  } = options;
  if (shouldSkipIfMissing && !existsSync(path)) {
    return;
  }
  const data = await readJson<T>(path);
  await editFunction(data);
  await writeJson(path, data);
}

async function editNpmShrinkWrapJson(
  editFunction: (packageLockJson: PackageLockJson) => Promisable<void>,
  options: EditPackageJsonOptions = {}
): Promise<void> {
  const {
    cwd,
    shouldSkipIfMissing
  } = options;
  await editJson<PackageJson>(getNpmShrinkWrapJsonPath(cwd), editFunction, normalizeOptionalProperties<EditJsonOptions>({ shouldSkipIfMissing }));
}

async function editPackageJson(
  editFunction: (packageJson: PackageJson) => Promisable<void>,
  options: EditPackageJsonOptions = {}
): Promise<void> {
  const {
    cwd,
    shouldSkipIfMissing
  } = options;
  await editJson<PackageJson>(getPackageJsonPath(cwd), editFunction, normalizeOptionalProperties<EditJsonOptions>({ shouldSkipIfMissing }));
}

async function editPackageLockJson(
  editFunction: (packageLockJson: PackageLockJson) => Promisable<void>,
  options: EditPackageJsonOptions = {}
): Promise<void> {
  const {
    cwd,
    shouldSkipIfMissing
  } = options;
  await editJson<PackageJson>(getPackageLockJsonPath(cwd), editFunction, normalizeOptionalProperties<EditJsonOptions>({ shouldSkipIfMissing }));
}

function getNpmShrinkWrapJsonPath(cwd?: string): string {
  return ensureNonNullable(resolvePathFromRoot('npm-shrinkwrap.json', cwd), 'Could not determine the npm-shrinkwrap.json path');
}

function getPackageJsonPath(cwd?: string): string {
  return ensureNonNullable(resolvePathFromRoot('package.json', cwd), 'Could not determine the package.json path');
}

function getPackageLockJsonPath(cwd?: string): string {
  return ensureNonNullable(resolvePathFromRoot('package-lock.json', cwd), 'Could not determine the package-lock.json path');
}

function normalizeOptionalProperties<T>($object: UndefinedOnPartialDeep<T>): T {
  return $object as T;
}

async function npmRun(command: string): Promise<void> {
  await execFromRoot([...getPackageManagerRunCommand(), command]);
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf-8')) as T;
}

async function readPackageJson(cwd?: string): Promise<PackageJson> {
  return await readJson<PackageJson>(getPackageJsonPath(cwd));
}

function resolvePathFromRoot(path: string, cwd?: string): null | string {
  const rootFolder = getRootFolder(cwd);
  return rootFolder ? resolve(rootFolder, path) : null;
}

function resolvePathFromRootSafe(path: string): string {
  return resolvePathFromRoot(path) ?? path;
}

async function writeJson(path: string, data: unknown): Promise<void> {
  const JSON_INDENT = 2;
  await writeFile(path, `${ensureNonNullable(JSON.stringify(data, null, JSON_INDENT))}\n`);
}
