'use client';

import type { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onlyClosesPicker,
  shouldAskBeforeClosing,
} from './shouldAskBeforeClosing';
import ConfirmDialog from '@/components/ConfirmDialog';
import { DROPDOWN_MENU_CONTENT_SLOT } from '@/components/ui/dropdown-menu';
import { POPOVER_CONTENT_SLOT } from '@/components/ui/popover';
import { SELECT_CONTENT_SLOT } from '@/components/ui/select';

type DiscardPrompt = { title: string; description: string };

// An open popup a form field opens, portaled out of the dialog. One still
// fading out after a pick does not count, so the next outside click dismisses.
const PICKER_POPUPS = [
  POPOVER_CONTENT_SLOT,
  SELECT_CONTENT_SLOT,
  DROPDOWN_MENU_CONTENT_SLOT,
]
  .map((slot) => `[data-slot="${slot}"][data-open]`)
  .join(',');

const NEW_ENTRY_PROMPT: DiscardPrompt = {
  title: 'Discard this entry?',
  description: 'What you typed will be lost.',
};

/**
 * Guards an entry dialog against an accidental dismiss. The form reports
 * whether its fields changed via `setDirty`; while they have, Escape and an
 * outside click open a "Discard?" prompt instead of closing. Both the
 * quick-entry and the edit dialog use it, so the two cannot drift apart.
 */
export function useDiscardGuard(
  onClose: () => void,
  prompt: DiscardPrompt = NEW_ENTRY_PROMPT
) {
  const dirty = useRef(false);
  const setDirty = useCallback((next: boolean) => {
    dirty.current = next;
  }, []);
  const [confirming, setConfirming] = useState(false);
  // Whether a picker's popup was open when the
  // current press began: by the click that dismisses, it has already closed.
  const pickerOpenAtPress = useRef(false);
  useEffect(() => {
    const notePicker = () => {
      pickerOpenAtPress.current =
        document.querySelector(PICKER_POPUPS) !== null;
    };
    document.addEventListener('pointerdown', notePicker, true);
    return () => document.removeEventListener('pointerdown', notePicker, true);
  }, []);

  const close = () => {
    dirty.current = false;
    setConfirming(false);
    onClose();
  };

  const onOpenChange = (
    next: boolean,
    details: DialogPrimitive.Root.ChangeEventDetails
  ) => {
    if (next) return;
    if (onlyClosesPicker(details.reason, pickerOpenAtPress.current)) {
      details.cancel();
    } else if (shouldAskBeforeClosing(dirty.current, details.reason)) {
      details.cancel();
      setConfirming(true);
    } else close();
  };

  const confirmDialog = (
    <ConfirmDialog
      open={confirming}
      onOpenChange={setConfirming}
      title={prompt.title}
      description={prompt.description}
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      onConfirm={close}
    />
  );

  return { setDirty, onOpenChange, close, confirmDialog };
}
