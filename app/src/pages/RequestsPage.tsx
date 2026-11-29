import { useEffect, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PettyCashPage } from '@/pages/PettyCashPage';
import { PettyCashHistoryPage } from '@/pages/PettyCashHistoryPage';
import { LoansPage } from '@/pages/LoansPage';
import { LoanDetailPage } from '@/pages/LoanDetailPage';
import type { AppRoute } from '@/App';

type RequestsTab = 'cash' | 'tracker' | 'loans';

interface RequestsPageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
  fileId?: string;
  initialTab: RequestsTab;
  loanId?: string;
}

export function RequestsPage({ navigate, fileId, initialTab, loanId }: RequestsPageProps) {
  const [activeTab, setActiveTab] = useState<RequestsTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, loanId]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-slate-900">Requests</h1>
        <p className="mt-1 text-sm text-slate-600">
          Submit and track petty cash, file-linked funds, and employee loan requests in one place.
        </p>
      </header>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as RequestsTab)}>
        <TabsList className="grid h-auto w-full max-w-2xl grid-cols-3">
          <TabsTrigger value="cash">Petty Cash</TabsTrigger>
          <TabsTrigger value="tracker">My Request Tracker</TabsTrigger>
          <TabsTrigger value="loans">Employee Loans</TabsTrigger>
        </TabsList>

        <TabsContent value="cash" className="mt-5">
          <PettyCashPage navigate={navigate} fileId={fileId} />
        </TabsContent>

        <TabsContent value="tracker" className="mt-5 space-y-6">
          <PettyCashHistoryPage navigate={navigate} />
          <section className="rounded-xl border bg-white p-4 sm:p-6">
            <div className="mb-4">
              <h2 className="text-xl font-semibold text-slate-900">Employee Loan Tracker</h2>
              <p className="mt-1 text-sm text-slate-600">Track your loan applications, approvals, repayments, and outstanding balances.</p>
            </div>
            <LoansPage navigate={navigate} embedded trackerOnly />
          </section>
        </TabsContent>

        <TabsContent value="loans" className="mt-5">
          {loanId
            ? <LoanDetailPage navigate={navigate} loanId={loanId} />
            : <LoansPage navigate={navigate} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}
