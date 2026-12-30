import MonthlyCheck from '@/features/monthlyCheck';

const MonthlyCheckPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) => <MonthlyCheck date={(await searchParams).date} />;

export default MonthlyCheckPage;
