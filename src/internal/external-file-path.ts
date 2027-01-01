/**
 * @file
 *
 * The path prefix of a file outside the vault, and the test for it.
 */

/**
 * What Obsidian starts the path of a file outside the vault with.
 */
export const EXTERNAL_FILE_PATH_PREFIX = 'file:';

/**
 * Checks whether a path names a file outside the vault.
 *
 * @param path - The path to check.
 * @returns Whether the path starts with {@link EXTERNAL_FILE_PATH_PREFIX}.
 */
export function isExternalFilePath(path: string): boolean {
  return path.startsWith(EXTERNAL_FILE_PATH_PREFIX);
}
