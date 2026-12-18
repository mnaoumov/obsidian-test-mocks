import type { EditorPosition } from 'obsidian';

import {
  Compartment,
  EditorState,
  StateEffect
} from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import {
  describe,
  expect,
  it
} from 'vitest';

import { Editor } from './Editor.ts';

class ConcreteEditor extends Editor {}

function createEditor(content = ''): ConcreteEditor {
  const editor = new ConcreteEditor();
  editor.resetState__(content);
  return editor;
}

function pos(line: number, ch: number): EditorPosition {
  return { ch, line };
}

// U+1D400 and U+1D401, MATHEMATICAL BOLD CAPITAL A and B: two letters outside the basic multilingual plane.
const MATHEMATICAL_BOLD_A_B = '\u{1D400}\u{1D401}';

describe('Editor.exec', () => {
  describe('goUp', () => {
    it('should move cursor up one line', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_3, CH_3));

      editor.exec('goUp');

      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_3));
    });

    it('should not move above line 0', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_1, CH_2));

      editor.exec('goUp');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should clamp ch to target line length', () => {
      const editor = createEditor('ab\nabcdef');
      editor.setCursor(pos(LINE_2, CH_5));

      editor.exec('goUp');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });
  });

  describe('goDown', () => {
    it('should move cursor down one line', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_1, CH_3));

      editor.exec('goDown');

      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_3));
    });

    it('should not move below last line', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_2, CH_2));

      editor.exec('goDown');

      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_2));
    });
  });

  describe('goLeft', () => {
    it('should move cursor left one character', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_3));

      editor.exec('goLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should wrap to end of previous line', () => {
      const editor = createEditor('abc\ndef');
      editor.setCursor(pos(LINE_2, 0));

      editor.exec('goLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_3));
    });

    it('should not move before start of document', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('goLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });
  });

  describe('goRight', () => {
    it('should move cursor right one character', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_2));

      editor.exec('goRight');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_3));
    });

    it('should wrap to start of next line', () => {
      const editor = createEditor('abc\ndef');
      editor.setCursor(pos(LINE_1, CH_3));

      editor.exec('goRight');

      expect(editor.getCursor()).toEqual(pos(LINE_2, 0));
    });

    it('should not move past end of document', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_5));

      editor.exec('goRight');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });
  });

  describe('goStart', () => {
    it('should move cursor to start of document', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_3, CH_3));

      editor.exec('goStart');

      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });
  });

  describe('goEnd', () => {
    it('should move cursor to end of document', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('goEnd');

      expect(editor.getCursor()).toEqual(pos(LINE_3, CH_5));
    });
  });

  describe('indentMore', () => {
    it('should indent current line with a tab', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('indentMore');

      expect(editor.getValue()).toBe('\thello');
    });

    it('should indent selected lines', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, CH_5));

      editor.exec('indentMore');

      expect(editor.getValue()).toBe('\tline1\n\tline2\nline3');
    });

    it('should keep the selection over the indented text', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, CH_5));

      editor.exec('indentMore');

      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, 1));
      expect(editor.getCursor('head')).toEqual(pos(LINE_2, CH_6));
    });

    it('should shift a cursor at the start of the line over the inserted tab', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('indentMore');

      expect(editor.getCursor()).toEqual(pos(LINE_1, 1));
    });

    it('should indent every line as one undo step', () => {
      const editor = createEditor('line1\nline2');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, CH_5));

      editor.exec('indentMore');
      editor.undo();

      expect(editor.getValue()).toBe('line1\nline2');
    });
  });

  describe('indentLess', () => {
    it('should remove one tab from current line', () => {
      const editor = createEditor('\thello');
      editor.setCursor(pos(LINE_1, 1));

      editor.exec('indentLess');

      expect(editor.getValue()).toBe('hello');
    });

    it('should do nothing if no leading tab', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('indentLess');

      expect(editor.getValue()).toBe('hello');
    });

    it('should dedent selected lines', () => {
      const editor = createEditor('\tline1\n\tline2\nline3');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, CH_5));

      editor.exec('indentLess');

      expect(editor.getValue()).toBe('line1\nline2\nline3');
    });
  });

  describe('newlineAndIndent', () => {
    it('should insert newline at cursor', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_5));

      editor.exec('newlineAndIndent');

      expect(editor.getValue()).toBe('hello\n world');
    });

    it('should preserve indentation', () => {
      const editor = createEditor('\thello');
      editor.setCursor(pos(LINE_1, CH_6));

      editor.exec('newlineAndIndent');

      expect(editor.getValue()).toBe('\thello\n\t');
    });

    it('should put the cursor after the inserted break and indent', () => {
      const editor = createEditor('\thello');
      editor.setCursor(pos(LINE_1, CH_6));

      editor.exec('newlineAndIndent');

      expect(editor.getCursor()).toEqual(pos(LINE_2, 1));
    });
  });

  describe('swapLineUp', () => {
    it('should swap current line with line above', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_2, 0));

      editor.exec('swapLineUp');

      expect(editor.getValue()).toBe('line2\nline1\nline3');
      expect(editor.getCursor().line).toBe(0);
    });

    it('should do nothing on first line', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('swapLineUp');

      expect(editor.getValue()).toBe('line1\nline2');
    });

    it('should keep the column', () => {
      const editor = createEditor('ab\nline2');
      editor.setCursor(pos(LINE_2, CH_4));

      editor.exec('swapLineUp');

      expect(editor.getValue()).toBe('line2\nab');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_4));
    });

    it('should be a single undo step', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_2, CH_2));

      editor.exec('swapLineUp');
      editor.undo();

      expect(editor.getValue()).toBe('line1\nline2\nline3');
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_2));
    });

    it('should move every line the selection covers', () => {
      const editor = createEditor('a\nb\nc\nd');
      editor.setSelection(pos(LINE_2, 0), pos(LINE_3, CH_1));

      editor.exec('swapLineUp');

      expect(editor.getValue()).toBe('b\nc\na\nd');
      expect(editor.listSelections()).toEqual([{ anchor: pos(LINE_1, 0), head: pos(LINE_2, CH_1) }]);
    });
  });

  describe('swapLineDown', () => {
    it('should swap current line with line below', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('swapLineDown');

      expect(editor.getValue()).toBe('line2\nline1\nline3');
      expect(editor.getCursor().line).toBe(1);
    });

    it('should do nothing on last line', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_2, 0));

      editor.exec('swapLineDown');

      expect(editor.getValue()).toBe('line1\nline2');
    });

    it('should keep the column', () => {
      const editor = createEditor('line1\nab');
      editor.setCursor(pos(LINE_1, CH_4));

      editor.exec('swapLineDown');

      expect(editor.getValue()).toBe('ab\nline1');
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_4));
    });

    it('should be a single undo step', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_1, CH_2));

      editor.exec('swapLineDown');
      editor.undo();

      expect(editor.getValue()).toBe('line1\nline2\nline3');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should move every line the selection covers', () => {
      const editor = createEditor('a\nb\nc\nd');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, CH_1));

      editor.exec('swapLineDown');

      expect(editor.getValue()).toBe('c\na\nb\nd');
      expect(editor.listSelections()).toEqual([{ anchor: pos(LINE_2, 0), head: pos(LINE_3, CH_1) }]);
    });
  });

  describe('deleteLine', () => {
    it('should delete current line', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_2, 0));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('line1\nline3');
    });

    it('should handle deleting last line', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_2, 0));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('line1');
    });

    it('should handle single line document', () => {
      const editor = createEditor('only line');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('');
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });

    it('should keep the column on the line that moves up', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_2, CH_3));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('line1\nline3');
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_3));
    });

    it('should clamp the column to the line that moves up', () => {
      const editor = createEditor('line1\nline2\nab');
      editor.setCursor(pos(LINE_2, CH_5));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('line1\nab');
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_2));
    });

    it('should leave the cursor at the end of the previous line when deleting the last one', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_2, CH_2));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('line1');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });

    it('should delete every line the selection covers', () => {
      const editor = createEditor('a\nb\nc\nd');
      editor.setSelection(pos(LINE_2, 0), pos(LINE_3, CH_1));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('a\nd');
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_1));
    });

    it('should stop at the line before one the selection only reaches the start of', () => {
      const editor = createEditor('a\nb\nc');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, 0));

      editor.exec('deleteLine');

      expect(editor.getValue()).toBe('b\nc');
      expect(editor.getCursor()).toEqual(pos(LINE_2, 0));
    });

    it('should be a single undo step', () => {
      const editor = createEditor('line1\nline2\nline3');
      editor.setCursor(pos(LINE_2, CH_3));

      editor.exec('deleteLine');
      editor.undo();

      expect(editor.getValue()).toBe('line1\nline2\nline3');
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_3));
    });
  });

  describe('goWordLeft', () => {
    it('should move cursor to start of current word', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_8));

      editor.exec('goWordLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_6));
    });

    it('should skip whitespace to previous word', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_6));

      editor.exec('goWordLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });
  });

  describe('goWordRight', () => {
    it('should move cursor to end of current word', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_2));

      editor.exec('goWordRight');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });

    it('should skip whitespace to next word end', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_5));

      editor.exec('goWordRight');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_11));
    });
  });

  describe('toggleFold / foldAll / unfoldAll', () => {
    it('should not throw for fold commands', () => {
      const editor = createEditor('line1\nline2');
      editor.setCursor(pos(LINE_1, 0));

      expect(() => {
        editor.exec('toggleFold');
      }).not.toThrow();
      expect(() => {
        editor.exec('foldAll');
      }).not.toThrow();
      expect(() => {
        editor.exec('unfoldAll');
      }).not.toThrow();
    });
  });
});

