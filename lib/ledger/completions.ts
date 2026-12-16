import { completionAt, type CompletionLists } from './completionContext';
import type {
  CompletionContext,
  CompletionResult,
} from '@codemirror/autocomplete';

/** Adapt the pure `completionAt` resolver into a CodeMirror CompletionSource. */
export const ledgerCompletions =
  (lists: CompletionLists) =>
  (ctx: CompletionContext): CompletionResult | null => {
    const res = completionAt(ctx.state.doc.toString(), ctx.pos, lists);
    if (!res || res.options.length === 0) return null;
    return {
      from: res.from,
      options: res.options.map((label) => ({ label, type: 'text' })),
      // Asked again on every key rather than kept with `validFor`, so Enter and
      // Tab always see the list for the text as it stands: a kept list built
      // at "Samin" lacks "Samin", so a Backspace to "Sami" + Enter took the
      // long payee, and a list that has to be asked for afresh sits pending
      // for 100ms, so a quick Tab typed a tab.
      update: (_current, _from, _to, context) =>
        ledgerCompletions(lists)(context),
    };
  };
