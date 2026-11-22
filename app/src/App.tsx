import { useState, useEffect } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { DashboardPage } from '@/pages/DashboardPage';
import { FileOpeningPage } from '@/pages/FileOpeningPage';
import { DeclarationPage } from '@/pages/DeclarationPage';
import { OperationsPage } from '@/pages/OperationsPage';
import { DeliveryPage } from '@/pages/DeliveryPage';
import { ShippingLinePage } from '@/pages/ShippingLinePage';
import { PettyCashPage } from '@/pages/PettyCashPage';
import { AccountsPage } from '@/pages/AccountsPage';
import { DriverManagementPage } from '@/pages/DriverManagementPage';
import { DriversPage } from '@/pages/DriversPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { FileDetailPage } from '@/pages/FileDetailPage';
import { CommentsPage } from '@/pages/CommentsPage';
import { PettyCashHistoryPage } from '@/pages/PettyCashHistoryPage';
import { LeaveHistoryPage } from '@/pages/LeaveHistoryPage';
import { LeaveManagementPage } from '@/pages/LeaveManagementPage';
import { UserManagementPage } from '@/pages/UserManagementPage';
import { DocumentsPage } from '@/pages/DocumentsPage';
import { AssetRegisterPage } from '@/pages/FixedAssets/AssetRegisterPage';
import { AssetDetailPage } from '@/pages/FixedAssets/AssetDetailPage';
import { MaintenancePage } from '@/pages/FixedAssets/MaintenancePage';
import { DepreciationPage } from '@/pages/FixedAssets/DepreciationPage';
import { AssignmentsPage } from '@/pages/FixedAssets/AssignmentsPage';
import { DisposalsPage } from '@/pages/FixedAssets/DisposalsPage';
import { ItemsPage } from '@/pages/Inventory/ItemsPage';
import { RequestsPage } from '@/pages/Inventory/RequestsPage';
import { PurchaseOrdersPage } from '@/pages/Inventory/PurchaseOrdersPage';
import { GoodsReceivedPage } from '@/pages/Inventory/GoodsReceivedPage';
import { InventoryDashboardPage } from '@/pages/InventoryDashboardPage';
import { SuppliersPage } from '@/pages/Inventory/SuppliersPage';
import { RecruitmentDashboardPage } from '@/pages/RecruitmentDashboardPage';
import { TrainingDashboardPage } from '@/pages/TrainingDashboardPage';
import { PerformanceDashboardPage } from '@/pages/PerformanceDashboardPage';
import { OutsourcingDashboardPage } from '@/pages/OutsourcingDashboardPage';
import { QuotationsPage } from '@/pages/QuotationsPage';
import { LoansPage } from '@/pages/LoansPage';
import { LoanDetailPage } from '@/pages/LoanDetailPage';
import { useAuthStore } from '@/store/authStore';
import { initializeSampleData } from '@/utils/initializeSampleData';
import type { UserRole } from '@/types';

export type AppRoute = 
  | 'login'
  | 'dashboard'
  | 'files/open'
  | 'files/:id'
  | 'comments'
  | 'declaration'
  | 'operations'
  | 'delivery'
  | 'shipping-line'
  | 'petty-cash'
  | 'petty-cash/history'
  | 'accounts'
  | 'claims'
  | 'claims/:id'
  | 'leave-management'
  | 'leave-management/history'
  | 'user-management'
  | 'documents'
  | 'reports'
  | 'drivers'
  | 'drivers-management'
  | 'payroll'
  | 'payroll/:id'
  | 'assets'
  | 'assets/:id'
  | 'assets/new'
  | 'assets/maintenance'
  | 'assets/depreciation'
  | 'assets/assignments'
  | 'assets/disposals'
  | 'inventory'
  | 'inventory/items'
  | 'inventory/po'
  | 'inventory/requests'
  | 'inventory/suppliers'
  | 'inventory/goods-received'
  | 'recruitment'
  | 'recruitment/jobs'
  | 'recruitment/applicants'
  | 'recruitment/interviews'
  | 'training'
  | 'training/courses'
  | 'training/enrollments'
  | 'training/certificates'
  | 'performance'
  | 'performance/appraisals'
  | 'performance/goals'
  | 'performance/pips'
  | 'outsourcing'
  | 'outsourcing/contracts'
  | 'outsourcing/vendors'
  | 'outsourcing/deliverables'
  | 'outsourcing/invoices'
  | 'quotations'
  | 'loans'
  | 'loans/:id';

const hrAndAdministratorRoles: UserRole[] = ['hr_manager', 'administrator'];

function canAccessRoute(route: AppRoute, role: UserRole): boolean {
  if (route === 'payroll' || route.startsWith('payroll/')) {
    return false;
  }

  if (route === 'files/open') {
    return role === 'documentation_officer' || role === 'administrator';
  }

  if (route === 'delivery') {
    return role === 'delivery_clerk' || role === 'operations_manager' || role === 'administrator';
  }

  const hrOnlyRoute =
    route === 'drivers' ||
    route === 'drivers-management' ||
    route.startsWith('leave-management') ||
    route.startsWith('recruitment') ||
    route.startsWith('training') ||
    route.startsWith('performance');

  return !hrOnlyRoute || hrAndAdministratorRoles.includes(role);
}

