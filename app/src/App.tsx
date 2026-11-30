import { useState, useEffect } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { DashboardPage } from '@/pages/DashboardPage';
import { FileOpeningPage } from '@/pages/FileOpeningPage';
import { ClientDatabasePage } from '@/pages/ClientDatabasePage';
import { ClientKycPage } from '@/pages/ClientKycPage';
import { DeclarationPage } from '@/pages/DeclarationPage';
import { OperationsPage } from '@/pages/OperationsPage';
import { DeliveryPage } from '@/pages/DeliveryPage';
import { ShippingLinePage } from '@/pages/ShippingLinePage';
import { RequestsPage } from '@/pages/RequestsPage';
import { AccountsPage } from '@/pages/AccountsPage';
import { TreasuryPage } from '@/pages/TreasuryPage';
import { DriverManagementPage } from '@/pages/DriverManagementPage';
import { DriversPage } from '@/pages/DriversPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { FileDetailPage } from '@/pages/FileDetailPage';
import { CommentsPage } from '@/pages/CommentsPage';
import { ClientCommunicationsPage } from '@/pages/ClientCommunicationsPage';
import { LeaveHistoryPage } from '@/pages/LeaveHistoryPage';
import { LeaveManagementPage } from '@/pages/LeaveManagementPage';
import { UserManagementPage } from '@/pages/UserManagementPage';
import { AccountSecurityPage } from '@/pages/AccountSecurityPage';
import { DocumentsPage } from '@/pages/DocumentsPage';
import { AssetRegisterPage } from '@/pages/FixedAssets/AssetRegisterPage';
import { AssetDetailPage } from '@/pages/FixedAssets/AssetDetailPage';
import { MaintenancePage } from '@/pages/FixedAssets/MaintenancePage';
import { DepreciationPage } from '@/pages/FixedAssets/DepreciationPage';
import { AssignmentsPage } from '@/pages/FixedAssets/AssignmentsPage';
import { DisposalsPage } from '@/pages/FixedAssets/DisposalsPage';
import { ItemsPage } from '@/pages/Inventory/ItemsPage';
import { RequestsPage as InventoryRequestsPage } from '@/pages/Inventory/RequestsPage';
import { PurchaseOrdersPage } from '@/pages/Inventory/PurchaseOrdersPage';
import { GoodsReceivedPage } from '@/pages/Inventory/GoodsReceivedPage';
import { InventoryDashboardPage } from '@/pages/InventoryDashboardPage';
import { SuppliersPage } from '@/pages/Inventory/SuppliersPage';
import { RecruitmentDashboardPage } from '@/pages/RecruitmentDashboardPage';
import { TrainingDashboardPage } from '@/pages/TrainingDashboardPage';
import { PerformanceDashboardPage } from '@/pages/PerformanceDashboardPage';
import { OutsourcingDashboardPage } from '@/pages/OutsourcingDashboardPage';
import { QuotationsPage } from '@/pages/QuotationsPage';
import { useAuthStore } from '@/store/authStore';
import { syncSharedClientPayments, syncSharedDeclarationPayments, syncSharedPermitPayerRequests } from '@/store/fileStore';
import { initializeSampleData } from '@/utils/initializeSampleData';
import type { User, UserRole } from '@/types';

export type AppRoute = 
  | 'login'
  | 'dashboard'
  | 'files/open'
  | 'clients'
  | 'client-kyc'
  | 'files/:id'
  | 'comments'
  | 'communications'
  | 'declaration'
  | 'operations'
  | 'delivery'
  | 'shipping-line'
  | 'petty-cash'
  | 'petty-cash/history'
  | 'accounts'
  | 'treasury'
  | 'claims'
  | 'claims/:id'
  | 'leave-management'
  | 'leave-management/history'
  | 'user-management'
  | 'account-security'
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

