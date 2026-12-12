import { Fragment } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  unreadableLineMessage,
  type UnreadableEntry,
} from '@/lib/journal/unreadableEntry';

// An entry the editor cannot save, shown read-only as its journal text with
// each line the parser could not read marked, so whoever deletes the entry
// can see exactly what to add back.
export function UnreadableEntryView({ entry }: { entry: UnreadableEntry }) {
  const unreadable = new Set(entry.lines);
  return (
    <>
      <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-sm">
        {entry.text.split('\n').map((line, index) => (
          <Fragment key={index}>
            {index > 0 && '\n'}
            {unreadable.has(line) ? (
              <mark
                aria-label="Line the editor cannot read"
                className="bg-destructive/15 text-destructive"
              >
                {line}
              </mark>
            ) : (
              line
            )}
          </Fragment>
        ))}
      </pre>
      <Alert variant="destructive">
        <AlertDescription>
          {unreadableLineMessage(entry.lines[0])}
        </AlertDescription>
      </Alert>
    </>
  );
}
