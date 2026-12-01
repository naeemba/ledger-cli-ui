import {
  ArrowLeftRight,
  Banknote,
  Bookmark,
  Briefcase,
  CalendarRange,
  ClipboardCheck,
  Coins,
  FileBarChart,
  FileUp,
  FolderTree,
  Gauge,
  GitCompareArrows,
  ListChecks,
  NotebookPen,
  PiggyBank,
  Wallet,
  PlusCircle,
  Repeat,
  Settings,
  Terminal,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { HOME_PATH } from '@/components/AppShell/publicPaths';
import { endOfMonth, startOfMonth, toISODate } from '@/utils/date';

export type NavItem = {
  id: string;
  title: string;
  href: string;
  description: string;
  icon: LucideIcon;
  match?: 'exact' | 'prefix';
  activePrefix?: string;
  keywords?: string[];
};

export type NavSection = {
  id: string;
  title: string;
  items: NavItem[];
};

export const getNavSections = (): NavSection[] => {
  const monthStart = toISODate(startOfMonth());
  const monthEnd = toISODate(endOfMonth());

  return [
    {
      id: 'reports',
      title: 'Reports',
      items: [
        {
          id: 'notebook',
          title: 'Notebook',
          href: HOME_PATH,
          match: 'exact',
          description: 'Write what you spent and see this month.',
          icon: NotebookPen,
          keywords: ['home', 'spend', 'expense', 'today'],
        },
        {
          id: 'dashboard',
          title: 'Dashboard',
          href: '/dashboard',
          match: 'exact',
          description: 'Snapshot of this month and year-to-date totals.',
          icon: Gauge,
          keywords: ['overview', 'summary'],
        },
        {
          id: 'accounts',
          title: 'Accounts',
          href: '/accounts',
          description: 'Browse the full account tree.',
          icon: FolderTree,
          keywords: ['tree', 'hierarchy', 'browse'],
        },
        {
          id: 'balance',
          title: 'Balance',
          href: '/balance',
          match: 'exact',
          description: 'Balance by account across all time.',
          icon: FileBarChart,
          keywords: ['totals', 'sum'],
        },
        {
          id: 'net-worth',
          title: 'Net Worth',
          href: '/net-worth',
          description: 'Assets minus liabilities, over time.',
          icon: PiggyBank,
          keywords: ['wealth', 'equity', 'assets'],
        },
        {
          id: 'portfolio',
          title: 'Portfolio',
          href: '/portfolio',
          match: 'exact',
          description: 'Holdings in native commodities + converted value.',
          icon: Briefcase,
          keywords: ['investments', 'stocks', 'commodities', 'shares'],
        },
        {
          id: 'periodic',
          title: 'Periodic Balance',
          href: `/balance/${monthStart}/${monthEnd}`,
          match: 'prefix',
          activePrefix: '/balance/',
          description: 'Balance for any date range; defaults to this month.',
          icon: CalendarRange,
          keywords: ['month', 'range', 'between', 'period'],
        },
        {
          id: 'monthly',
          title: 'Cash Flow',
          href: '/monthly',
          description: 'Monthly income vs expenses.',
          icon: ArrowLeftRight,
          keywords: ['income', 'expenses', 'flow'],
        },
        {
          id: 'debts',
          title: 'Debts',
          href: '/debts',
          description: 'Net balance owed to or by each person.',
          icon: Coins,
          keywords: ['liabilities', 'owed', 'loans', 'receivable', 'payable'],
        },
      ],
    },
    {
      id: 'activity',
      title: 'Activity',
      items: [
        {
          id: 'transactions',
          title: 'Transactions',
          href: '/transactions',
          match: 'prefix',
          activePrefix: '/transactions',
          description: 'Edit or delete posted transactions.',
          icon: ListChecks,
          keywords: ['edit', 'delete', 'list', 'history'],
        },
        {
          id: 'payees',
          title: 'Payees',
          href: '/payees',
          description: 'Spend by counterparty.',
          icon: Users,
          keywords: ['merchant', 'recipient', 'vendor'],
        },
        {
          id: 'reconcile',
          title: 'Reconcile',
          href: '/reconcile',
          description: 'Uncleared transactions awaiting reconciliation.',
          icon: GitCompareArrows,
          keywords: ['pending', 'cleared', 'uncleared'],
        },
      ],
    },
    {
      id: 'journal',
      title: 'Journal',
      items: [
        {
          id: 'add',
          title: 'Add transaction',
          href: '/transactions/new',
          match: 'prefix',
          activePrefix: '/transactions/',
          description: 'Append a new transaction to your journal.',
          icon: PlusCircle,
          keywords: ['new', 'create', 'entry'],
        },
        {
          id: 'monthly-check',
          title: 'Monthly check',
          href: '/monthly-check',
          description:
            "Type each place's balance; ledger books what went missing as fees.",
          icon: ClipboardCheck,
          keywords: ['balance', 'fees', 'wallet', 'exchange', 'assert'],
        },
        {
          id: 'recurring',
          title: 'Recurring',
          href: '/recurring',
          match: 'exact',
          description: 'Bills and subscriptions that repeat on a schedule.',
          icon: Repeat,
          keywords: ['bills', 'subscriptions', 'periodic', 'schedule'],
        },
        {
          id: 'budgets',
          title: 'Budgets',
          href: '/budgets',
          match: 'exact',
          description: 'Allowances compared against actual spending.',
          icon: Wallet,
          keywords: ['allowance', 'spending', 'limit'],
        },
        {
          id: 'templates',
          title: 'Templates',
          href: '/templates',
          match: 'exact',
          description: 'Saved transaction shapes you can reuse.',
          icon: Bookmark,
          keywords: ['template', 'recurring', 'save', 'reuse'],
        },
        {
          id: 'import',
          title: 'Import',
          href: '/import',
          description: 'Replace your journal from a file or .zip archive.',
          icon: FileUp,
          keywords: ['upload', 'replace', 'zip'],
        },
        {
          id: 'prices',
          title: 'Prices',
          href: '/prices',
          match: 'exact',
          description: 'Record exchange rates for commodities like KIRT.',
          icon: TrendingUp,
          keywords: ['exchange', 'rate', 'commodity', 'currency', 'price'],
        },
        {
          id: 'currencies',
          title: 'Currencies',
          href: '/currencies',
          match: 'exact',
          description:
            'Review and map every commodity symbol to its price-provider kind.',
          icon: Banknote,
          keywords: ['mapping', 'commodity', 'crypto', 'fiat', 'coingecko'],
        },
      ],
    },
    {
      id: 'advanced',
      title: 'Advanced',
      items: [
        {
          id: 'command',
          title: 'Command',
          href: '/advanced/command',
          match: 'exact',
          description: 'Run a ledger report and read its raw output.',
          icon: Terminal,
          keywords: ['ledger', 'cli', 'console', 'terminal', 'query', 'raw'],
        },
      ],
    },
    {
      id: 'account',
      title: 'Account',
      items: [
        {
          id: 'settings',
          title: 'Settings',
          href: '/settings',
          description: 'Personal preferences like base currency.',
          icon: Settings,
          keywords: ['preferences', 'currency', 'profile'],
        },
      ],
    },
  ];
};