function canAccessRoute(route: AppRoute, role: UserRole, user?: User): boolean {
  if (route === 'account-security') return true;
  if (route === 'user-management') {
    return role === 'hr_manager' || role === 'administrator';
  }
  if (route === 'treasury') return ['finance_manager', 'cashier', 'administrator'].includes(role);

  if (route === 'communications') {
    return ['contact_person', 'customer', 'coo', 'managing_director', 'commercial_manager'].includes(role) ||
      (user?.userType === 'manager' && user.department === 'Customer care');
  }

  if (role === 'customer') {
    return route === 'dashboard' || route === 'files/:id';
  }

  if (role === 'contact_person') {
    return route === 'dashboard' || route === 'comments' || route === 'files/:id';
  }

  if (route === 'payroll' || route.startsWith('payroll/')) {
    return false;
  }

  if (route === 'files/open') {
    return role === 'documentation_officer' || role === 'administrator';
  }

  if (route === 'clients') {
    return ['commercial_manager', 'coo', 'managing_director'].includes(role);
  }
  if (route === 'client-kyc') {
    return role === 'documentation_officer';
  }

  if (route === 'delivery') {
    return role === 'delivery_clerk' || role === 'operations_manager' || role === 'administrator';
  }

  if (route === 'drivers-management') {
    return role === 'hr_manager' || role === 'transport_manager' || role === 'administrator';
  }

  if (route === 'drivers') {
    return role === 'hr_manager' || role === 'administrator';
  }

  if (route === 'leave-management') {
    return role === 'hr_manager' || role === 'administrator' || role === 'operations_manager';
  }

  const hrOnlyRoute =
    route.startsWith('leave-management') ||
    route.startsWith('recruitment') ||
    route.startsWith('training') ||
    route.startsWith('performance');

  return !hrOnlyRoute || hrAndAdministratorRoles.includes(role);
}

function App() {
  const { isAuthenticated, user, restoreSession } = useAuthStore();
  const [authChecked, setAuthChecked] = useState(false);
  const [currentRoute, setCurrentRoute] = useState<AppRoute>('dashboard');
  const [routeParams, setRouteParams] = useState<Record<string, string>>({});

  // Initialize sample data on first load
  useEffect(() => {
    initializeSampleData();
    restoreSession().finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const refreshPayments = () => {
      syncSharedClientPayments(user).catch((error) => console.error('Could not refresh shared client payments:', error));
      syncSharedDeclarationPayments(user).catch((error) => console.error('Could not refresh shared declaration payments:', error));
      syncSharedPermitPayerRequests(user).catch((error) => console.error('Could not refresh shared permit payer requests:', error));
    };
    refreshPayments();
    const timer = window.setInterval(refreshPayments, 5_000);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  const navigate = (route: AppRoute, params?: Record<string, string>) => {
    setCurrentRoute(route);
    if (params) {
      setRouteParams(params);
    }
  };

  if (!authChecked) return <div className="p-6 text-sm text-slate-600">Checking account session...</div>;

  if (!isAuthenticated) {
    return (
      <>
        <LoginPage onLogin={() => navigate('dashboard')} />
        <Toaster position="top-right" richColors />
      </>
    );
  }

  const renderContent = () => {
    if (!user || !canAccessRoute(currentRoute, user.role, user)) {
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
      case 'clients':
        return <ClientDatabasePage navigate={navigate} />;
      case 'client-kyc':
        return <ClientKycPage initialShipmentType={routeParams.shipmentType as import('@/types').ShipmentType | undefined} />;
      case 'files/:id':
        return <FileDetailPage fileId={routeParams.id} navigate={navigate} />;
      case 'comments':
        return <CommentsPage navigate={navigate} />;
      case 'communications':
        return <ClientCommunicationsPage navigate={navigate} />;
      case 'declaration':
        return <DeclarationPage navigate={navigate} />;
      case 'operations':
        return <OperationsPage navigate={navigate} />;
      case 'delivery':
        return <DeliveryPage navigate={navigate} />;
      case 'shipping-line':
        return <ShippingLinePage navigate={navigate} />;
      case 'petty-cash':
        return <RequestsPage navigate={navigate} fileId={routeParams.fileId} initialTab="cash" />;
      case 'petty-cash/history':
        return <RequestsPage navigate={navigate} initialTab="tracker" />;
      case 'accounts':
        return <AccountsPage navigate={navigate} />;
      case 'treasury':
        return <TreasuryPage />;
      case 'leave-management':
        return <LeaveManagementPage navigate={navigate} />;
      case 'leave-management/history':
        return <LeaveHistoryPage navigate={navigate} />;
      case 'user-management':
        return <UserManagementPage />;
      case 'account-security':
        return <AccountSecurityPage />;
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
        return <InventoryRequestsPage navigate={navigate} />;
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
        return <RequestsPage navigate={navigate} initialTab="loans" />;
      case 'loans/:id':
        return <RequestsPage navigate={navigate} initialTab="loans" loanId={routeParams.id} />;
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
