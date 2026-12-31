/**
 * @file
 *
 * Reads a fenced code block out of one section of a Markdown document, so `check-quick-start.ts` runs the very text the
 * docs show instead of a copy that can drift from it.
 */

/**
 * Parameters for {@link extractCodeBlock}.
 */
export interface ExtractCodeBlockParams {
  /**
   * The text of the level-2 heading the block sits under.
   */
  readonly heading: string;

  /**
   * The language the block's opening fence names.
   */
  readonly language: string;

  /**
   * The full contents of the Markdown document.
   */
  readonly markdown: string;
}

const FENCE = '```';

/**
 * Extracts the first fenced code block of a language under a level-2 heading.
 *
 * @param params - The parameters for the function.
 * @returns The code between the fences, without a trailing line break.
 * @throws If the document has no such heading, or no closed block of that language before the next level-2 heading.
 */
export function extractCodeBlock(params: ExtractCodeBlockParams): string {
  const { heading, language, markdown } = params;
  let blockLanguage: null | string = null;
  let codeLines: string[] = [];
  let isUnderHeading = false;

  for (const line of markdown.split(/\r?\n/)) {
    if (blockLanguage === null) {
      if (line.startsWith(FENCE)) {
        blockLanguage = line.slice(FENCE.length);
        codeLines = [];
      } else if (line.startsWith('## ')) {
        isUnderHeading = line === `## ${heading}`;
      }
    } else if (line === FENCE) {
      if (isUnderHeading && blockLanguage === language) {
        return codeLines.join('\n');
      }
      blockLanguage = null;
    } else {
      codeLines.push(line);
    }
  }

  throw new Error(`Could not find a '${language}' code block under the '## ${heading}' heading.`);
}
