'use client';

import CodeMirror from '@uiw/react-codemirror';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  completionAt,
  type CompletionLists,
} from '@/lib/ledger/completionContext';
import { ledgerCompletions } from '@/lib/ledger/completions';
import { formatLedgerText } from '@/lib/ledger/format';
import { ledgerLanguage } from '@/lib/ledger/highlight';
import {
  autocompletion,
  acceptCompletion,
  completionKeymap,
  completionStatus,
  selectedCompletionIndex,
  startCompletion,
} from '@codemirror/autocomplete';
import { indentLess, insertTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap, type KeyBinding } from '@codemirror/view';

type Props = {
  'value': string;
  'onChange': (value: string) => void;
  'accounts': string[];
  'payees': string[];
  'commodities': string[];
  'aria-label'?: string;
  'usesDecimalComma'?: boolean;
};

// Enter accepts an open completion (return false → fall through to the
// completionKeymap bound after it in ledgerAutocompletion), unless the text typed already names a known entry
// exactly and the person has not moved off the first option: "delivery tip" +
// Enter keeps "delivery tip" even though the list offers "delivery tip, Samin
// paid the order" (arrowing to it, Tab or a click still takes it). Otherwise it
// inserts a newline pre-indented to 4 spaces so each new posting line starts
// indented, first writing a known entry typed in other casing the way ledger
// knows it ("walmart" becomes "Walmart"), since ledger's names are
// case-sensitive.
const smartEnter = (lists: CompletionLists): KeyBinding => ({
  key: 'Enter',
  run: (view) => {
    const { state } = view;
    const { head, empty } = state.selection.main;
    // Casing is worked out for one cursor only; several cursors take the
    // plain newline so each of them gets one.
    const match =
      empty && state.selection.ranges.length === 1
        ? completionAt(state.doc.toString(), head, lists)
        : null;
    if (
      completionStatus(state) === 'active' &&
      !(match?.exact && selectedCompletionIndex(state) === 0)
    )
      return false;
    const line = state.doc.lineAt(head);
    const insert = line.text.trim() === '' && line.number > 1 ? '\n' : '\n    ';
    view.dispatch(
      match?.exact
        ? {
            changes: {
              from: match.from,
              to: head,
              insert: match.exact + insert,
            },
            selection: {
              anchor: match.from + match.exact.length + insert.length,
            },
          }
        : state.replaceSelection(insert),
      { scrollIntoView: true, userEvent: 'input' }
    );
    return true;
  },
});

// Tab accepts an open completion; otherwise it inserts a tab (4 spaces).
// Shift+Tab de-dents.
const smartTab: KeyBinding = {
  key: 'Tab',
  run: (view) =>
    completionStatus(view.state) === 'active'
      ? acceptCompletion(view)
      : insertTab(view),
  shift: indentLess,
};

// The ledger completion list with the Enter and Tab above, ahead of
// CodeMirror's own completion keys. Its built-in keymap is turned off
// (`defaultKeymap` combines with `&&`, so this holds for any autocompletion()
// present, such as an editor setup's): that keymap is one shared Prec.highest
// extension placed where it first appears, and ahead of smartEnter its Enter
// took the offered "delivery tip, Samin paid the order" over the "delivery
// tip" typed in full.
//
// CodeMirror opens the list only on typing; a Backspace just narrows a list
// already open. After a name nothing longer contains the list is closed, so
// "Walmart Supercenter", Backspace, Enter wrote "Walmart Supercente" as a new
// payee. The listener asks again after a Backspace that left the list closed
// (outside the update, which may not dispatch).
export const ledgerAutocompletion = (lists: CompletionLists): Extension => [
  Prec.highest(keymap.of([smartEnter(lists), smartTab, ...completionKeymap])),
  autocompletion({
    override: [ledgerCompletions(lists)],
    icons: false,
    defaultKeymap: false,
  }),
  EditorView.updateListener.of((update) => {
    if (
      completionStatus(update.state) === null &&
      update.transactions.some((tr) => tr.isUserEvent('delete.backward'))
    )
      queueMicrotask(() => startCompletion(update.view));
  }),
];

// An Escape the editor itself used (closing the completion list, the search
// panel or the go-to-line prompt, collapsing a selection) stops at the editor.
// CodeMirror marks a key it handled with preventDefault but lets it bubble, and
// an enclosing dialog would take it as a dismiss too and, with edits typed, ask
// to discard them. An Escape the editor had no use for bubbles as usual.
export const stopEscapeTheEditorUsed = (event: {
  key: string;
  defaultPrevented: boolean;
  stopPropagation: () => void;
}): void => {
  if (event.key === 'Escape' && event.defaultPrevented) event.stopPropagation();
};

