/**
 * @file
 *
 * Installs and removes the `constructorWin` member Obsidian adds to `Event.prototype`.
 */

const EVENT_MEMBER_NAMES = ['constructorWin'];

/**
 * Defines `constructorWin` on `Event.prototype` as the global window, as Obsidian 1.16.0's `enhance.js` does with
 * `Event.prototype.constructorWin = window`. Obsidian's `instanceof` patch reads it to recognize an event created in
 * a pop-out window; the mock has a single window, so every event answers the global one.
 */
export function setupEventPrototype(): void {
  Object.defineProperties(Event.prototype, {
    constructorWin: {
      configurable: true,
      enumerable: false,
      value: window,
      writable: true
    }
  });
}

/**
 * Deletes the members {@link setupEventPrototype} defined.
 */
export function teardownEventPrototype(): void {
  for (const name of EVENT_MEMBER_NAMES) {
    Reflect.deleteProperty(Event.prototype, name);
  }
}
