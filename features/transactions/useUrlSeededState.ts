import { useState } from 'react';

type Seeded = { value: string; seen: string };

// A field follows the URL only when the URL's own value for it changes (Back,
// a saved view, Clear). The user's own navigation leaves it alone, because its
// URL value already matches what they typed — so a focused input keeps its
// text and its focus.
export const followUrl = (state: Seeded, url: string): Seeded =>
  state.seen === url ? state : { value: url, seen: url };

export const useUrlSeededState = (url: string) => {
  const [state, setState] = useState<Seeded>({ value: url, seen: url });
  const next = followUrl(state, url);
  // Adjusting state during render when a prop changes, per the React docs.
  if (next !== state) setState(next);
  const setValue = (value: string) => setState({ value, seen: url });
  return [next.value, setValue] as const;
};