// A native listener, not onKeyDown: closing the search panel removes the field
// the key was pressed in, and React drops an event whose target has left the
// page, while the native one still bubbles on to the dialog.
const listenForEscapeTheEditorUsed = (node: HTMLDivElement | null) => {
  node?.addEventListener('keydown', stopEscapeTheEditorUsed);
  return () => node?.removeEventListener('keydown', stopEscapeTheEditorUsed);
};

export function LedgerEditor({
  value,
  onChange,
  accounts,
  payees,
  commodities,
  usesDecimalComma,
  'aria-label': ariaLabel,
}: Props) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const lists: CompletionLists = { accounts, payees, commodities };

  const format = useCallback(
    () => onChange(formatLedgerText(value, usesDecimalComma)),
    [onChange, value, usesDecimalComma]
  );

  const extensions: Extension[] = [
    ledgerLanguage(),
    indentUnit.of('    '),
    ledgerAutocompletion(lists),
    Prec.highest(
      keymap.of([
        {
          key: 'Shift-Alt-f',
          run: (view) => {
            onChange(
              formatLedgerText(view.state.doc.toString(), usesDecimalComma)
            );
            return true;
          },
        },
      ])
    ),
    EditorView.domEventHandlers({
      blur: (_e, view) => {
        onChange(formatLedgerText(view.state.doc.toString(), usesDecimalComma));
        return false;
      },
    }),
    // Drive the editor and its autocomplete dropdown off the app's CSS
    // variables so it tracks the active light/dark theme (the built-in light
    // theme is disabled via `theme="none"` on the CodeMirror element below).
    EditorView.theme({
      '&': {
        fontSize: '0.875rem',
        backgroundColor: 'transparent',
        color: 'var(--foreground)',
      },
      '&.cm-focused': { outline: 'none' },
      '.cm-content': {
        fontFamily: 'var(--font-mono, monospace)',
        caretColor: 'var(--foreground)',
      },
      '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection':
        {
          backgroundColor:
            'color-mix(in oklch, var(--foreground) 18%, transparent)',
        },
      '.cm-gutters': {
        backgroundColor: 'transparent',
        color: 'var(--muted-foreground)',
        border: 'none',
      },
      '.cm-tooltip': {
        backgroundColor: 'var(--popover)',
        color: 'var(--popover-foreground)',
        border: '1px solid var(--border)',
        borderRadius: '0.5rem',
        overflow: 'hidden',
        boxShadow: '0 4px 12px rgb(0 0 0 / 0.15)',
      },
      '.cm-tooltip.cm-tooltip-autocomplete > ul': {
        fontFamily: 'var(--font-mono, monospace)',
        maxHeight: '12rem',
      },
      '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
        color: 'var(--popover-foreground)',
        padding: '3px 8px',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
        backgroundColor: 'var(--accent)',
        color: 'var(--accent-foreground)',
      },
      '.cm-completionMatchedText': {
        color: 'var(--primary)',
        textDecoration: 'none',
        fontWeight: '600',
      },
      '.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionMatchedText':
        { color: 'inherit' },
    }),
    EditorView.contentAttributes.of({
      'aria-label': ariaLabel ?? 'Transaction ledger text',
    }),
  ];

  if (!mounted) {
    return (
      <div className="flex flex-col gap-2">
        <div
          className="rounded-md border border-input overflow-hidden min-h-[12rem]"
          aria-label={ariaLabel}
        />
        <div className="flex justify-end">
          <Button type="button" variant="ghost" size="sm" disabled>
            Format (⇧⌥F)
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        className="rounded-md border border-input overflow-hidden"
        ref={listenForEscapeTheEditorUsed}
      >
        <CodeMirror
          value={value}
          onChange={onChange}
          theme="none"
          extensions={extensions}
          basicSetup={{
            lineNumbers: false,
            foldGutter: false,
            highlightActiveLine: false,
            // ledgerAutocompletion brings the completion list and its keys.
            autocompletion: false,
            completionKeymap: false,
          }}
          minHeight="12rem"
        />
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={format}>
          Format (⇧⌥F)
        </Button>
      </div>
    </div>
  );
}
