// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { LedgerEditor, ledgerAutocompletion } from './LedgerEditor';
import { renderInDom } from '@/lib/test-utils/renderInDom';
import { completionStatus, selectedCompletion } from '@codemirror/autocomplete';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';

const lists = {
  accounts: ['Assets:Bank', 'Expenses:Food', 'Expenses:Food:Delivery'],
  payees: [
    'delivery tip',
    'delivery tip, Samin paid the order',
    'Samin',
    'Walmart',
    'Walmart Pharmacy',
    'Walmart Supercenter',
  ],
  commodities: [],
};

let view: EditorView | undefined;
afterEach(() => view?.destroy());

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The real LedgerEditor, as the Raw tab mounts it, after `text` is typed one
// key at a time at the end of `doc`, letting the completion list catch up
// after each key as it would for a person, or, with a shorter `lastPause`,
// pressing the next key sooner after the last. Mounting the component, not a
// bare editor, keeps the editor's own setup in play: its default completion
// keymap once took Enter before smartEnter could see it.
const typeAfter = async (doc: string, text: string, lastPause = 150) => {
  await renderInDom(
    createElement(LedgerEditor, {
      value: doc,
      onChange: () => {},
      ...lists,
    })
  );
  const editor = EditorView.findFromDOM(
    document.querySelector<HTMLElement>('.cm-editor')!
  )!;
  editor.dispatch({ selection: { anchor: doc.length } });
  for (const [index, key] of [...text].entries()) {
    const at = editor.state.selection.main.head;
    editor.dispatch({
      changes: { from: at, insert: key },
      selection: { anchor: at + 1 },
      userEvent: 'input.type',
    });
    await pause(index === text.length - 1 ? lastPause : 150);
  }
  // CodeMirror ignores an accept within interactionDelay (75ms) of the list
  // opening; the pauses above outlast it.
  return editor;
};

const typePayee = (payee: string, lastPause?: number) =>
  typeAfter('2026-12-16 ', payee, lastPause);

const press = (editor: EditorView, key: string) =>
  runScopeHandlers(editor, new KeyboardEvent('keydown', { key }), 'editor');

// Typing on before CodeMirror's 100ms query delay has passed.
const quickly = 30;

