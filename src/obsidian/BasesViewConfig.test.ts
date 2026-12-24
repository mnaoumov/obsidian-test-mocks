import type {
  BasesPropertyId,
  BasesSortConfig
} from 'obsidian';

import {
  describe,
  expect,
  it
} from 'vitest';

import type { BasesView } from './BasesView.ts';

import { strictProxy } from '../internal/strict-proxy.ts';
import { BasesViewConfig } from './BasesViewConfig.ts';
import { NullValue } from './NullValue.ts';

describe('BasesViewConfig', () => {
  it('should create an instance via create__', () => {
    const config = BasesViewConfig.create__('', '', 'test');
    expect(config).toBeInstanceOf(BasesViewConfig);
  });

  describe('asOriginalType__', () => {
    it('should return the same instance', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const original = config.asOriginalType__();
      expect(original).toBe(config);
    });
  });

  describe('fromOriginalType__', () => {
    it('should return the same instance typed as the mock type', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const mock = BasesViewConfig.fromOriginalType__(config.asOriginalType__());
      expect(mock).toBe(config);
    });
  });

  it('should store the name', () => {
    const config = BasesViewConfig.create__('', '', 'myView');
    expect(config.name).toBe('myView');
  });

  describe('get/set', () => {
    it('should return undefined for unset keys', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      expect(config.get('missing')).toBeUndefined();
    });

    it('should store and retrieve values', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      config.set('key', 'value');
      expect(config.get('key')).toBe('value');
    });
  });

  describe('getAsPropertyId', () => {
    it('should return string values as BasesPropertyId', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      config.set('groupBy', 'prop.status');
      expect(config.getAsPropertyId('groupBy')).toBe('prop.status');
    });

    it('should return null for non-string values', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const nonStringValue = { key: 'value' };
      config.set('count', nonStringValue);
      expect(config.getAsPropertyId('count')).toBeNull();
    });

    it('should return null for missing keys', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      expect(config.getAsPropertyId('missing')).toBeNull();
    });
  });

  describe('getDisplayName', () => {
    it('should return custom display name when set', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const propertyId = 'prop.status' as BasesPropertyId;

      config.setDisplayName__(propertyId, 'Status');
      expect(config.getDisplayName(propertyId)).toBe('Status');
    });

    it('should extract name after dot when no custom name', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      expect(config.getDisplayName('prop.status' as BasesPropertyId)).toBe('status');
    });

    it('should return full id when no dot', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      expect(config.getDisplayName('name' as BasesPropertyId)).toBe('name');
    });
  });

  describe('getEvaluatedFormula', () => {
    it('should return the NullValue singleton, as Obsidian does on every non-evaluating path', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const result = config.getEvaluatedFormula(strictProxy<BasesView>({}), 'formula');
      expect(result).toBe(NullValue.value.asOriginalType2__());
    });
  });

  describe('getOrder/setOrder', () => {
    it('should leave order unset and answer a new list holding only the file name', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      expect(config.order).toBeUndefined();
      expect(config.getOrder()).toEqual(['file.name']);
      config.getOrder().pop();
      expect(config.getOrder()).toEqual(['file.name']);
    });

    it('should return the set order', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const order = ['prop.a' as BasesPropertyId, 'prop.b' as BasesPropertyId];

      config.setOrder(order);
      expect(config.getOrder()).toEqual(order);
      expect(config.order).toBe(order);
    });
  });

  describe('getSort/setSort__', () => {
    it('should leave sort unset and answer an empty array', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      expect(config.sort).toBeUndefined();
      expect(config.getSort()).toEqual([]);
    });

    it('should return the set sort config', () => {
      const config = BasesViewConfig.create__('', '', 'test');
      const sort: BasesSortConfig[] = [{ direction: 'ASC', property: 'prop.a' as BasesPropertyId }];

      config.setSort__(sort);
      expect(config.getSort()).toEqual(sort);
      expect(config.sort).toBe(sort);
    });
  });
});