describe('Editor core methods', () => {
  describe('asOriginalType__', () => {
    it('should return the same instance', () => {
      const editor = createEditor();
      const original = editor.asOriginalType__();
      expect(original).toBe(editor);
    });
  });

  describe('fromOriginalType__', () => {
    it('should return the same instance typed as the mock type', () => {
      const editor = createEditor();
      const mock = Editor.fromOriginalType__(editor.asOriginalType__());
      expect(mock).toBe(editor);
    });
  });

  describe('focus / blur / hasFocus', () => {
    it('should track focus state', () => {
      const editor = createEditor();
      expect(editor.hasFocus()).toBe(false);
      editor.focus();
      expect(editor.hasFocus()).toBe(true);
      editor.blur();
      expect(editor.hasFocus()).toBe(false);
    });
  });

  describe('getDoc', () => {
    it('should return itself', () => {
      const editor = createEditor();
      expect(editor.getDoc()).toBe(editor);
    });
  });

  describe('getLine', () => {
    it('should return the line at the given index', () => {
      const editor = createEditor('hello\nworld');
      expect(editor.getLine(0)).toBe('hello');
      expect(editor.getLine(1)).toBe('world');
    });

    it('should return empty string for out-of-range line', () => {
      const editor = createEditor('hello');
      const OUT_OF_RANGE = 5;
      expect(editor.getLine(OUT_OF_RANGE)).toBe('');
    });
  });

  describe('lineCount / lastLine', () => {
    it('should return correct line count', () => {
      const editor = createEditor('a\nb\nc');
      const EXPECTED = 3;
      expect(editor.lineCount()).toBe(EXPECTED);
      expect(editor.lastLine()).toBe(EXPECTED - 1);
    });
  });

  describe('getRange', () => {
    it('should return text between two positions', () => {
      const editor = createEditor('hello world');
      expect(editor.getRange(pos(LINE_1, 0), pos(LINE_1, CH_5))).toBe('hello');
    });
  });

  describe('getSelection', () => {
    it('should return empty string when nothing selected', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_2));
      expect(editor.getSelection()).toBe('');
    });

    it('should return selected text', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_1, CH_5));
      expect(editor.getSelection()).toBe('hello');
    });
  });

  describe('getValue / setValue', () => {
    it('should set and get content', () => {
      const editor = createEditor();
      editor.setValue('new content');
      expect(editor.getValue()).toBe('new content');
    });

    it('should move a cursor inside the old document to the start', () => {
      const editor = createEditor('old text');
      editor.setCursor(pos(LINE_1, CH_3));
      editor.setValue('new');
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });

    it('should keep a cursor at the end of the old document at the end of the new one', () => {
      const editor = createEditor('old');
      editor.setCursor(pos(LINE_1, CH_3));
      editor.setValue('new\ntext');
      expect(editor.getCursor()).toEqual(pos(LINE_2, 4));
    });

    it('should keep a whole-document selection selecting the whole new document', () => {
      const editor = createEditor('old');
      editor.setSelection(pos(LINE_1, CH_3), pos(LINE_1, 0));
      editor.setValue('hello');
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_5));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, 0));
    });

    it('should record a change undo can revert and clear the redo history', () => {
      const editor = createEditor('first');
      editor.setValue('second');
      editor.undo();
      expect(editor.getValue()).toBe('first');
      editor.setValue('third');
      editor.redo();
      expect(editor.getValue()).toBe('third');
      editor.undo();
      expect(editor.getValue()).toBe('first');
    });

    it('should record nothing when replacing an empty document with an empty one', () => {
      const editor = createEditor('first');
      editor.setValue('');
      editor.setValue('');
      editor.undo();
      expect(editor.getValue()).toBe('first');
    });
  });

  describe('resetState__', () => {
    it('should replace the document, move the cursor to the start and drop the history', () => {
      const editor = createEditor('first');
      editor.setValue('second');
      editor.undo();
      editor.resetState__('third');
      editor.undo();
      editor.redo();
      expect(editor.getValue()).toBe('third');
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });
  });

  describe('getCursor', () => {
    it('should return anchor when side is anchor', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, CH_5));
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_2));
    });

    it('should return from position (min)', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_5), pos(LINE_1, CH_2));
      expect(editor.getCursor('from')).toEqual(pos(LINE_1, CH_2));
    });

    it('should return to position (max)', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, CH_5));
      expect(editor.getCursor('to')).toEqual(pos(LINE_1, CH_5));
    });

    it('should return head when side is head', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, CH_5));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_5));
    });

    it('should return head by default', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, CH_5));
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });
  });

  describe('setCursor with numeric args', () => {
    it('should accept line and ch as separate arguments', () => {
      const editor = createEditor('hello\nworld');
      editor.setCursor(1, CH_3);
      expect(editor.getCursor()).toEqual(pos(LINE_2, CH_3));
    });

    it('should default ch to 0 when not provided', () => {
      const editor = createEditor('hello\nworld');
      editor.setCursor(1);
      expect(editor.getCursor()).toEqual(pos(LINE_2, 0));
    });
  });

  describe('somethingSelected', () => {
    it('should return false when anchor equals head', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_2));
      expect(editor.somethingSelected()).toBe(false);
    });

    it('should return true when anchor differs from head', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_1, CH_5));
      expect(editor.somethingSelected()).toBe(true);
    });
  });

  describe('listSelections', () => {
    it('should return current selection', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, CH_5));
      const selections = editor.listSelections();
      expect(selections).toHaveLength(1);
      expect(selections[0]?.anchor).toEqual(pos(LINE_1, CH_2));
      expect(selections[0]?.head).toEqual(pos(LINE_1, CH_5));
    });
  });

  describe('setSelections', () => {
    it('should use the main index', () => {
      const editor = createEditor('hello');
      editor.setSelections([
        { anchor: pos(LINE_1, 0), head: pos(LINE_1, CH_2) },
        { anchor: pos(LINE_1, CH_3), head: pos(LINE_1, CH_5) }
      ], 1);
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_3));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_5));
    });

    it('should default to first selection when main is not specified', () => {
      const editor = createEditor('hello');
      editor.setSelections([
        { anchor: pos(LINE_1, 0), head: pos(LINE_1, CH_2) }
      ]);
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, 0));
    });

    it('should fall back to first when main index out of range', () => {
      const editor = createEditor('hello');
      const OUT_OF_RANGE = 10;
      editor.setSelections([
        { anchor: pos(LINE_1, 0), head: pos(LINE_1, CH_2) }
      ], OUT_OF_RANGE);
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, 0));
    });

    it('should handle selection without head as caret', () => {
      const editor = createEditor('hello');
      editor.setSelections([
        { anchor: pos(LINE_1, CH_3) }
      ]);
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_3));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_3));
    });
  });

  describe('setLine', () => {
    it('should replace a specific line', () => {
      const editor = createEditor('hello\nworld');
      editor.setLine(0, 'replaced');
      expect(editor.getValue()).toBe('replaced\nworld');
    });
  });

  describe('offsetToPos / posToOffset', () => {
    it('should convert between offset and position', () => {
      const editor = createEditor('hello\nworld');
      const OFFSET_7 = 7;
      const editorPos = editor.offsetToPos(OFFSET_7);
      expect(editorPos.line).toBe(1);
      expect(editorPos.ch).toBe(1);
      expect(editor.posToOffset(editorPos)).toBe(OFFSET_7);
    });

    it('should clamp offset to valid range', () => {
      const editor = createEditor('hi');
      const NEGATIVE = -5;
      expect(editor.offsetToPos(NEGATIVE)).toEqual(pos(LINE_1, 0));
    });

    it('should resolve a line before the first to the start of the document', () => {
      const editor = createEditor('hello\nworld');
      expect(editor.posToOffset(pos(-1, CH_3))).toBe(0);
    });

    it('should resolve a line past the last to the end of the document', () => {
      const editor = createEditor('hello\nworld');
      expect(editor.posToOffset(pos(LINE_3, 0))).toBe(CH_11);
    });

    it('should resolve a non-finite column to the end of its line', () => {
      const editor = createEditor('hello\nworld');
      expect(editor.posToOffset(pos(LINE_1, Infinity))).toBe(CH_5);
    });

    it('should count a negative column back from the end of its line, stopping at its start', () => {
      const editor = createEditor('hello\nworld');
      expect(editor.posToOffset(pos(LINE_2, -2))).toBe(9);
      expect(editor.posToOffset(pos(LINE_2, -CH_8))).toBe(CH_6);
    });

    it('should not clamp a column past the end of its line', () => {
      const editor = createEditor('hello\nworld');
      expect(editor.posToOffset(pos(LINE_1, CH_8))).toBe(CH_8);
    });
  });

  describe('replaceRange', () => {
    it('should insert text at a position', () => {
      const editor = createEditor('hello');
      editor.replaceRange('--', pos(LINE_1, CH_2));
      expect(editor.getValue()).toBe('he--llo');
    });

    it('should replace a range of text', () => {
      const editor = createEditor('hello world');
      editor.replaceRange('there', pos(LINE_1, CH_6), pos(LINE_1, CH_11));
      expect(editor.getValue()).toBe('hello there');
    });

    it('should leave a cursor at the insertion point in front of the inserted text', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_2));
      editor.replaceRange('--', pos(LINE_1, CH_2));
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should shift a cursor after the insertion point along', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_3));
      editor.replaceRange('--', pos(LINE_1, CH_2));
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });

    it('should keep a selection that spans the change', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_1, CH_11));
      editor.replaceRange('there', pos(LINE_1, CH_6), pos(LINE_1, CH_11));
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, 0));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_11));
    });

    it('should record nothing for a replacement that changes nothing', () => {
      const editor = createEditor('hello');
      editor.setValue('world');
      editor.replaceRange('', pos(LINE_1, CH_2));
      editor.undo();
      expect(editor.getValue()).toBe('hello');
    });

    it('should throw when the range ends past the end of the document', () => {
      const editor = createEditor('hi');
      const OUT_OF_RANGE = 10;
      expect(() => {
        editor.replaceRange('x', pos(LINE_1, 0), pos(LINE_1, OUT_OF_RANGE));
      }).toThrow(RangeError);
    });
  });

  describe('replaceSelection', () => {
    it('should replace selected text', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_6), pos(LINE_1, CH_11));
      editor.replaceSelection('there');
      expect(editor.getValue()).toBe('hello there');
    });

    it('should put the cursor after the inserted text', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_6), pos(LINE_1, CH_11));
      editor.replaceSelection('hi');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_8));
    });

    it('should insert at the cursor when nothing is selected', () => {
      const editor = createEditor('ab');
      editor.setCursor(pos(LINE_1, 1));
      editor.replaceSelection('X');
      expect(editor.getValue()).toBe('aXb');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });
  });

  describe('undo / redo', () => {
    it('should undo and redo changes', () => {
      const editor = createEditor('original');
      editor.replaceRange('new', pos(LINE_1, 0), pos(LINE_1, CH_8));
      expect(editor.getValue()).toBe('new');
      editor.undo();
      expect(editor.getValue()).toBe('original');
      editor.redo();
      expect(editor.getValue()).toBe('new');
    });

    it('should restore the selection the change started from', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_6), pos(LINE_1, CH_11));
      editor.replaceSelection('there');
      editor.undo();
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_6));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_11));
    });

    it('should redo to the position after the redone text, where the change itself left it in front', () => {
      const editor = createEditor('');
      editor.replaceRange('abc', pos(LINE_1, 0));
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
      editor.undo();
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
      editor.redo();
      expect(editor.getValue()).toBe('abc');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_3));
    });

    it('should round-trip the history over repeated undo and redo', () => {
      const editor = createEditor('');
      editor.replaceRange('abc', pos(LINE_1, 0));
      editor.undo();
      editor.redo();
      editor.undo();
      expect(editor.getValue()).toBe('');
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
      editor.redo();
      expect(editor.getValue()).toBe('abc');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_3));
    });

    it('should not fail when undo stack is empty', () => {
      const editor = createEditor('hello');
      editor.undo();
      expect(editor.getValue()).toBe('hello');
    });

    it('should not fail when redo stack is empty', () => {
      const editor = createEditor('hello');
      editor.redo();
      expect(editor.getValue()).toBe('hello');
    });
  });

  describe('transaction', () => {
    it('should apply multiple changes', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, 0), text: 'Hi', to: pos(LINE_1, CH_5) }
        ]
      });
      expect(editor.getValue()).toBe('Hi world');
    });

    it('should resolve every change against the document before the transaction', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, 0), text: 'Hi', to: pos(LINE_1, CH_5) },
          { from: pos(LINE_1, CH_6), text: 'there', to: pos(LINE_1, CH_11) }
        ]
      });
      expect(editor.getValue()).toBe('Hi there');
    });

    it('should apply changes listed out of document order where their positions say', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, CH_6), text: 'there', to: pos(LINE_1, CH_11) },
          { from: pos(LINE_1, 0), text: 'Hi', to: pos(LINE_1, CH_5) }
        ]
      });
      expect(editor.getValue()).toBe('Hi there');
    });

    it('should keep insertions at one position in the order they are listed', () => {
      const editor = createEditor('ab');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, 1), text: '1' },
          { from: pos(LINE_1, 1), text: '2' }
        ]
      });
      expect(editor.getValue()).toBe('a12b');
    });

    it('should put a later insertion after an earlier replacement starting at the same position', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, CH_6), text: 'there', to: pos(LINE_1, CH_11) },
          { from: pos(LINE_1, CH_6), text: '!' }
        ]
      });
      expect(editor.getValue()).toBe('hello there!');
    });

    it('should not let a deletion ending where an earlier insertion starts swallow it', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, CH_6), text: 'big ' },
          { from: pos(LINE_1, 0), text: '', to: pos(LINE_1, CH_6) }
        ]
      });
      expect(editor.getValue()).toBe('big world');
    });

    it('should map a later change overlapping an earlier replacement past that replacement', () => {
      const editor = createEditor('abcdefgh');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, CH_2), text: 'X', to: pos(LINE_1, CH_5) },
          { from: pos(LINE_1, CH_3), text: '', to: pos(LINE_1, CH_6) },
          { from: pos(LINE_1, 1), text: '', to: pos(LINE_1, CH_3) }
        ]
      });
      expect(editor.getValue()).toBe('aXgh');
    });

    it('should record the whole transaction as one undo step', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [
          { from: pos(LINE_1, 0), text: 'Hi', to: pos(LINE_1, CH_5) },
          { from: pos(LINE_1, CH_6), text: 'there', to: pos(LINE_1, CH_11) }
        ]
      });
      editor.undo();
      expect(editor.getValue()).toBe('hello world');
    });

    it('should record nothing for changes that change nothing', () => {
      const editor = createEditor('hello');
      editor.setValue('world');
      editor.transaction({ changes: [{ from: pos(LINE_1, CH_2), text: '' }] });
      editor.undo();
      expect(editor.getValue()).toBe('hello');
    });

    it('should map the cursor through the changes when no selection is given', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_8));
      editor.transaction({
        changes: [
          { from: pos(LINE_1, 0), text: 'Hi', to: pos(LINE_1, CH_5) },
          { from: pos(LINE_1, CH_8), text: '__' }
        ]
      });
      expect(editor.getValue()).toBe('Hi wo__rld');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });

    it('should move a cursor inside a replaced range to its start', () => {
      const editor = createEditor('hello world');
      editor.setCursor(pos(LINE_1, CH_3));
      editor.transaction({ changes: [{ from: pos(LINE_1, CH_2), text: 'XYZ', to: pos(LINE_1, CH_5) }] });
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should not grow a selection range over insertions at its edges', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_6), pos(LINE_1, CH_11));
      editor.transaction({
        changes: [
          { from: pos(LINE_1, CH_6), text: '<' },
          { from: pos(LINE_1, CH_11), text: '>' }
        ]
      });
      expect(editor.getValue()).toBe('hello <world>');
      expect(editor.getSelection()).toBe('world');
    });

    it('should move a selection start inside a replaced range past the inserted text', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, 4));
      editor.transaction({ changes: [{ from: pos(LINE_1, 1), text: 'XY', to: pos(LINE_1, CH_3) }] });
      expect(editor.getValue()).toBe('hXYlo world');
      expect(editor.getSelection()).toBe('l');
    });

    it('should throw for a change that reaches past the end of the document', () => {
      const editor = createEditor('hi');
      const OUT_OF_RANGE = 10;
      expect(() => {
        editor.transaction({ changes: [{ from: pos(LINE_1, 0), text: '', to: pos(LINE_1, OUT_OF_RANGE) }] });
      }).toThrow(RangeError);
      expect(editor.getValue()).toBe('hi');
    });

    it('should keep the direction of a mapped backward selection', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_11), pos(LINE_1, CH_6));
      editor.transaction({ changes: [{ from: pos(LINE_1, 0), text: '> ' }] });
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, 13));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_8));
    });

    it('should replace the selection and put the cursor after the inserted text', () => {
      const editor = createEditor('hello world');
      editor.setSelection(pos(LINE_1, CH_11), pos(LINE_1, CH_6));
      editor.transaction({ replaceSelection: 'there' });
      expect(editor.getValue()).toBe('hello there');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_11));
    });

    it('should resolve the selection against the document after the changes', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        changes: [{ from: pos(LINE_1, 0), text: 'Hi', to: pos(LINE_1, CH_5) }],
        replaceSelection: '>',
        selection: { from: pos(LINE_1, CH_8) }
      });
      expect(editor.getValue()).toBe('>Hi world');
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_8));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_8));
    });

    it('should apply selection from transaction', () => {
      const editor = createEditor('hello');
      editor.transaction({
        selection: { from: pos(LINE_1, CH_2), to: pos(LINE_1, CH_5) }
      });
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_2));
    });

    it('should handle transaction with no changes or selection', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, CH_2));
      editor.transaction({});
      // No changes, cursor stays
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should apply selections from transaction', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        selections: [
          { from: pos(LINE_1, CH_2), to: pos(LINE_1, CH_5) }
        ]
      });
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_2));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_5));
    });

    it('should use from as head when selections have no to', () => {
      const editor = createEditor('hello world');
      editor.transaction({
        selections: [
          { from: pos(LINE_1, CH_3) }
        ]
      });
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_3));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_3));
    });
  });

  describe('getScrollInfo / scrollTo', () => {
    it('should track scroll position', () => {
      const editor = createEditor();
      const X = 10;
      const Y = 20;
      editor.scrollTo(X, Y);
      const info = editor.getScrollInfo();
      expect(info.left).toBe(X);
      expect(info.top).toBe(Y);
    });

    it('should not update when null is passed', () => {
      const editor = createEditor();
      const X = 10;
      editor.scrollTo(X, null);
      expect(editor.getScrollInfo().left).toBe(X);
      expect(editor.getScrollInfo().top).toBe(0);
    });

    it('should not update when undefined is passed', () => {
      const editor = createEditor();
      editor.scrollTo(undefined, undefined);
      expect(editor.getScrollInfo().left).toBe(0);
      expect(editor.getScrollInfo().top).toBe(0);
    });
  });

  describe('refresh', () => {
    it('should not throw', () => {
      const editor = createEditor();
      expect(() => {
        editor.refresh();
      }).not.toThrow();
    });
  });

  describe('scrollIntoView', () => {
    it('should not throw', () => {
      const editor = createEditor();
      expect(() => {
        editor.scrollIntoView({ from: pos(LINE_1, 0), to: pos(LINE_1, 0) });
      }).not.toThrow();
    });
  });

  describe('wordAt', () => {
    it('should return word range at position', () => {
      const editor = createEditor('hello world');
      const range = editor.wordAt(pos(LINE_1, CH_2));
      expect(range).toEqual({
        from: pos(LINE_1, 0),
        to: pos(LINE_1, CH_5)
      });
    });

    it('should find the word just before the position', () => {
      const editor = createEditor('hello world');
      expect(editor.wordAt(pos(LINE_1, CH_5))).toEqual({
        from: pos(LINE_1, 0),
        to: pos(LINE_1, CH_5)
      });
    });

    it('should find the word at the end of a line', () => {
      const editor = createEditor('one\ntwo\nthree');
      expect(editor.wordAt(pos(LINE_2, CH_3))).toEqual({
        from: pos(LINE_2, 0),
        to: pos(LINE_2, CH_3)
      });
    });

    it('should find the word at the start of a line', () => {
      const editor = createEditor('one\ntwo');
      expect(editor.wordAt(pos(LINE_2, 0))).toEqual({
        from: pos(LINE_2, 0),
        to: pos(LINE_2, CH_3)
      });
    });

    it('should return null when neither adjacent character is a word character', () => {
      const editor = createEditor('a - b');
      expect(editor.wordAt(pos(LINE_1, CH_2))).toBeNull();
    });

    it('should return null for an empty line', () => {
      const editor = createEditor('one\n\ntwo');
      expect(editor.wordAt(pos(LINE_2, 0))).toBeNull();
    });

    it('should return null for an empty document', () => {
      const editor = createEditor('');
      expect(editor.wordAt(pos(LINE_1, 0))).toBeNull();
    });

    it('should treat letters beyond ASCII, digits and underscores as word characters', () => {
      const editor = createEditor('x café_42 y');
      expect(editor.wordAt(pos(LINE_1, CH_3))).toEqual({
        from: pos(LINE_1, CH_2),
        to: pos(LINE_1, 9)
      });
    });

    it('should step over letters outside the basic multilingual plane whole', () => {
      const editor = createEditor(`- ${MATHEMATICAL_BOLD_A_B} -`);
      expect(editor.wordAt(pos(LINE_1, CH_2))).toEqual({
        from: pos(LINE_1, CH_2),
        to: pos(LINE_1, CH_6)
      });
      expect(editor.wordAt(pos(LINE_1, CH_6))).toEqual({
        from: pos(LINE_1, CH_2),
        to: pos(LINE_1, CH_6)
      });
    });

    it('should throw when the position resolves past the end of the document', () => {
      const editor = createEditor('hi');
      const OUT_OF_RANGE = 10;
      expect(() => editor.wordAt(pos(LINE_1, OUT_OF_RANGE))).toThrow(RangeError);
    });
  });

  describe('processLines', () => {
    it('should read and write lines', () => {
      const editor = createEditor('abc\ndef\nxyz');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_3, CH_3));
      editor.processLines(
        (_line, text) => (text.startsWith('d') ? text : null),
        (_line, _text, value) => {
          return value ? { from: pos(LINE_2, 0), text: 'DEF', to: pos(LINE_2, CH_3) } : undefined;
        }
      );
      expect(editor.getValue()).toBe('abc\nDEF\nxyz');
    });

    it('should visit only the lines the selection covers', () => {
      const editor = createEditor('a\nb\nc');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, 1));
      const visited: number[] = [];
      editor.processLines(
        (line) => {
          visited.push(line);
          return null;
        },
        () => undefined
      );
      expect(visited).toEqual([LINE_1, LINE_2]);
    });

    it('should neither read nor write a whitespace-only line when more than one is in play', () => {
      const editor = createEditor('a\n  \nc');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_3, 1));
      const read: number[] = [];
      const written: number[] = [];
      editor.processLines(
        (line) => {
          read.push(line);
          return line;
        },
        (line) => {
          written.push(line);
        }
      );
      expect(read).toEqual([LINE_1, LINE_3]);
      expect(written).toEqual([LINE_1, LINE_3]);
    });

    it('should read a whitespace-only line when it is the only one in play', () => {
      const editor = createEditor('a\n  \nc');
      editor.setCursor(pos(LINE_2, 1));
      const read: number[] = [];
      editor.processLines(
        (line) => {
          read.push(line);
          return null;
        },
        () => undefined
      );
      expect(read).toEqual([LINE_2]);
    });

    it('should read and write every line when ignoreEmpty is false', () => {
      const editor = createEditor('a\n  \nc');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_3, 1));
      const written: (null | number)[] = [];
      editor.processLines(
        (line) => (line === LINE_2 ? null : line),
        (_line, _text, value) => {
          written.push(value);
        },
        false
      );
      expect(written).toEqual([LINE_1, null, LINE_3]);
    });

    it('should apply every change as one undo step', () => {
      const editor = createEditor('a\nb');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, 1));
      editor.processLines(
        (line) => line,
        (line) => ({ from: pos(line, 0), text: '> ', to: pos(line, 0) })
      );
      expect(editor.getValue()).toBe('> a\n> b');
      editor.undo();
      expect(editor.getValue()).toBe('a\nb');
    });

    it('should shift a lone cursor at the start of the first change line over what was added', () => {
      const editor = createEditor('a\nb');
      editor.setCursor(pos(LINE_1, 0));
      editor.processLines(
        (line) => line,
        (line) => ({ from: pos(line, 0), text: '> ', to: pos(line, 0) })
      );
      expect(editor.getValue()).toBe('> a\nb');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should shift that cursor over an insertion that names no end position', () => {
      const editor = createEditor('a\nb');
      editor.setCursor(pos(LINE_1, 0));
      editor.processLines(
        (line) => line,
        (line) => ({ from: pos(line, 0), text: '> ' })
      );
      expect(editor.getValue()).toBe('> a\nb');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });

    it('should keep that cursor at the start of the line when the change removed text', () => {
      const editor = createEditor('> a\nb');
      editor.setCursor(pos(LINE_1, 0));
      editor.processLines(
        (line) => line,
        (line) => ({ from: pos(line, 0), text: '', to: pos(line, CH_2) })
      );
      expect(editor.getValue()).toBe('a\nb');
      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });

    it('should map the selection when the cursor is not at the start of the first change line', () => {
      const editor = createEditor('abc');
      editor.setCursor(pos(LINE_1, CH_3));
      editor.processLines(
        (line) => line,
        (line) => ({ from: pos(line, 0), text: '> ', to: pos(line, 0) })
      );
      expect(editor.getValue()).toBe('> abc');
      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_5));
    });

    it('should leave a selection alone when the cursor is on another line than the first change', () => {
      const editor = createEditor('a\nb');
      editor.setCursor(pos(LINE_2, 0));
      editor.processLines(
        (line) => line,
        () => ({ from: pos(LINE_1, 0), text: '> ', to: pos(LINE_1, 0) })
      );
      expect(editor.getValue()).toBe('> a\nb');
      expect(editor.getCursor()).toEqual(pos(LINE_2, 0));
    });

    it('should do nothing when write returns no change', () => {
      const editor = createEditor('a\nb');
      editor.setSelection(pos(LINE_1, 0), pos(LINE_2, 1));
      editor.processLines(
        (line) => line,
        () => undefined
      );
      expect(editor.getValue()).toBe('a\nb');
      editor.undo();
      expect(editor.getValue()).toBe('a\nb');
    });
  });

  describe('setSelection', () => {
    it('should set selection with anchor only', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_3));
      expect(editor.getCursor('anchor')).toEqual(pos(LINE_1, CH_3));
      expect(editor.getCursor('head')).toEqual(pos(LINE_1, CH_3));
    });
  });

  describe('getCursor with reversed selection triggers maxPos a > b branch', () => {
    it('should return the correct "to" when selection is reversed', () => {
      const editor = createEditor('hello\nworld');
      // Set selection with head before anchor (reversed)
      editor.setSelection(pos(LINE_2, CH_3), pos(LINE_1, CH_2));
      // getCursor('to') uses maxPos which should return anchor (line 1, ch 3)
      expect(editor.getCursor('to')).toEqual(pos(LINE_2, CH_3));
    });

    it('should return the correct "to" on same line with reversed ch', () => {
      const editor = createEditor('hello');
      editor.setSelection(pos(LINE_1, CH_5), pos(LINE_1, CH_2));
      expect(editor.getCursor('to')).toEqual(pos(LINE_1, CH_5));
    });
  });
});

