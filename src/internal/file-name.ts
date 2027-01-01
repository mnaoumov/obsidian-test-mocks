/**
 * @file
 *
 * Splits a file name into its basename and extension, the way Obsidian does for every `TFile`.
 */

/**
 * The two parts of a file name.
 */
export interface FileNameParts {
  /**
   * The name without its extension, or the whole name when it has none.
   */
  readonly basename: string;

  /**
   * The extension in lower case, without the leading dot; empty when the name has none.
   */
  readonly extension: string;
}

/**
 * Splits a file name at its last dot. As in Obsidian, the extension is lower-cased, and a dot that starts or ends the name
 * is part of the basename, so `.gitignore` has no extension.
 *
 * @param name - The file name, without a folder.
 * @returns The basename and the extension.
 */
export function splitFileName(name: string): FileNameParts {
  const dotIndex = name.lastIndexOf('.');
  const hasExtension = dotIndex > 0 && dotIndex < name.length - 1;
  return hasExtension
    ? { basename: name.slice(0, dotIndex), extension: name.slice(dotIndex + 1).toLowerCase() }
    : { basename: name, extension: '' };
}
