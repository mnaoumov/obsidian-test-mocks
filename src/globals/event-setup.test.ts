import {
  describe,
  expect,
  it
} from 'vitest';

import {
  setupEventPrototype,
  teardownEventPrototype
} from './event-setup.ts';

describe('Event.prototype', () => {
  it('should expose constructorWin as the global window', () => {
    const $event = new Event('test');
    expect(typeof $event.constructorWin).not.toBe('function');
    expect($event.constructorWin).toBe(window);
  });

  it('should expose constructorWin on UI events too', () => {
    expect(new MouseEvent('click').constructorWin).toBe(window);
  });

  describe('teardownEventPrototype', () => {
    it('should remove the members, and setup should restore them', () => {
      teardownEventPrototype();
      expect('constructorWin' in Event.prototype).toBe(false);
      setupEventPrototype();
      expect('constructorWin' in Event.prototype).toBe(true);
    });
  });
});
