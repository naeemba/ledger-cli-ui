// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ledgerAutocompletion } from './LedgerEditor';
import {
  completionStatus,
  selectedCompletion,
  startCompletion,
} from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';

const lists = {
  accounts: [],
  payees: ['delivery tip', 'delivery tip, Samin paid the order'],
  commodities: [],
};

let view: EditorView | undefined;
afterEach(() => view?.destroy());

// A real editor with the completion list open at the end of `doc`.
const openWithCompletions = async (doc: string) => {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: ledgerAutocompletion(lists),
    }),
  });
  startCompletion(view);
  await vi.waitFor(() => expect(completionStatus(view!.state)).toBe('active'));
  // CodeMirror ignores an accept within interactionDelay (75ms) of the list
  // opening, as no person types that fast.
  await new Promise((resolve) => setTimeout(resolve, 100));
  return view;
};

const press = (editor: EditorView, key: string) =>
  runScopeHandlers(editor, new KeyboardEvent('keydown', { key }), 'editor');

describe('Enter with the completion list open', () => {
  it('starts a new line after a payee typed in full, leaving the longer one offered', async () => {
    const editor = await openWithCompletions('2026-12-16 delivery tip');
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe('2026-12-16 delivery tip\n    ');
  });

  it('accepts the completion for a payee typed in part', async () => {
    const editor = await openWithCompletions('2026-12-16 deliv');
    const offered = selectedCompletion(editor.state)!.label;
    press(editor, 'Enter');
    expect(editor.state.doc.toString()).toBe(`2026-12-16 ${offered}`);
  });

  it('still takes the longer payee on Tab', async () => {
    const editor = await openWithCompletions('2026-12-16 delivery tip');
    press(editor, 'Tab');
    expect(editor.state.doc.toString()).toBe(
      '2026-12-16 delivery tip, Samin paid the order'
    );
  });
});
