'use client';

import {
  MoreHorizontal,
  Pencil,
  Trash2,
  BookmarkPlus,
  Copy,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { deleteTransactionByUid } from './actions';
import {
  openDuplicateTransaction,
  openEditTransaction,
} from './editTransactionStore';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SaveAsTemplateDialog } from '@/features/templates/SaveAsTemplateButton';
import type { TemplateDraft } from '@/lib/templates/schema';
import { useRouter } from 'next/navigation';

type Props = {
  uid: string;
  /** Names the menu for a screen reader, beside every other row's. */
  payee: string;
  /**
   * The row as it reads in the list, so the delete is confirmed against the
   * entry and not only a payee several rows can share.
   */
  summary: ReactNode;
  templateDraft?: TemplateDraft;
};

const RowActions = ({ uid, payee, summary, templateDraft }: Props) => {
  const router = useRouter();
  const [saveOpen, setSaveOpen] = useState(false);

  const onDelete = async () => {
    const res = await deleteTransactionByUid(uid);
    if (res.ok) toast.success('Transaction deleted');
    else toast.error(res.message);
    router.refresh();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${payee}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => openEditTransaction(uid)}>
            <Pencil className="h-4 w-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openDuplicateTransaction(uid)}>
            <Copy className="h-4 w-4" />
            Duplicate
          </DropdownMenuItem>
          {templateDraft && (
            <DropdownMenuItem onClick={() => setSaveOpen(true)}>
              <BookmarkPlus className="h-4 w-4" />
              Save as template
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <ConfirmDialog
            title="Delete transaction?"
            description={
              <>
                {summary}
                <span className="mt-2 block">
                  This will permanently remove it from the journal.
                </span>
              </>
            }
            confirmLabel="Delete"
            variant="destructive"
            onConfirm={onDelete}
          >
            <DropdownMenuItem variant="destructive" closeOnClick={false}>
              <Trash2 className="h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </ConfirmDialog>
        </DropdownMenuContent>
      </DropdownMenu>
      {templateDraft && (
        <SaveAsTemplateDialog
          open={saveOpen}
          onOpenChange={setSaveOpen}
          draft={templateDraft}
        />
      )}
    </>
  );
};

export default RowActions;
