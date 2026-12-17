'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/** The type styles every form label shares, for a group label that cannot
 * be a <label>. */
const labelText = 'text-sm leading-none font-medium select-none';

// htmlFor is named, not left in the spread: the label rule cannot see an
// attribute inside a spread, so this <label> would fail it.
function Label({
  className,
  htmlFor,
  ...props
}: React.ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      htmlFor={htmlFor}
      className={cn(
        'flex items-center gap-2',
        labelText,
        'group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}

export { Label, labelText };
