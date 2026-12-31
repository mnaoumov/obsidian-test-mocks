/**
 * @file
 *
 * Runs the documented runner configs in a clean project, the way a new user meets them.
 *
 * This package's own suite cannot see a broken quick start: its tests import only types from `obsidian`, so no runner ever
 * has to resolve that types-only package. So this packs the built package, installs the tarball next to the latest
 * runners in a temporary folder, and runs a plugin-shaped suite under each config read out of the docs.
 *
 * It needs `npm run build` first, since the tarball carries `dist`.
 */

import { wrapCliTask } from '@mnaoumov/typescript-dev-toolkit/cli-utils';
import { exec } from '@mnaoumov/typescript-dev-toolkit/exec';
import { execFromRoot } from '@mnaoumov/typescript-dev-toolkit/root';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import {
  dirname,
  join
} from 'node:path';

import { extractCodeBlock } from './helpers/markdown-code-block.ts';
import { parseNpmPackFilename } from './helpers/npm-pack.ts';

interface QuickStart {
  readonly command: string[];
  readonly configFileName: string;
  readonly docPath: string;
  readonly files: Record<string, string>;
  readonly heading: string;
  readonly language: string;
}

const TEST_RUNNER_GUIDE_PATH = 'docs/src/content/docs/guides/test-runner-setup.md';

const SOURCE_FOLDER_NAME = 'src';

const CLEAN_PROJECT_PACKAGES = ['obsidian', 'vitest', 'jest', 'jest-environment-jsdom', 'jsdom'];

const VITEST_FILES = {
  'src/override.test.ts': `import { apiVersion } from 'obsidian';
import { expect, it, vi } from 'vitest';

vi.mock('obsidian', async (importOriginal) => ({
  ...(await importOriginal<typeof import('obsidian')>()),
  apiVersion: '1.8.0'
}));

it('overrides one export of the mocks', () => {
  expect(apiVersion).toBe('1.8.0');
});
`,
  'src/plugin.test.ts': `import { App } from 'obsidian-test-mocks/obsidian';
import { expect, it } from 'vitest';

import { isFile } from './plugin.ts';

it('hands the mocks to code that imports obsidian', () => {
  const app = App.createConfigured__({ files: { 'note.md': '' } });
  expect(isFile(app.vault.getFileByPath('note.md'))).toBe(true);
});
`,
  'src/plugin.ts': `import { TFile } from 'obsidian';

export function isFile(value: unknown): boolean {
  return value instanceof TFile;
}
`
};

const JEST_FILES = {
  'src/plugin.cjs': `const { TFile } = require('obsidian');

exports.isFile = (value) => value instanceof TFile;
`,
  'src/plugin.test.cjs': `const { App } = require('obsidian-test-mocks/obsidian');

const { isFile } = require('./plugin.cjs');

it('hands the mocks to code that requires obsidian', () => {
  const app = App.createConfigured__({ files: { 'note.md': '' } });
  expect(isFile(app.vault.getFileByPath('note.md'))).toBe(true);
});
`
};

const QUICK_STARTS: readonly QuickStart[] = [
  {
    command: ['npx', 'vitest', 'run'],
    configFileName: 'vitest.config.ts',
    docPath: 'README.md',
    files: VITEST_FILES,
    heading: 'Quick start',
    language: 'typescript'
  },
  {
    command: ['npx', 'vitest', 'run'],
    configFileName: 'vitest.config.ts',
    docPath: TEST_RUNNER_GUIDE_PATH,
    files: VITEST_FILES,
    heading: 'Vitest',
    language: 'typescript'
  },
  {
    command: ['npx', 'jest'],
    configFileName: 'jest.config.cjs',
    docPath: TEST_RUNNER_GUIDE_PATH,
    files: JEST_FILES,
    heading: 'Jest',
    language: 'javascript'
  }
];

async function installPackage(projectFolder: string): Promise<void> {
  const packOutput = await execFromRoot(['npm', 'pack', '--json', '--ignore-scripts', '--pack-destination', projectFolder], { isQuiet: true });
  await writeFiles(projectFolder, { 'package.json': '{ "private": true, "type": "module" }\n' });
  await exec(['npm', 'install', '--save-dev', `./${parseNpmPackFilename(packOutput)}`, ...CLEAN_PROJECT_PACKAGES], { cwd: projectFolder });
}

async function runQuickStart(projectFolder: string, quickStart: QuickStart): Promise<void> {
  const config = extractCodeBlock({
    heading: quickStart.heading,
    language: quickStart.language,
    markdown: await readFile(quickStart.docPath, 'utf-8')
  });
  // The runner's root has to be the folder that holds `node_modules`, as in a real project, so the suites take turns in it.
  await rm(join(projectFolder, SOURCE_FOLDER_NAME), { force: true, recursive: true });
  await writeFiles(projectFolder, { ...quickStart.files, [quickStart.configFileName]: `${config}\n` });

  try {
    await exec(quickStart.command, { cwd: projectFolder });
  } catch (error) {
    throw new Error(`The config under '## ${quickStart.heading}' in ${quickStart.docPath} does not work in a clean project.`, { cause: error });
  }
}

async function writeFiles(folder: string, files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    const fullPath = join(folder, path);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, content);
  }
}

await wrapCliTask(async () => {
  const projectFolder = await realpath(await mkdtemp(join(tmpdir(), 'otm-quick-start-')));
  try {
    await installPackage(projectFolder);
    for (const quickStart of QUICK_STARTS) {
      await runQuickStart(projectFolder, quickStart);
    }
  } finally {
    await rm(projectFolder, { force: true, recursive: true });
  }
});