describe('Enter after a payee', () => {
  it('starts a new line after a payee typed in full, leaving the longer one offered', async () => {
    const editor = await typePayee('delivery tip');
    expect(completionStatus(editor.state)).toBe('active');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 delivery tip\n    ');
  });

  it('writes a payee typed in full in other casing the way it is known, though a longer one is offered', async () => {
    const editor = await typePayee('Delivery Tip');
    expect(completionStatus(editor.state)).toBe('active');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 delivery tip\n    ');
  });

  it.each([
    ['a status mark', '2026-12-16 * '],
    ['a code', '2026-12-16 (123) '],
    ['a status mark and a code', '2026-12-16 ! (123) '],
    ['a slashed date', '2026/12/16 '],
    ['an auxiliary date', '2026-12-16=2026-12-20 '],
  ])(
    'starts a new line after a payee typed in full behind %s',
    async (_shape, header) => {
      const editor = await typeAfter(header, 'delivery tip');
      expect(completionStatus(editor.state)).toBe('active');
      press(editor, 'Enter');
      expect(editor.state.doc.toString()).toBe(`${header}delivery tip\n    `);
    }
  );

  it('accepts the completion for a payee typed in part behind a code', async () => {
    const editor = await typeAfter('2026-12-16 * (123) ', 'deliv');
    const offered = selectedCompletion(editor.state)!.label;
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`2026-12-16 * (123) ${offered}`);
  });

  it('starts a new line after a payee typed in full that nothing longer extends', async () => {
    const editor = await typePayee('Samin');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 Samin\n    ');
  });

  it('accepts the completion for a payee typed in part', async () => {
    const editor = await typePayee('deliv');
    expect(completionStatus(editor.state)).toBe('active');
    const offered = selectedCompletion(editor.state)!.label;
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`2026-12-16 ${offered}`);
  });

  it('still takes the longer payee on Tab', async () => {
    const editor = await typePayee('delivery tip');
    press(editor, 'Tab');
    expect(editor.state.doc.toString()).toBe(
      '2026-12-16 delivery tip, Samin paid the order'
    );
  });

  it('accepts the completion for a payee typed in part and Entered at once', async () => {
    const editor = await typePayee('delive', quickly);
    expect(completionStatus(editor.state)).toBe('active');
    const offered = selectedCompletion(editor.state)!.label;
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`2026-12-16 ${offered}`);
  });

  it('takes the completion on Tab pressed at once after the last key', async () => {
    const editor = await typePayee('delive', quickly);
    const offered = selectedCompletion(editor.state)!.label;
    press(editor, 'Tab');
    expect(editor.state.doc.toString()).toBe(`2026-12-16 ${offered}`);
  });

  it('takes the longer payee the person arrowed to', async () => {
    const editor = await typePayee('Walmart');
    press(editor, 'ArrowDown');
    const chosen = selectedCompletion(editor.state)!.label;
    expect(chosen).toMatch(/^Walmart ./);
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`2026-12-16 ${chosen}`);
  });

  it('writes a payee typed in other casing the way it is known', async () => {
    const editor = await typePayee('walmart');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 Walmart\n    ');
  });

  it('takes the completion after a payee spelled in full is backspaced', async () => {
    const editor = await typePayee('Samin');
    const at = editor.state.selection.main.head;
    editor.dispatch({
      changes: { from: at - 1, to: at },
      userEvent: 'delete.backward',
    });
    await pause(150);
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 Samin');
  });

  it('takes the payee after one nothing longer contains is backspaced', async () => {
    const editor = await typePayee('Walmart Supercenter');
    const at = editor.state.selection.main.head;
    editor.dispatch({
      changes: { from: at - 1, to: at },
      userEvent: 'delete.backward',
    });
    await pause(150);
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 Walmart Supercenter');
  });

  it('takes the longer payee on Tab pressed at once after one typed in full', async () => {
    const editor = await typePayee('delivery tip', quickly);
    press(editor, 'Tab');
    expect(editor.state.doc.toString()).toBe(
      '2026-12-16 delivery tip, Samin paid the order'
    );
  });
});

describe('Enter after an account', () => {
  const header = '2026-12-16 Samin\n    ';

  it('starts a new line after an account typed in full, leaving the longer one offered', async () => {
    const editor = await typeAfter(header, 'Expenses:Food');
    expect(completionStatus(editor.state)).toBe('active');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`${header}Expenses:Food\n    `);
  });

  it('writes an account typed in other casing the way it is known', async () => {
    const editor = await typeAfter(header, 'expenses:food');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`${header}Expenses:Food\n    `);
  });

  it('accepts the completion for an account typed in part', async () => {
    const editor = await typeAfter(header, 'Expenses:Fo');
    const offered = selectedCompletion(editor.state)!.label;
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`${header}${offered}`);
  });
});

describe('Enter over a selection', () => {
  it('replaces the selected text with the new line', () => {
    const doc = '2026-12-16 Samin\n    Expenses:Food  10 USD';
    const start = doc.indexOf('Food');
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc,
        selection: { anchor: start, head: start + 'Food'.length },
        extensions: ledgerAutocompletion(lists),
      }),
    });
    press(view, 'Enter');
    expect(view.state.doc.toString()).toBe(
      '2026-12-16 Samin\n    Expenses:\n      10 USD'
    );
  });
});

describe('Enter with several cursors', () => {
  it('starts a new line at every cursor when the main one ends a known name', () => {
    const doc = '2026-12-16 Samin\n    Assets:Bank\n    expenses:food';
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc,
        selection: EditorSelection.create(
          [
            EditorSelection.cursor(doc.indexOf('\n    expenses')),
            EditorSelection.cursor(doc.length),
          ],
          1
        ),
        extensions: [
          EditorState.allowMultipleSelections.of(true),
          ledgerAutocompletion(lists),
        ],
      }),
    });
    press(view, 'Enter');
    expect(view.state.doc.toString()).toBe(
      '2026-12-16 Samin\n    Assets:Bank\n    \n    expenses:food\n    '
    );
    expect(view.state.selection.ranges).toHaveLength(2);
  });
});
