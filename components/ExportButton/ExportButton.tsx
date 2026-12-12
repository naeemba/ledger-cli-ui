import { Download } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Props = {
  href: string;
  label?: string;
};

// A plain anchor, not next/link: a Link prefetches its href as an RSC
// payload, which sends the CSV route a request it cannot answer.
const ExportButton = ({ href, label = 'Export CSV' }: Props) => (
  <a
    href={href}
    className={cn(buttonVariants({ variant: 'outline', size: 'default' }))}
    download
  >
    <Download className="h-4 w-4" />
    {label}
  </a>
);

export default ExportButton;
