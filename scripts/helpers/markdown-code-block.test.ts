/**
 * @file
 *
 * Tests for `extractCodeBlock`.
 */

import dedent from 'dedent';
import {
  describe,
  expect,
  it
} from 'vitest';

import { extractCodeBlock } from './markdown-code-block.ts';

const LANGUAGE = 'typescript';

const MARKDOWN = dedent`
  # Title

  \`\`\`typescript
  ## Usage
  const beforeHeading = 1;
  \`\`\`

  ## Empty

  \`\`\`bash
  npm install
  \`\`\`

  ## Usage

  \`\`\`bash
  npm install
  \`\`\`

  \`\`\`typescript
  const first = 1;

  ## not a heading
  \`\`\`

  \`\`\`typescript
  const second = 2;
  \`\`\`

  ## Unclosed

  \`\`\`typescript
  const third = 3;
`;

const USAGE_CODE = 'const first = 1;\n\n## not a heading';

describe('extractCodeBlock', () => {
  it('reads the first block of the language under the heading, a heading-like line inside it included', () => {
    expect(extractCodeBlock({ heading: 'Usage', language: LANGUAGE, markdown: MARKDOWN })).toBe(USAGE_CODE);
  });

  it('reads a CRLF document', () => {
    expect(extractCodeBlock({ heading: 'Usage', language: LANGUAGE, markdown: MARKDOWN.replaceAll('\n', '\r\n') })).toBe(USAGE_CODE);
  });

  it.each([
    ['is missing', 'Missing'],
    ['has no block of the language before the next heading', 'Empty'],
    ['has a block that never closes', 'Unclosed']
  ])('throws naming the heading when it %s', (_description, heading) => {
    expect(() => extractCodeBlock({ heading, language: LANGUAGE, markdown: MARKDOWN })).toThrow(`'## ${heading}'`);
  });
});
