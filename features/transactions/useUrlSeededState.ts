import { useState } from 'react';

// `seen` is the field's query-string value this state last followed; `pushed`
// is the value this field last navigated to and has not yet seen land.
type Seeded = { value: string; seen: string; pushed?: string };

// A field follows the URL only when the URL's own value for it changes (Back,
// a saved view, Clear). The field's own navigation landing leaves the text
// alone — even if the user kept typing while the page loaded — so a focused
// input keeps its text and its focus.
export const followUrl = (state: Seeded, urlValue: string): Seeded => {
  if (state.seen === urlValue) return state;
  if (state.pushed === urlValue) return { value: state.value, seen: urlValue };
  return { value: urlValue, seen: urlValue };
};

export const typed = (
  state: Seeded,
  value: string,
  urlValue: string
): Seeded => ({ ...state, value, seen: urlValue });

export const pushed = (state: Seeded, value: string): Seeded => ({
  ...state,
  pushed: value,
});

// Clear: show what the URL filters by right now, dropping unapplied text and
// any pending push (Clear preempts it, so it never lands, and a stale one
// would stop a later Back to that value from reseeding the box). If Clear's
// navigation lands, the box follows it to empty; if another filter's push
// preempts Clear and keeps this value, the box keeps matching the list.
export const reset = (urlValue: string): Seeded => ({
  value: urlValue,
  seen: urlValue,
});

// Returns the value, its setter, `markPushed`, which the caller invokes with
// the value it is about to navigate to for this field, and `reset` for Clear.
export const useUrlSeededState = (urlValue: string) => {
  const [state, setState] = useState<Seeded>({
    value: urlValue,
    seen: urlValue,
  });
  const next = followUrl(state, urlValue);
  // Adjusting state during render when a prop changes, per the React docs.
  if (next !== state) setState(next);
  const setValue = (value: string) =>
    setState((current) => typed(current, value, urlValue));
  const markPushed = (value: string) =>
    setState((current) => pushed(current, value));
  const resetToUrl = () => setState(reset(urlValue));
  return [next.value, setValue, markPushed, resetToUrl] as const;
};
