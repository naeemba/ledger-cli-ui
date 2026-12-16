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
      // CodeMirror keeps this list and filters it itself while the token fits,
      // so Enter and Tab see it at once after each key. Once the token spells a
      // known entry it asks again, so the list drops the entry `completionAt`
      // leaves out.
      validFor: (text, _from, to, state) =>
        /^[\w:$€£.\- ]*$/.test(text) &&
        !completionAt(state.doc.toString(), to, lists)?.exact,
    };
  };