function App() {
  const { isAuthenticated, user } = useAuthStore();
  const [currentRoute, setCurrentRoute] = useState<AppRoute>('dashboard');
  const [routeParams, setRouteParams] = useState<Record<string, string>>({});

  // Initialize sample data on first load
  useEffect(() => {
    initializeSampleData();
  }, []);

  const navigate = (route: AppRoute, params?: Record<string, string>) => {
    setCurrentRoute(route);
    if (params) {
      setRouteParams(params);
    }
  };

  if (!isAuthenticated) {
    return (
      <>
        <LoginPage onLogin={() => navigate('dashboard')} />
        <Toaster position="top-right" richColors />
      </>
    );
  }

  const renderContent = () => {
    if (!user || !canAccessRoute(currentRoute, user.role)) {
      return (
        <div role="alert" className="mx-auto max-w-2xl rounded-xl border border-amber-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">Access restricted</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account does not have access to this module. Return to the dashboard to continue.
          </p>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="mt-4 rounded-md bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            Return to Dashboard
          </button>
        </div>
      );
    }

    switch (currentRoute) {
      case 'dashboard':
        return <DashboardPage navigate={navigate} />;
      case 'files/open':
        return <FileOpeningPage navigate={navigate} />;
      case 'files/:id':
        return <FileDetailPage fileId={routeParams.id} navigate={navigate} />;
      case 'comments':
        return <CommentsPage navigate={navigate} />;
      case 'declaration':
        return <DeclarationPage navigate={navigate} />;
      case 'operations':
        return <OperationsPage navigate={navigate} />;
      case 'delivery':
        return <DeliveryPage navigate={navigate} />;
      case 'shipping-line':
        return <ShippingLinePage navigate={navigate} />;
      case 'petty-cash':
        return <PettyCashPage navigate={navigate} fileId={routeParams.fileId} />;
      case 'petty-cash/history':
        return <PettyCashHistoryPage navigate={navigate} />;
      case 'accounts':
        return <AccountsPage navigate={navigate} />;
      case 'leave-management':
        return <LeaveManagementPage navigate={navigate} />;
      case 'leave-management/history':
        return <LeaveHistoryPage navigate={navigate} />;
      case 'user-management':
        return <UserManagementPage />;
      case 'documents':
        return <DocumentsPage navigate={navigate} />;
      case 'reports':
        return <ReportsPage navigate={navigate} />;
      case 'drivers':
        return <DriversPage navigate={navigate} />;
      case 'drivers-management':
        return <DriverManagementPage navigate={navigate} />;
      case 'assets':
      case 'assets/new':
        return <AssetRegisterPage navigate={navigate} />;
      case 'assets/:id':
        return <AssetDetailPage navigate={navigate} assetId={routeParams.id} />;
      case 'assets/maintenance':
        return <MaintenancePage navigate={navigate} />;
      case 'assets/depreciation':
        return <DepreciationPage navigate={navigate} />;
      case 'assets/assignments':
        return <AssignmentsPage navigate={navigate} />;
      case 'assets/disposals':
        return <DisposalsPage navigate={navigate} />;
      case 'inventory':
        return <InventoryDashboardPage navigate={navigate} />;
      case 'inventory/suppliers':
        return <SuppliersPage />;
      case 'inventory/items':
        return <ItemsPage navigate={navigate} />;
      case 'inventory/requests':
        return <RequestsPage navigate={navigate} />;
      case 'inventory/po':
        return <PurchaseOrdersPage navigate={navigate} />;
      case 'inventory/goods-received':
        return <GoodsReceivedPage navigate={navigate} />;
      case 'recruitment':
      case 'recruitment/jobs':
      case 'recruitment/applicants':
      case 'recruitment/interviews':
        return <RecruitmentDashboardPage navigate={navigate} />;
      case 'training':
      case 'training/courses':
      case 'training/enrollments':
      case 'training/certificates':
        return <TrainingDashboardPage navigate={navigate} />;
      case 'performance':
      case 'performance/appraisals':
      case 'performance/goals':
      case 'performance/pips':
        return <PerformanceDashboardPage navigate={navigate} />;
      case 'outsourcing':
      case 'outsourcing/contracts':
      case 'outsourcing/vendors':
      case 'outsourcing/deliverables':
      case 'outsourcing/invoices':
        return <OutsourcingDashboardPage navigate={navigate} />;
      case 'quotations':
        return <QuotationsPage navigate={navigate} />;
      case 'loans':
        return <LoansPage navigate={navigate} />;
      case 'loans/:id':
        return <LoanDetailPage navigate={navigate} loanId={routeParams.id} />;
      default:
        return <DashboardPage navigate={navigate} />;
    }
  };

  return (
    <DashboardLayout navigate={navigate} currentRoute={currentRoute}>
      {renderContent()}
    </DashboardLayout>
  );
}

export default App;
