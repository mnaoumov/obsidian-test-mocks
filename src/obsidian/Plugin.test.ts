import type {
  BasesViewRegistration as BasesViewRegistrationOriginal,
  EditorSuggest as EditorSuggestOriginal,
  MarkdownPostProcessorContext as MarkdownPostProcessorContextOriginal,
  PluginManifest as PluginManifestOriginal,
  Plugin as PluginOriginal
} from 'obsidian';

import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { noop } from '../internal/noop.ts';
import { strictProxy } from '../internal/strict-proxy.ts';
import { App } from './App.ts';
import { Plugin } from './Plugin.ts';

const MANIFEST: PluginManifestOriginal = {
  author: 'test',
  description: 'test plugin',
  id: 'test-plugin',
  isDesktopOnly: false,
  minAppVersion: '1.0.0',
  name: 'Test Plugin',
  version: '1.0.0'
};

class ConcretePlugin extends Plugin {
  public override onload(): void {
    noop();
  }
}

describe('Plugin', () => {
  it('should create an instance with app and manifest', () => {
    const app = App.createConfigured__();
    const plugin = new ConcretePlugin(app, MANIFEST);
    expect(plugin.app).toBe(app);
    expect(plugin.manifest).toBe(MANIFEST);
  });

  it('should allow assigning settings', () => {
    const app = App.createConfigured__();
    const plugin = new ConcretePlugin(app, MANIFEST);
    expect(plugin.settings).toBeUndefined();
    plugin.settings = { foo: 'bar' };
    expect(plugin.settings).toEqual({ foo: 'bar' });
  });

  describe('addCommand', () => {
    it('should store and return the command', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const command = { id: 'my-cmd', name: 'My Command' };
      const result = plugin.addCommand(command);
      expect(result).toBe(command);
      expect(plugin.commands__.get('my-cmd')).toBe(command);
    });
  });

  describe('removeCommand', () => {
    it('should remove the command by id', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      plugin.addCommand({ id: 'cmd1', name: 'Cmd 1' });
      plugin.removeCommand('cmd1');
      expect(plugin.commands__.has('cmd1')).toBe(false);
    });
  });

  describe('addRibbonIcon', () => {
    it('should return an element and track it', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const el = plugin.addRibbonIcon('star', 'My Action', vi.fn());
      expect(el).toBeInstanceOf(HTMLElement);
      expect(plugin.ribbonActions__).toContain(el);
    });
  });

  describe('addSettingTab', () => {
    it('should track the setting tab', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      type MockTab = Parameters<PluginOriginal['addSettingTab']>[0];
      const mockTab = strictProxy<MockTab>({});
      plugin.addSettingTab(mockTab);
      expect(plugin.settingTabs__).toContain(mockTab);
    });
  });

  describe('addStatusBarItem', () => {
    it('should return an element and track it', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const el = plugin.addStatusBarItem();
      expect(el).toBeInstanceOf(HTMLElement);
      expect(plugin.statusBarItems__).toContain(el);
    });
  });

  describe('loadData / saveData', () => {
    it('should default to empty object', async () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const data = await plugin.loadData();
      expect(data).toEqual({});
    });

    it('should persist saved data', async () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      await plugin.saveData({ foo: 'bar' });
      const data = await plugin.loadData();
      expect(data).toEqual({ foo: 'bar' });
    });
  });

  describe('onUserEnable', () => {
    it('should not throw', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      expect(() => {
        plugin.onUserEnable();
      }).not.toThrow();
    });
  });

  describe('registerExtensions', () => {
    it('should register extensions for a view type', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      plugin.registerExtensions(['csv', 'tsv'], 'table-view');
      expect(plugin.extensions__.get('csv')).toBe('table-view');
      expect(plugin.extensions__.get('tsv')).toBe('table-view');
    });

    it('should register them in the app\'s view registry and unregister them on unload', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);

      plugin.registerExtensions(['csv'], 'table-view');
      expect(app.viewRegistry.getTypeByExtension('csv')).toBe('table-view');

      plugin.load();
      plugin.unload();
      expect(app.viewRegistry.getTypeByExtension('csv')).toBeUndefined();
    });
  });

  describe('registerHoverLinkSource', () => {
    it('should register a hover link source', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      // eslint-disable-next-line unicorn/name-replacements -- `defaultMod` is Obsidian's own spelling; the mock has to answer to the name callers actually use.
      const info = { defaultMod: true, display: 'Test' };
      plugin.registerHoverLinkSource('test-id', info);
      expect(plugin.hoverLinkSources__.get('test-id')).toBe(info);
    });
  });

  describe('registerPropertyType', () => {
    it('should record the property type until the plugin unloads', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      plugin.load();
      plugin.registerPropertyType('rating', 'number');
      expect(plugin.propertyTypes__.get('rating')).toBe('number');
      plugin.unload();
      expect(plugin.propertyTypes__.has('rating')).toBe(false);
    });
  });

  describe('registerMarkdownCodeBlockProcessor', () => {
    it('should register handler and return a post processor', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const handler = vi.fn();
      const processor = plugin.registerMarkdownCodeBlockProcessor('mermaid', handler);
      expect(plugin.markdownCodeBlockProcessors__.get('mermaid')).toBe(handler);
      expect(typeof processor).toBe('function');
      expect(plugin.markdownPostProcessors__).toContain(processor);
    });

    it('should return a noop processor that does not throw when called', async () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const processor = plugin.registerMarkdownCodeBlockProcessor('lang', vi.fn());
      const result = processor(createDiv(), strictProxy<MarkdownPostProcessorContextOriginal>({}));
      await Promise.resolve(result);
      expect(result).toBeUndefined();
    });
  });

  describe('registerMarkdownPostProcessor', () => {
    it('should register and return the processor', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const processor = vi.fn();
      const result = plugin.registerMarkdownPostProcessor(processor);
      expect(result).toBe(processor);
      expect(plugin.markdownPostProcessors__).toContain(processor);
    });
  });

  describe('registerView', () => {
    it('should register a view creator', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const creator = vi.fn();
      plugin.registerView('my-view', creator);
      expect(plugin.views__.get('my-view')).toBe(creator);
    });

    it('should register it in the app\'s view registry and unregister it on unload', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const creator = vi.fn();

      plugin.registerView('my-view', creator);
      expect(app.viewRegistry.getViewCreatorByType('my-view')).toBe(creator);

      plugin.load();
      plugin.unload();
      expect(app.viewRegistry.getViewCreatorByType('my-view')).toBeUndefined();
    });
  });

  describe('onExternalSettingsChange', () => {
    it('should not throw', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      expect(() => {
        plugin.onExternalSettingsChange();
      }).not.toThrow();
    });
  });

  describe('registerBasesView', () => {
    it('should register and track a bases view registration', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const registration = strictProxy<BasesViewRegistrationOriginal>({});
      const isResult = plugin.registerBasesView('my-base-view', registration);
      expect(isResult).toBe(true);
      expect(plugin.basesViewRegistrations__.get('my-base-view')).toBe(registration);
    });
  });

  describe('registerCliHandler', () => {
    it('should register a cli handler by command', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const handler = vi.fn();
      plugin.registerCliHandler('my-command', 'description', null, handler);
      expect(plugin.cliHandlers__.get('my-command')).toBe(handler);
    });
  });

  describe('registerEditorExtension', () => {
    it('should track the editor extension', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const extension = {};
      plugin.registerEditorExtension(extension);
      expect(plugin.editorExtensions__).toContain(extension);
    });
  });

  describe('registerEditorSuggest', () => {
    it('should track the editor suggest', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const editorSuggest = strictProxy<EditorSuggestOriginal<unknown>>({});
      plugin.registerEditorSuggest(editorSuggest);
      expect(plugin.editorSuggests__).toContain(editorSuggest);
    });
  });

  describe('registerObsidianProtocolHandler', () => {
    it('should register a protocol handler by action', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const handler = vi.fn();
      plugin.registerObsidianProtocolHandler('my-action', handler);
      expect(plugin.obsidianProtocolHandlers__.get('my-action')).toBe(handler);
    });
  });

  describe('asOriginalType2__', () => {
    it('should return the same instance typed as the original', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const original: PluginOriginal = plugin.asOriginalType2__();
      expect(original).toBe(plugin);
    });
  });

  describe('fromOriginalType2__', () => {
    it('should return the same instance typed as the mock type', () => {
      const app = App.createConfigured__();
      const plugin = new ConcretePlugin(app, MANIFEST);
      const mock = Plugin.fromOriginalType2__(plugin.asOriginalType2__());
      expect(mock).toBe(plugin);
    });
  });
});
