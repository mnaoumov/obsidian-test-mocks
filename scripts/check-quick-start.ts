/**
 * @file
 *
 * Runs the documented runner configs in a clean project, the way a new user meets them.
 *
 * This package's own suite cannot see a broken quick start: its Vitest tests import only types from `obsidian`, and
 * its Jest tests run under a config of their own. So this packs the built package, installs the tarball next to the latest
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

interface DocCodeBlock {
  readonly docPath: string;
  readonly heading: string;
  readonly language: string;
}

interface QuickStart {
  readonly command: string[];
  readonly config: DocCodeBlock;
  readonly configFileName: string;
  readonly docTests: Record<string, DocCodeBlock>;
  readonly files: Record<string, string>;
}

const TEST_RUNNER_GUIDE_PATH = 'docs/src/content/docs/guides/test-runner-setup.md';

const SOURCE_FOLDER_NAME = 'src';

const CLEAN_PROJECT_PACKAGES = ['obsidian', 'vitest', 'jest', 'jest-environment-jsdom', 'jsdom'];

const VITEST_DOC_TESTS = {
  'src/override.test.ts': {
    docPath: 'docs/src/content/docs/guides/importing-mocks.md',
    heading: 'Overriding exported variables',
    language: 'typescript'
  }
};

const VITEST_FILES = {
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
    config: { docPath: 'README.md', heading: 'Quick start', language: 'typescript' },
    configFileName: 'vitest.config.ts',
    docTests: VITEST_DOC_TESTS,
    files: VITEST_FILES
  },
  {
    command: ['npx', 'vitest', 'run'],
    config: { docPath: TEST_RUNNER_GUIDE_PATH, heading: 'Vitest', language: 'typescript' },
    configFileName: 'vitest.config.ts',
    docTests: VITEST_DOC_TESTS,
    files: VITEST_FILES
  },
  {
    command: ['npx', 'jest'],
    config: { docPath: TEST_RUNNER_GUIDE_PATH, heading: 'Jest', language: 'javascript' },
    configFileName: 'jest.config.cjs',
    docTests: {},
    files: JEST_FILES
  }
];

async function installPackage(projectFolder: string): Promise<void> {
  const packOutput = await execFromRoot(['npm', 'pack', '--json', '--ignore-scripts', '--pack-destination', projectFolder], { isQuiet: true });
  await writeFiles(projectFolder, { 'package.json': '{ "private": true, "type": "module" }\n' });
  await exec(['npm', 'install', '--save-dev', `./${parseNpmPackFilename(packOutput)}`, ...CLEAN_PROJECT_PACKAGES], { cwd: projectFolder });
}

async function readDocCodeBlock(block: DocCodeBlock): Promise<string> {
  const { docPath, heading, language } = block;
  return `${extractCodeBlock({ heading, language, markdown: await readFile(docPath, 'utf-8') })}\n`;
}

async function runQuickStart(projectFolder: string, quickStart: QuickStart): Promise<void> {
  const { command, config, configFileName, docTests, files } = quickStart;
  // The runner's root has to be the folder that holds `node_modules`, as in a real project, so the suites take turns in it.
  await rm(join(projectFolder, SOURCE_FOLDER_NAME), { force: true, recursive: true });
  await writeFiles(projectFolder, { ...files, [configFileName]: await readDocCodeBlock(config) });
  for (const [path, block] of Object.entries(docTests)) {
    await writeFiles(projectFolder, { [path]: await readDocCodeBlock(block) });
  }

  try {
    await exec(command, { cwd: projectFolder });
  } catch (error) {
    throw new Error(`The config under '## ${config.heading}' in ${config.docPath} does not work in a clean project.`, { cause: error });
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
