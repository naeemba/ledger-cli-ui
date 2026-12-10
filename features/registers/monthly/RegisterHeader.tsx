import Help from '@/components/Help';
import LedgerTotal from '@/components/LedgerTotal';
import SaveViewButton from '@/features/savedViews/SaveViewButton';

type Props = {
  account: string;
  /** Ledger's balance in the base currency, one line per commodity it could not convert. */
  balance: string[];
  existingViewNames: string[];
};

const RegisterHeader = ({ account, balance, existingViewNames }: Props) => {
  const targetPath = `/registers/monthly/${encodeURIComponent(account)}`;
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="flex items-center gap-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Monthly report
          </div>
          <Help label="About monthly report">
            Aggregated balance for this account, grouped by month. Useful for
            spotting trends or seasonality on a single account.
          </Help>
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight break-all">
          {account}
        </h1>
      </div>
      <div className="flex items-end gap-3">
        <div className="text-right">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Balance
          </div>
          <LedgerTotal
            lines={balance}
            className="block text-2xl font-semibold tracking-tight"
          />
        </div>
        <SaveViewButton
          targetPath={targetPath}
          existingNames={existingViewNames}
        />
      </div>
    </div>
  );
};

export default RegisterHeader;
