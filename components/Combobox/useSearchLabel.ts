import * as React from 'react';
import { searchLabel } from './searchLabel';

/** The ref to put on a picker's trigger, and the name its search box takes. */
export const useSearchLabel = () => {
  // State, not a ref: the name is read off the trigger while rendering.
  const [triggerElement, setTriggerElement] =
    React.useState<HTMLButtonElement | null>(null);
  return { triggerRef: setTriggerElement, label: searchLabel(triggerElement) };
};