describe('Editor.cm', () => {
  it('should be a real CodeMirror EditorView', () => {
    const editor = createEditor('hello');
    expect(editor.cm).toBeInstanceOf(EditorView);
  });

  it('should be the same view on every read', () => {
    const editor = createEditor('hello');
    expect(editor.cm).toBe(editor.cm);
  });

  it('should start with the editor document and selection', () => {
    const editor = createEditor('hello world');
    editor.setSelection(pos(LINE_1, CH_2), pos(LINE_1, CH_5));

    expect(editor.cm.state.doc.toString()).toBe('hello world');
    expect(editor.cm.state.selection.main.anchor).toBe(CH_2);
    expect(editor.cm.state.selection.main.head).toBe(CH_5);
  });

  it('should follow a change made through the editor', () => {
    const editor = createEditor('hello');
    const { cm } = editor;

    editor.replaceRange(' world', pos(LINE_1, CH_5));

    expect(cm.state.doc.toString()).toBe('hello world');
  });

  it('should follow a selection made through the editor', () => {
    const editor = createEditor('hello');
    const { cm } = editor;

    editor.setCursor(pos(LINE_1, CH_3));

    expect(cm.state.selection.main.head).toBe(CH_3);
  });

  it('should dispatch nothing when the editor already matches it', () => {
    const editor = createEditor('hello');
    const { cm } = editor;
    const { state } = cm;

    editor.setCursor(pos(LINE_1, 0));

    expect(cm.state).toBe(state);
  });

  it('should follow undo and redo', () => {
    const editor = createEditor('hello');
    const { cm } = editor;
    editor.replaceRange(' world', pos(LINE_1, CH_5));

    editor.undo();
    expect(cm.state.doc.toString()).toBe('hello');

    editor.redo();
    expect(cm.state.doc.toString()).toBe('hello world');
  });

  it('should follow resetState__', () => {
    const editor = createEditor('hello');
    const { cm } = editor;

    editor.resetState__('other');

    expect(cm.state.doc.toString()).toBe('other');
  });

  it('should carry a change dispatched into it back into the editor', () => {
    const editor = createEditor('hello');

    editor.cm.dispatch({ changes: { from: 0, insert: 'say ' } });

    expect(editor.getValue()).toBe('say hello');
  });

  it('should make a change dispatched into it one undo step', () => {
    const editor = createEditor('hello');
    editor.cm.dispatch({ changes: { from: 0, insert: 'say ' } });

    editor.undo();

    expect(editor.getValue()).toBe('hello');
    expect(editor.cm.state.doc.toString()).toBe('hello');
  });

  it('should carry a selection dispatched into it back into the editor', () => {
    const editor = createEditor('hello');

    editor.cm.dispatch({ selection: { anchor: CH_2, head: CH_4 } });

    expect(editor.getCursor('from')).toEqual(pos(LINE_1, CH_2));
    expect(editor.getCursor('to')).toEqual(pos(LINE_1, CH_4));
  });

  it('should take the appendConfig and reconfigure effects a locked transaction uses', () => {
    const editor = createEditor('hello');
    const compartment = new Compartment();

    editor.cm.dispatch({ effects: StateEffect.appendConfig.of(compartment.of([])) });
    editor.cm.dispatch({ effects: compartment.reconfigure(EditorState.readOnly.of(true)) });

    expect(editor.cm.state.readOnly).toBe(true);
    expect(editor.getValue()).toBe('hello');
  });
});

