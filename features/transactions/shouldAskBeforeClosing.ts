import type { Dialog as DialogPrimitive } from '@base-ui/react/dialog';

type CloseReason = DialogPrimitive.Root.ChangeEventReason;

// Escape and a stray click outside are easy to hit by accident, so with
// anything typed they ask first. The X and Close buttons still close at once.
const ACCIDENTAL_CLOSE_REASONS: ReadonlySet<CloseReason> = new Set<CloseReason>(
  ['escape-key', 'outside-press']
);

export const shouldAskBeforeClosing = (
  dirty: boolean,
  reason: CloseReason
): boolean => dirty && ACCIDENTAL_CLOSE_REASONS.has(reason);

/**
 * Whether a dismiss should only close a picker open inside the form. A
 * picker's popup is portaled beside the dialog and is wider than a currency
 * button, so it hangs past the dialog's edge, over the backdrop. A click
 * aimed at one of its rows that lands just off it, or where a row was before
 * the search answered and the list moved, reaches the dialog as a click on
 * the backdrop. Such a press closes the picker and leaves the entry alone.
 */
export const onlyClosesPicker = (
  reason: CloseReason,
  pickerOpenAtPress: boolean
): boolean => reason === 'outside-press' && pickerOpenAtPress;
