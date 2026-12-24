import type { ProgressBarComponent as ProgressBarComponentOriginal } from 'obsidian';

import {
  describe,
  expect,
  it
} from 'vitest';

import { ProgressBarComponent } from './ProgressBarComponent.ts';

const TEST_VALUE = 42;
const TEST_VALUE_75 = 75;

describe('ProgressBarComponent', () => {
  it('should create an instance via create__', () => {
    const comp = ProgressBarComponent.create__(createDiv());
    expect(comp).toBeInstanceOf(ProgressBarComponent);
  });

  describe('getValue', () => {
    it('should be unset until a value is set', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      expect(comp.value).toBeUndefined();
      expect(comp.getValue()).toBeUndefined();
    });
  });

  describe('setValue', () => {
    it('should set and get value', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      comp.setValue(TEST_VALUE);
      expect(comp.getValue()).toBe(TEST_VALUE);
      expect(comp.value).toBe(TEST_VALUE);
    });

    it.each([
      [-1, 0],
      [101, 100]
    ])('should clamp %d to %d', (value, expected) => {
      const comp = ProgressBarComponent.create__(createDiv());
      comp.setValue(value);
      expect(comp.value).toBe(expected);
      expect(comp.progressBar.style.width).toBe(`${String(expected)}%`);
    });

    it('should update progressBar style width', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      comp.setValue(TEST_VALUE_75);
      expect(comp.progressBar.style.width).toBe(`${String(TEST_VALUE_75)}%`);
    });

    it('should update progressBar dataset value', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      comp.setValue(TEST_VALUE);
      expect(comp.progressBar.dataset['value']).toBe(String(TEST_VALUE));
    });

    it('should return this for chaining', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      expect(comp.setValue(TEST_VALUE)).toBe(comp);
    });
  });

  describe('asOriginalType3__', () => {
    it('should return the same instance typed as the original', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      const original: ProgressBarComponentOriginal = comp.asOriginalType3__();
      expect(original).toBe(comp);
    });
  });

  describe('fromOriginalType3__', () => {
    it('should return the same instance typed as the mock type', () => {
      const comp = ProgressBarComponent.create__(createDiv());
      const mock = ProgressBarComponent.fromOriginalType3__(comp.asOriginalType3__());
      expect(mock).toBe(comp);
    });
  });
});