describe('Editor.exec boundary conditions', () => {
  describe('goLeft at start of empty content', () => {
    it('should stay at position 0,0 on empty content', () => {
      const editor = createEditor('');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('goLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });
  });

  describe('goRight at end of content', () => {
    it('should stay at end of single-line content', () => {
      const editor = createEditor('ab');
      editor.setCursor(pos(LINE_1, CH_2));

      editor.exec('goRight');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });
  });

  describe('goUp at line 0', () => {
    it('should stay at line 0 on single-line content', () => {
      const editor = createEditor('abc');
      editor.setCursor(pos(LINE_1, CH_2));

      editor.exec('goUp');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_2));
    });
  });

  describe('goWordLeft at position 0', () => {
    it('should stay at position 0', () => {
      const editor = createEditor('hello');
      editor.setCursor(pos(LINE_1, 0));

      editor.exec('goWordLeft');

      expect(editor.getCursor()).toEqual(pos(LINE_1, 0));
    });
  });

  describe('goWordRight at end of content starting on non-word character', () => {
    it('should stay at end when starting on non-word character at end', () => {
      const editor = createEditor('hello ');
      editor.setCursor(pos(LINE_1, CH_5));

      editor.exec('goWordRight');

      expect(editor.getCursor()).toEqual(pos(LINE_1, CH_6));
    });
  });
});

// Line indices (0-based)
const LINE_1 = 0;
const LINE_2 = 1;
const LINE_3 = 2;

// Character positions
const CH_1 = 1;
const CH_2 = 2;
const CH_3 = 3;
const CH_4 = 4;
const CH_5 = 5;
const CH_6 = 6;
const CH_8 = 8;
const CH_11 = 11;
