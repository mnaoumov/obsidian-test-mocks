import type { MarkdownlintCli2ConfigurationSchema as MarkdownlintCli2ConfigSchema } from '@mnaoumov/typescript-dev-toolkit/linters/markdownlint-types/@types/markdownlint-cli2-config-schema';

import { noJudgingWordsRule } from '@mnaoumov/typescript-dev-toolkit/linters/markdownlint-rules/no-judging-words';
import relativeLinksRule from 'markdownlint-rule-relative-links';

export const config: MarkdownlintCli2ConfigSchema = {
  config: {
    'MD013': false,
    'MD024': {
      // eslint-disable-next-line camelcase -- That's how it is defined in the schema.
      siblings_only: true
    },
    'MD052': {
      // eslint-disable-next-line camelcase -- That's how it is defined in the schema.
      ignored_labels: [
        '!important',
        '!note',
        '!warning'
      ],
      // eslint-disable-next-line camelcase -- That's how it is defined in the schema.
      shortcut_syntax: true
    },
    'no-judging-words': {
      // CommonMark's own term for a line that continues a paragraph without its container's marker is a lazy continuation line.
      ignore: ['lazily', 'laziness', 'lazy']
    },
    'relative-links': true
  },
  customRules: [
    noJudgingWordsRule,
    relativeLinksRule
  ],
  globs: [
    '**/*.md'
  ],
  // The Astro + Starlight site under `docs/` follows Starlight's frontmatter-driven conventions
  // (title in frontmatter, no body H1) and holds generated API markdown; it is validated by its own
  // `astro build` and the link check that follows it, not by this repo's markdownlint.
  // `docs/agents/`, the topic files of `AGENTS.md`, is no part of the site and is linted here.
  ignores: [
    'node_modules/**',
    '.git/**',
    'dist/**',
    'docs/dist/**',
    'docs/public/**',
    'docs/src/**'
  ]
};
