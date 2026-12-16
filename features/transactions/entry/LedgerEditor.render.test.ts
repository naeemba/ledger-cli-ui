// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ledgerAutocompletion } from './LedgerEditor';
import { completionStatus, selectedCompletion } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';

const lists = {
  accounts: [],
  payees: ['delivery tip', 'delivery tip, Samin paid the order', 'Samin'],
  commodities: [],
};

let view: EditorView | undefined;
afterEach(() => view?.destroy());

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A real editor after the payee is typed one key at a time on a header line,
// letting the completion list catch up after each key as it would for a person.
const typePayee = async (payee: string) => {
  const doc = '2026-12-16 ';
  const editor = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: ledgerAutocompletion(lists),
    }),
  });
  view = editor;
  for (const key of payee) {
    const at = editor.state.selection.main.head;
    editor.dispatch({
      changes: { from: at, insert: key },
      selection: { anchor: at + 1 },
      userEvent: 'input.type',
    });
    await pause(150);
  }
  // CodeMirror ignores an accept within interactionDelay (75ms) of the list
  // opening; the pauses above outlast it.
  return editor;
};

const press = (editor: EditorView, key: string) =>
  runScopeHandlers(editor, new KeyboardEvent('keydown', { key }), 'editor');

describe('Enter after a payee', () => {
  it('starts a new line after a payee typed in full, leaving the longer one offered', async () => {
    const editor = await typePayee('delivery tip');
    expect(completionStatus(editor.state)).toBe('active');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 delivery tip\n    ');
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
});
