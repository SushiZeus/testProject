// Transport mode icons updated: AIR uses Plane, RAIL uses Train
import { useEffect, useState, useMemo } from 'react';
import {
  FileText,
  Clock,
  CheckCircle,
  TrendingUp,
  Users,
  DollarSign,
  Truck,
  ArrowRight,
  Calendar,
  Ship,
  AlertCircle,
  Plane,
  Train,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/store/authStore';
import { applySharedDeclarationPayments, publishSharedDeclarationPayment, useFileStore } from '@/store/fileStore';
import type { FileStatus, ShipmentFile, TransportMode } from '@/types';
import type { AppRoute } from '@/App';
import { cn } from '@/lib/utils';
import { statusColors } from '@/utils/statusColors';
import { formatShipmentStatus, getShipmentDisplayStatus, getShipmentDisplayStatuses, hasPortChargesRequest, hasSwissportChargesRequest, isDeclarationClientPaymentAwaitingConfirmation } from '@/utils/shipmentStatus';
import { isDeclarationPaymentContact } from '@/utils/declarationPaymentAccess';
import { usePettyCashStore } from '@/store/pettyCashStore';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';
import { PermitPayerApprovalInbox } from '@/components/PermitPayerApprovalInbox';
import { getDeliveryDisplayStatus, isDeliveryWorkflowFile } from '@/utils/delivery';
import { getUserCategory } from '@/utils/userCategory';
import { toast } from 'sonner';

interface StatCardProps {
  title: string;
  value: number | string;
  description?: string;
  icon: React.ElementType;
  trend?: number;
  color: 'blue' | 'green' | 'amber' | 'red' | 'purple';
  onClick?: () => void;
  clickable?: boolean;
}

const colorMap = {
  blue: 'bg-blue-50 text-blue-600 border-blue-100',
  green: 'bg-green-50 text-green-600 border-green-100',
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  red: 'bg-red-50 text-red-600 border-red-100',
  purple: 'bg-purple-50 text-purple-600 border-purple-100',
};

function StatCard({ title, value, description, icon: Icon, trend, color, onClick, clickable }: StatCardProps) {
  const handleClick = () => {
    if (clickable && onClick) {
      onClick();
    }
  };

  return (
    <Card
      className={cn(
        "hover:shadow-md transition-shadow duration-200",
        clickable && "cursor-pointer hover:border-blue-300 hover:shadow-lg"
      )}
      onClick={handleClick}
    >
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div className={cn('p-3 rounded-xl border', colorMap[color])}>
            <Icon className="w-6 h-6" />
          </div>
          {trend !== undefined && (
            <div className={cn(
              'flex items-center gap-1 text-sm font-medium',
              trend >= 0 ? 'text-green-600' : 'text-red-600'
            )}>
              <TrendingUp className="w-4 h-4" />
              {trend > 0 ? '+' : ''}{trend}%
            </div>
          )}
        </div>
        <div className="mt-4">
          <h3 className="text-2xl font-bold text-gray-900">{value}</h3>
          <p className="text-sm text-gray-500 mt-1">{title}</p>
          {description && (
            <p className="text-xs text-gray-400 mt-1">{description}</p>
          )}
          {clickable && (
            <p className="text-xs text-blue-500 mt-2 flex items-center gap-1">
              Click to view files <ArrowRight className="w-3 h-3" />
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

interface RecentFileCardProps {
  file: ShipmentFile;
  onClick: () => void;
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
  hideShippingStatuses?: boolean;
  deliveryOnly?: boolean;
}

function RecentFileCard({ file, onClick, navigate, hideShippingStatuses = false, deliveryOnly = false }: RecentFileCardProps) {
  const currentStatus = deliveryOnly ? getDeliveryDisplayStatus(file) : getShipmentDisplayStatus(file);
  const visibleStatus = hideShippingStatuses && /SWISSPORT|DELIVERY.?ORDER|RELEASE.?ORDER/i.test(currentStatus)
    ? file.status
    : currentStatus;
  return (
    <div
      onClick={onClick}
      className="flex items-center justify-between p-4 bg-white border border-gray-100 rounded-lg hover:border-blue-300 hover:shadow-sm transition-all cursor-pointer"
    >
      <div className="flex items-center gap-4">
        <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center">
          <FileText className="w-5 h-5 text-blue-600" />
        </div>
        <div>
          <ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-medium text-gray-900" />
          <p className="text-sm text-gray-500">{file.client?.name}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant="secondary" className={cn('max-w-full whitespace-normal break-words text-left text-xs leading-snug', statusColors[visibleStatus as FileStatus] || (visibleStatus.includes('PAID') ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'))} title={formatShipmentStatus(visibleStatus)}>
          {formatShipmentStatus(visibleStatus)}
        </Badge>
        <ArrowRight className="w-4 h-4 text-gray-400" />
      </div>
    </div>
  );
}

interface DashboardPageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

export function DashboardPage({ navigate }: DashboardPageProps) {
  const { user } = useAuthStore();
  const { files } = useFileStore();
  const { requests: pettyCashRequests } = usePettyCashStore();

  const confirmTaxReflected = async (fileId: string) => {
    if (!user) return;
    const file = files.find((candidate) => candidate.id === fileId);
    const flow = file?.taxPaymentFlow;
    const isAssignedDeclarant = user.role === 'declarant' && !!file && (
      flow?.requestedBy === user.id || file.assignedDeclarantId === user.id || file.declarationWorkStartedBy === user.id
    );
    if (!file || !flow || (user.role !== 'declaration_manager' && !isAssignedDeclarant) || !isDeclarationClientPaymentAwaitingConfirmation(flow)) {
      toast.error('This tax request is no longer awaiting your confirmation');
      return;
    }

    if (!file.clientId) {
      toast.error('This shipment has no linked client record, so tax confirmation cannot be shared.');
      return;
    }
    try {
      const { payment } = await publishSharedDeclarationPayment({
        action: 'CONFIRM_TAX',
        fileId: file.id,
        fileNumber: file.fileNumber,
        clientId: file.clientId,
        chargeType: 'TAX',
      });
      applySharedDeclarationPayments([payment]);
      toast.success('Tax payment reflected. Shipment status shared with all users.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not share the tax confirmation. Try again.');
    }
  };
  const scopedFiles = useMemo(() => user?.role === 'contact_person'
    ? files.filter((file) => file.contactPersonId === user.id && file.clientId === user.clientId)
    : user?.role === 'customer'
      ? files.filter((file) => !!user.clientId && file.clientId === user.clientId)
      : files, [files, user]);

  const [stats, setStats] = useState({
    totalFiles: 0,
    waitingFiles: 0,
    inProgressFiles: 0,
    completedFiles: 0,
    myAssignedFiles: 0,
    pendingApprovals: 0,
  });

  const [filteredFilesDialog, setFilteredFilesDialog] = useState<{
    open: boolean;
    title: string;
    files: ShipmentFile[];
    transportMode?: TransportMode;
  }>({
    open: false,
    title: '',
    files: [],
  });

  const showFilteredFiles = (title: string, filteredFiles: ShipmentFile[], transportMode?: TransportMode) => {
    console.log('🔍 Opening dialog:', { title, fileCount: filteredFiles.length, transportMode, files: filteredFiles });
    setFilteredFilesDialog({
      open: true,
      title,
      files: filteredFiles,
      transportMode,
    });
  };

  useEffect(() => {
    if (!user) {
      setStats({
        totalFiles: 0,
        waitingFiles: 0,
        inProgressFiles: 0,
        completedFiles: 0,
        myAssignedFiles: 0,
        pendingApprovals: 0,
      });
      return;
    }

    // Simple stats calculation without store function calls
    // Only count CLEARANCE files for clearance-related stats
    const clearanceFiles = scopedFiles.filter(f => f.serviceType === 'CLEARANCE');
    const totalFiles = scopedFiles.length;
    const waitingFiles = clearanceFiles.filter(f => f.status === 'WAITING_FOR_DECLARATION').length;
    const completedFiles = scopedFiles.filter(f =>
      f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
      f.status === 'DELIVERED_TO_CLIENT' ||
      f.status === 'SHIPMENT_AT_WAREHOUSE' ||
      f.status === 'COMPLETED'
    ).length;
    const inProgressFiles = totalFiles - waitingFiles - completedFiles;

    setStats({
      totalFiles,
      waitingFiles,
      inProgressFiles,
      completedFiles,
      myAssignedFiles: 0, // Simplified for now
      pendingApprovals: 0, // Simplified for now
    });
  }, [scopedFiles, user]);

  const getRoleSpecificStats = () => {
    if (!user) return [];

    const commonStats = [
      {
        title: 'Total Files',
        value: stats.totalFiles,
        icon: FileText,
        color: 'blue' as const,
        clickable: true,
        onClick: () => showFilteredFiles('All Files', scopedFiles),
      },
      {
        title: 'In Progress',
        value: stats.inProgressFiles,
        icon: TrendingUp,
        color: 'purple' as const,
        clickable: true,
        onClick: () => showFilteredFiles('In Progress Files', scopedFiles.filter((f: ShipmentFile) =>
          f.status !== 'WAITING_FOR_DECLARATION' &&
          f.status !== 'ASSIGNED_TO_DECLARANT' &&
          f.status !== 'DECLARANT_ACKNOWLEDGED' &&
          f.status !== 'WAITING_FOR_FINAL_ASSESSMENT' &&
          f.status !== 'DECLARATION_DONE' &&
          f.status !== 'CARGO_COLLECTED_FROM_AIRPORT' &&
          f.status !== 'DELIVERED_TO_CLIENT' &&
          f.status !== 'SHIPMENT_AT_WAREHOUSE' &&
          f.status !== 'COMPLETED'
        )),
      },
      {
        title: 'Completed',
        value: stats.completedFiles,
        icon: CheckCircle,
        color: 'green' as const,
        clickable: true,
        onClick: () => showFilteredFiles('Completed Files', scopedFiles.filter((f: ShipmentFile) =>
          f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
          f.status === 'DELIVERED_TO_CLIENT' ||
          f.status === 'SHIPMENT_AT_WAREHOUSE' ||
          f.status === 'COMPLETED'
        )),
      },
    ];

    switch (user.role) {
      case 'contact_person':
        return commonStats;
      case 'customer':
        return commonStats;
      case 'documentation_officer':
        // Show transport mode statistics - Only count CLEARANCE files
        const clearanceOnly = files.filter((f: ShipmentFile) => f.serviceType === 'CLEARANCE');
        const seaFiles = clearanceOnly.filter((f: ShipmentFile) => f.transportMode === 'SEA');
        const airFiles = clearanceOnly.filter((f: ShipmentFile) => f.transportMode === 'AIR');
        const roadFiles = clearanceOnly.filter((f: ShipmentFile) => f.transportMode === 'ROAD');
        const railFiles = clearanceOnly.filter((f: ShipmentFile) => f.transportMode === 'RAIL');
        const filesWithoutDocs = clearanceOnly.filter((f: ShipmentFile) => f.documents.length === 0);

        return [
          {
            title: 'SEA Shipments',
            value: seaFiles.length,
            icon: Ship,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('SEA Shipments', seaFiles, 'SEA'),
          },
          {
            title: 'AIR Shipments ✈️', // Using airplane icon
            value: airFiles.length,
            icon: Plane,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('AIR Shipments', airFiles, 'AIR'),
          },
          {
            title: 'ROAD Shipments',
            value: roadFiles.length,
            icon: Truck,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('ROAD Shipments', roadFiles, 'ROAD'),
          },
          {
            title: 'RAIL Shipments 🚂', // Using train icon
            value: railFiles.length,
            icon: Train,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('RAIL Shipments', railFiles, 'RAIL'),
          },
          {
            title: 'Files Without Documents',
            value: filesWithoutDocs.length,
            icon: AlertCircle,
            color: 'red' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Without Documents', filesWithoutDocs),
          },
        ];
      case 'declaration_manager':
        // Only count CLEARANCE files for declaration manager
        const clearanceFilesOnly = files.filter(f => f.serviceType === 'CLEARANCE');
        const waitingAssignment = clearanceFilesOnly.filter(f => f.status === 'WAITING_FOR_DECLARATION');
        return [
          {
            title: 'Total Clearance Files',
            value: clearanceFilesOnly.length,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('All Clearance Files', clearanceFilesOnly),
          },
          {
            title: 'Pending Assignment',
            value: waitingAssignment.length,
            icon: FileText,
            color: 'red' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Pending Assignment', waitingAssignment),
          },
          {
            title: 'In Progress',
            value: clearanceFilesOnly.filter((f: ShipmentFile) =>
              f.status !== 'WAITING_FOR_DECLARATION' &&
              f.status !== 'CARGO_COLLECTED_FROM_AIRPORT' &&
              f.status !== 'DELIVERED_TO_CLIENT' &&
              f.status !== 'SHIPMENT_AT_WAREHOUSE' &&
              f.status !== 'COMPLETED'
            ).length,
            icon: TrendingUp,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('In Progress Files', clearanceFilesOnly.filter((f: ShipmentFile) =>
              f.status !== 'WAITING_FOR_DECLARATION' &&
              f.status !== 'ASSIGNED_TO_DECLARANT' &&
              f.status !== 'DECLARANT_ACKNOWLEDGED' &&
              f.status !== 'WAITING_FOR_FINAL_ASSESSMENT' &&
              f.status !== 'DECLARATION_DONE' &&
              f.status !== 'CARGO_COLLECTED_FROM_AIRPORT' &&
              f.status !== 'DELIVERED_TO_CLIENT' &&
              f.status !== 'SHIPMENT_AT_WAREHOUSE' &&
              f.status !== 'COMPLETED'
            )),
          },
          {
            title: 'Completed',
            value: clearanceFilesOnly.filter((f: ShipmentFile) =>
              f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
              f.status === 'DELIVERED_TO_CLIENT' ||
              f.status === 'SHIPMENT_AT_WAREHOUSE' ||
              f.status === 'COMPLETED'
            ).length,
            icon: CheckCircle,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Completed Files', clearanceFilesOnly.filter((f: ShipmentFile) =>
              f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
              f.status === 'DELIVERED_TO_CLIENT' ||
              f.status === 'SHIPMENT_AT_WAREHOUSE' ||
              f.status === 'COMPLETED'
            )),
          },
          {
            title: 'Pending Approvals',
            value: approvalTasks.length,
            icon: DollarSign,
            color: 'amber' as const,
            clickable: true,
            onClick: () => navigate('petty-cash'),
          },
        ];
      case 'declarant':
        const myFiles = files.filter((f: ShipmentFile) => f.assignedDeclarantId === user.id);
        const waitingAssessment = files.filter((f: ShipmentFile) =>
          f.assignedDeclarantId === user.id &&
          f.status === 'WAITING_FOR_FINAL_ASSESSMENT'
        );
        const declarationDone = files.filter((f: ShipmentFile) =>
          f.assignedDeclarantId === user.id &&
          (f.status === 'TAXES_PAID' || f.status === 'READY_FOR_OPERATIONS')
        );
        return [
          {
            title: 'My Files',
            value: myFiles.length,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('My Assigned Files', myFiles),
          },
          {
            title: 'Waiting Assessment',
            value: waitingAssessment.length,
            icon: Clock,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Waiting Assessment', waitingAssessment),
          },
          {
            title: 'Declaration Completed',
            value: declarationDone.length,
            icon: CheckCircle,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Declaration Completed', declarationDone),
          },
        ];
      case 'operations_manager':
        return [
          ...commonStats,
          {
            title: 'Pending Approvals',
            value: approvalTasks.length,
            icon: DollarSign,
            color: 'red' as const,
            clickable: true,
            onClick: () => navigate('petty-cash'),
          },
        ];
      case 'operation_clerk':
        const myOperationFiles = files.filter((f: ShipmentFile) => f.assignedOperationClerkId === user.id);
        const pendingPermits = files.filter((f: ShipmentFile) =>
          f.assignedOperationClerkId === user.id &&
          f.status === 'WAITING_FOR_PERMIT_PAYMENTS'
        );
        const readyForDelivery = files.filter((f: ShipmentFile) =>
          f.assignedOperationClerkId === user.id &&
          f.status === 'SWISSPORT_CHARGES_PAID'
        );
        return [
          {
            title: 'My Files',
            value: myOperationFiles.length,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('My Operation Files', myOperationFiles),
          },
          {
            title: 'Pending Permits',
            value: pendingPermits.length,
            icon: FileText,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Pending Permits', pendingPermits),
          },
          {
            title: 'Ready for Delivery',
            value: readyForDelivery.length,
            icon: Truck,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Ready for Delivery', readyForDelivery),
          },
        ];
      case 'coo':
        return [
          ...commonStats,
          {
            title: 'Pending COO Approvals',
            value: approvalTasks.length,
            icon: DollarSign,
            color: 'red' as const,
            clickable: true,
            onClick: () => navigate('petty-cash'),
          },
        ];
      case 'hr_manager':
        const driverRequestedFiles = files.filter((f: ShipmentFile) => f.status === 'DRIVER_REQUESTED');
        return [
          {
            title: 'Total Drivers',
            value: 5,
            icon: Users,
            color: 'blue' as const,
            clickable: true,
            onClick: () => navigate('drivers'),
          },
          {
            title: 'Available',
            value: 3,
            icon: CheckCircle,
            color: 'green' as const,
            clickable: true,
            onClick: () => navigate('drivers'),
          },
          {
            title: 'On Job',
            value: 2,
            icon: Truck,
            color: 'amber' as const,
            clickable: true,
            onClick: () => navigate('drivers'),
          },
          {
            title: 'Pending Requests',
            value: driverRequestedFiles.length,
            icon: FileText,
            color: 'red' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Requesting Drivers', driverRequestedFiles),
          },
          {
            title: 'Pending Approvals',
            value: approvalTasks.length,
            icon: DollarSign,
            color: 'purple' as const,
            clickable: true,
            onClick: () => navigate('petty-cash'),
          },
        ];
      case 'finance_manager':
        return [
          ...commonStats,
          {
            title: 'Pending Approvals',
            value: approvalTasks.length,
            icon: DollarSign,
            color: 'red' as const,
            clickable: true,
            onClick: () => navigate('petty-cash'),
          },
        ];
      case 'accounts_clerk':
        return [
          ...commonStats,
          {
            title: 'Files to Invoice',
            value: files.filter((file: ShipmentFile) => !file.clientInvoiceUrl).length,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => navigate('accounts'),
          },
        ];
      case 'cashier':
        return [
          ...commonStats,
          {
            title: 'Pending Payments',
            value: approvalTasks.length,
            icon: DollarSign,
            color: 'red' as const,
            clickable: true,
            onClick: () => navigate('petty-cash'),
          },
          {
            title: 'Daily Cash Balance',
            value: 'Open / Close',
            icon: DollarSign,
            color: 'blue' as const,
            clickable: true,
            onClick: () => navigate('accounts'),
          },
        ];
      case 'driver':
        const myDriverFiles = files.filter((f: ShipmentFile) => f.assignedDriverId === user.id);
        const pendingPickup = files.filter((f: ShipmentFile) =>
          f.assignedDriverId === user.id &&
          f.status === 'DRIVER_ASSIGNED'
        );
        const inTransit = files.filter((f: ShipmentFile) =>
          f.assignedDriverId === user.id &&
          (f.status === 'DRIVER_COLLECTING_CARGO' || f.status === 'CARGO_COLLECTED_FROM_ICD' || f.status === 'CARGO_COLLECTED_FROM_AIRPORT')
        );
        const delivered = files.filter((f: ShipmentFile) =>
          f.assignedDriverId === user.id &&
          f.status === 'DELIVERED_TO_CLIENT'
        );
        return [
          {
            title: 'My Deliveries',
            value: myDriverFiles.length,
            icon: Truck,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('My Delivery Files', myDriverFiles),
          },
          {
            title: 'Pending Pickup',
            value: pendingPickup.length,
            icon: Clock,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Pending Pickup', pendingPickup),
          },
          {
            title: 'In Transit',
            value: inTransit.length,
            icon: TrendingUp,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files In Transit', inTransit),
          },
          {
            title: 'Delivered',
            value: delivered.length,
            icon: CheckCircle,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Delivered Files', delivered),
          },
        ];
      case 'shipping_line_clerk':
        const seaImportFiles = files.filter((f: ShipmentFile) =>
          f.transportMode === 'SEA' && (f.shipmentType === 'IMPORT' || f.shipmentType === 'POST ENTRY')
        );
        const seaExportFiles = files.filter((f: ShipmentFile) =>
          f.transportMode === 'SEA' && (f.shipmentType === 'EXPORT' || f.shipmentType === 'RE-EXPORT')
        );
        const pendingBLFiles = files.filter((f: ShipmentFile) =>
          f.transportMode === 'SEA' &&
          (f.status === 'PROCESSING_DELIVERY_ORDER' || f.status === 'WAITING_FOR_DO_PAYMENT')
        );
        const readyForCollection = files.filter((f: ShipmentFile) =>
          f.transportMode === 'SEA' &&
          f.status === 'DELIVERY_ORDER_READY'
        );
        return [
          {
            title: 'SEA Imports',
            value: seaImportFiles.length,
            icon: Ship,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('SEA Import Files', seaImportFiles),
          },
          {
            title: 'SEA Exports',
            value: seaExportFiles.length,
            icon: Ship,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('SEA Export Files', seaExportFiles),
          },
          {
            title: 'Pending B/L',
            value: pendingBLFiles.length,
            icon: FileText,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Pending Bill of Lading', pendingBLFiles),
          },
          {
            title: 'Ready for Collection',
            value: readyForCollection.length,
            icon: CheckCircle,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Ready for Collection', readyForCollection),
          },
        ];
      case 'permits_clerk':
        const pendingPermitsFiles = files.filter((f: ShipmentFile) =>
          (!!f.requiredPermits?.length && !f.permitsDoneAt) || !!f.permitInvoiceUrl ||
          f.status === 'WAITING_FOR_PERMIT' || f.status === 'WAITING_FOR_PERMITS' || f.status === 'WAITING_FOR_PERMIT_PAYMENTS'
        );
        const permitsApproved = files.filter((f: ShipmentFile) =>
          !!f.permitsDoneAt || f.status === 'PERMITS_DONE' || f.status === 'PERMIT_PAYMENTS_DONE'
        );
        const pendingInspection = files.filter((f: ShipmentFile) =>
          f.status === 'SHIPMENT_UNDER_VERIFICATION'
        );
        return [
          {
            title: 'Total Files',
            value: stats.totalFiles,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('All Files', files),
          },
          {
            title: 'Pending Permits',
            value: pendingPermitsFiles.length,
            icon: Clock,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Pending Permits', pendingPermitsFiles),
          },
          {
            title: 'Permits Approved',
            value: permitsApproved.length,
            icon: CheckCircle,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files with Approved Permits', permitsApproved),
          },
          {
            title: 'Pending Inspection',
            value: pendingInspection.length,
            icon: AlertCircle,
            color: 'red' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Pending Inspection', pendingInspection),
          },
        ];
      case 'delivery_clerk':
        const readyForDeliveryFiles = dashboardFiles.filter((f: ShipmentFile) =>
          f.status === 'OPERATIONS_DONE' || f.status === 'CARGO_CLEARED' || f.status === 'MOVED_TO_DELIVERY' || f.status === 'COMMERCIAL_APPROVED'
        );
        const inDelivery = dashboardFiles.filter((f: ShipmentFile) =>
          f.status === 'DRIVER_REQUESTED' || f.status === 'DRIVER_ASSIGNED' || f.status === 'DRIVER_COLLECTING_CARGO' || f.status === 'CARGO_COLLECTED_FROM_ICD' || f.status === 'CARGO_COLLECTED_FROM_AIRPORT' || f.status === 'SHIPMENT_AT_WAREHOUSE'
        );
        const deliveredFiles = dashboardFiles.filter((f: ShipmentFile) =>
          f.status === 'DELIVERED_TO_CLIENT'
        );
        return [
          {
            title: 'Total Files',
            value: dashboardFiles.length,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Delivery Files', dashboardFiles),
          },
          {
            title: 'Ready for Delivery',
            value: readyForDeliveryFiles.length,
            icon: Truck,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Ready for Delivery', readyForDeliveryFiles),
          },
          {
            title: 'Out for Delivery',
            value: inDelivery.length,
            icon: TrendingUp,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Out for Delivery', inDelivery),
          },
          {
            title: 'Delivered',
            value: deliveredFiles.length,
            icon: CheckCircle,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Delivered Files', deliveredFiles),
          },
        ];
      case 'commercial_manager':
        const importFiles = files.filter((f: ShipmentFile) => f.shipmentType === 'IMPORT' || f.shipmentType === 'POST ENTRY');
        const exportFiles = files.filter((f: ShipmentFile) => f.shipmentType === 'EXPORT' || f.shipmentType === 'RE-EXPORT');
        const transitFiles = files.filter((f: ShipmentFile) => f.shipmentType === 'TRANSIT');
        return [
          {
            title: 'Import Files',
            value: importFiles.length,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Import Files', importFiles),
          },
          {
            title: 'Export Files',
            value: exportFiles.length,
            icon: TrendingUp,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Export Files', exportFiles),
          },
          {
            title: 'Transit Files',
            value: transitFiles.length,
            icon: Truck,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Transit Files', transitFiles),
          },
          {
            title: 'Completed',
            value: stats.completedFiles,
            icon: CheckCircle,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Completed Files', files.filter((f: ShipmentFile) =>
              f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
              f.status === 'DELIVERED_TO_CLIENT' ||
              f.status === 'SHIPMENT_AT_WAREHOUSE' ||
              f.status === 'COMPLETED'
            )),
          },
        ];
      case 'managing_director':
        const thisMonthFiles = files.filter((f: ShipmentFile) => {
          const fileDate = new Date(f.createdAt);
          const now = new Date();
          return fileDate.getMonth() === now.getMonth() && fileDate.getFullYear() === now.getFullYear();
        });
        const thisWeekFiles = files.filter((f: ShipmentFile) => {
          const fileDate = new Date(f.createdAt);
          const now = new Date();
          const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          return fileDate >= weekAgo;
        });
        return [
          {
            title: 'Total Files',
            value: stats.totalFiles,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('All Files', files),
          },
          {
            title: 'This Month',
            value: thisMonthFiles.length,
            icon: Calendar,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files This Month', thisMonthFiles),
          },
          {
            title: 'This Week',
            value: thisWeekFiles.length,
            icon: TrendingUp,
            color: 'purple' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files This Week', thisWeekFiles),
          },
          {
            title: 'Completed',
            value: stats.completedFiles,
            icon: CheckCircle,
            color: 'amber' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Completed Files', files.filter((f: ShipmentFile) =>
              f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
              f.status === 'DELIVERED_TO_CLIENT' ||
              f.status === 'SHIPMENT_AT_WAREHOUSE' ||
              f.status === 'COMPLETED'
            )),
          },
        ];
      case 'administrator':
        const todayFiles = files.filter((f: ShipmentFile) => {
          const fileDate = new Date(f.createdAt);
          const today = new Date();
          return fileDate.toDateString() === today.toDateString();
        });
        const errorFiles = files.filter((f: ShipmentFile) =>
          f.status.includes('ERROR') || f.status.includes('FAILED')
        );
        return [
          {
            title: 'Total Files',
            value: stats.totalFiles,
            icon: FileText,
            color: 'blue' as const,
            clickable: true,
            onClick: () => showFilteredFiles('All Files', files),
          },
          {
            title: 'Today\'s Files',
            value: todayFiles.length,
            icon: Calendar,
            color: 'green' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files Created Today', todayFiles),
          },
          {
            title: 'System Errors',
            value: errorFiles.length,
            icon: AlertCircle,
            color: 'red' as const,
            clickable: true,
            onClick: () => showFilteredFiles('Files with Errors', errorFiles),
          },
          {
            title: 'Active Users',
            value: 25,
            icon: Users,
            color: 'purple' as const,
            clickable: true,
            onClick: () => navigate('user-management'),
          },
        ];
      default:
        return commonStats;
    }
  };

  const dashboardFiles = user?.role === 'shipping_line_clerk'
    ? scopedFiles.filter((file) => file.transportMode === 'SEA')
    : user?.role === 'delivery_clerk'
      ? scopedFiles.filter(isDeliveryWorkflowFile)
      : scopedFiles;
  const recentFiles = [...dashboardFiles]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);
  const hiddenForPermitsClerk = (status: string) => user?.role === 'permits_clerk' && /SWISSPORT|DELIVERY.?ORDER|RELEASE.?ORDER/i.test(status);

  const getQuickActions = () => {
    if (!user) return [];

    const actions: { label: string; onClick: () => void; icon: React.ElementType; color: string }[] = [];

    if (user.role === 'documentation_officer' || user.role === 'administrator') {
      actions.push({
        label: 'Open New File',
        onClick: () => navigate('files/open'),
        icon: FileText,
        color: 'bg-blue-500',
      });
    }

    if (user.role === 'declaration_manager' || user.role === 'administrator') {
      actions.push({
        label: 'Assign Declarants',
        onClick: () => navigate('declaration'),
        icon: Users,
        color: 'bg-purple-500',
      });
    }

    if (user.role === 'operations_manager' || user.role === 'operation_clerk') {
      actions.push({
        label: 'Requests',
        onClick: () => navigate('petty-cash'),
        icon: DollarSign,
        color: 'bg-green-500',
      });
    }

    if (user.role === 'hr_manager') {
      actions.push({
        label: 'Manage Drivers',
        onClick: () => navigate('drivers'),
        icon: Truck,
        color: 'bg-amber-500',
      });
    }

    return actions;
  };

  const canViewClerkWorkflowOverview = !!user && [
    'operations_manager',
    'commercial_manager',
    'coo',
    'managing_director',
  ].includes(user.role);
  const seaFiles = files.filter((file) => file.transportMode === 'SEA');
  const permitPendingFiles = files.filter((file) =>
    (!!file.requiredPermits?.length && !file.permitsDoneAt) || !!file.permitInvoiceUrl ||
    file.status === 'WAITING_FOR_PERMIT' ||
    file.status === 'WAITING_FOR_PERMITS' ||
    file.status === 'WAITING_FOR_PERMIT_PAYMENTS'
  );
  const permitPaymentsPendingCompletion = files.filter((file) =>
    file.status === 'PERMIT_PAYMENTS_DONE' ||
    !!file.requiredPermits?.some((permit) => !!permit.paidAt && !permit.permitApprovedAt)
  );
  const permitsDoneFiles = files.filter((file) => !!file.permitsDoneAt || file.status === 'PERMITS_DONE');
  const pendingShippingLineFiles = seaFiles.filter((file) =>
    !file.deliveryOrderDocumentUrl
  );
  const shippingLineReadyFiles = seaFiles.filter((file) => !!file.deliveryOrderDocumentUrl);
  const doPaymentPendingFiles = seaFiles.filter((file) => !!file.doPaymentRequestInvoiceUrl && file.doPaymentRequestStatus === 'PENDING');
  const doAwaitingUploadFiles = seaFiles.filter((file) => file.doPaymentRequestStatus === 'PAID' && !file.deliveryOrderDocumentUrl);
  const paymentFlowFor = (file: ShipmentFile) => [
    ...(hasPortChargesRequest(file) ? [file.portChargesPayment] : []),
    ...(hasSwissportChargesRequest(file) ? [file.swissportChargesPayment] : []),
    ...(file.doChargesInvoiceUrl ? [file.deliveryOrderChargesPayment] : []),
    ...(file.doPaymentRequestInvoiceUrl ? [file.deliveryOrderApplicationPayment] : []),
  ];
  const payerSelectionFiles = files.filter((file) => {
    const hasChargeRequest = hasPortChargesRequest(file) || hasSwissportChargesRequest(file) || !!(file.doChargesInvoiceUrl || file.doPaymentRequestInvoiceUrl);
    return hasChargeRequest && paymentFlowFor(file).some((flow) => !flow?.payer);
  });
  const approvalTasks = useMemo(() => {
    if (!user) return [];
    const tasks: Array<{ id: string; title: string; fileId?: string; fileNumber?: string; description: string; status: string; route: AppRoute; action?: 'tax-reflected'; createdAt: Date | string }> = [];
    const actionFiles = ['contact_person', 'customer'].includes(user.role) ? scopedFiles : files;
    const pettyCashStatuses: Record<string, string[]> = {
      hr_manager: ['PENDING_HR_APPROVAL'],
      operations_manager: ['PENDING_MANAGER_APPROVAL'],
      declaration_manager: ['PENDING_DECLARATION_MANAGER_APPROVAL'],
      coo: ['PENDING_COO_APPROVAL'],
      finance_manager: ['APPROVED_BY_COO', 'COO_DIRECT_TO_FINANCE', 'PENDING_FINANCE', 'ON_QUEUE'],
      cashier: ['PENDING_PAYMENT'],
    };

    pettyCashRequests.forEach((request) => {
      const assignedLineManager = getUserCategory(user) === 'manager' &&
        request.status === 'PENDING_MANAGER_APPROVAL' && request.managerId === user.id;
      if (request.requestedBy === user.id || (!assignedLineManager && !pettyCashStatuses[user.role]?.includes(request.status))) return;
      tasks.push({
        id: `fund-${request.id}`,
        title: `Fund request ${request.requestNumber}`,
        fileId: request.fileId,
        fileNumber: files.find((file) => file.id === request.fileId)?.fileNumber || request.file?.fileNumber,
        description: `${request.requester?.name || 'Staff member'} · ${request.currency} ${request.amount.toLocaleString()} · ${request.description}`,
        status: request.status.replace(/_/g, ' '),
        route: 'petty-cash',
        createdAt: request.createdAt,
      });
    });

    const declarationStages = [
      { label: 'Taxes', flowKey: 'taxPaymentFlow' as const },
      { label: 'Wharfage', flowKey: 'wharfagePaymentFlow' as const },
    ];
    actionFiles.forEach((file) => {
      if (user.role === 'shipping_line_clerk' && file.transportMode !== 'SEA') return;
      if (user.role === 'operation_clerk' && file.assignedOperationClerkId === user.id && !file.additionalChargesDecision) {
        tasks.push({
          id: `additional-charge-decision-${file.id}`,
          title: `Additional charges · ${file.fileNumber}`,
          fileId: file.id,
          fileNumber: file.fileNumber,
          description: 'Select each applicable charge or mark no additional charges.',
          status: 'PENDING OPERATIONS CLERK',
          route: 'files/:id',
          createdAt: file.updatedAt,
        });
      }
      const addPermitPaymentTask = (id: string, name: string, status: string, createdAt: Date, requestedBy?: string) => {
        const assignedContact = isDeclarationPaymentContact(user, file, requestedBy);
        // The shared payer inbox below owns this step so it remains actionable
        // even when this session has no local copy of the permit invoice.
        if (assignedContact && ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(status)) return;
        const stage =
          (user.role === 'permits_clerk' && (file.assignedPermitsClerkId === user.id || requestedBy === user.id) && ['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(status)) ||
          (user.role === 'operations_manager' && status === 'OFFICE_PENDING_OPERATIONS') ||
          (user.role === 'coo' && status === 'OFFICE_PENDING_COO') ||
          (user.role === 'finance_manager' && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(status)) ||
          (user.role === 'cashier' && ['OFFICE_ON_QUEUE', 'OFFICE_READY_FOR_CASHIER'].includes(status));
        if (!stage) return;
        tasks.push({
          id: `permit-payment-${file.id}-${id}`,
          title: `Permit payment · ${file.fileNumber}`,
          fileId: file.id,
          fileNumber: file.fileNumber,
          description: status === 'PENDING_CONTACT_PERSON' ? `${name} · Contact Person selects who pays`
            : status === 'CLIENT_PAYMENT_PENDING' ? `${name} · Contact Person reports client payment`
              : status === 'CLIENT_PROOF_SUBMITTED' ? `${name} · Permits Clerk confirms payment is reflected`
                : status === 'OFFICE_PAYMENT_AWAITING_REFLECTION' ? `${name} · Permits Clerk confirms office payment is reflected`
                : status === 'OFFICE_PENDING_OPERATIONS' ? `${name} · Operations Manager review`
                  : status === 'OFFICE_PENDING_COO' ? `${name} · COO review`
                    : status === 'OFFICE_ON_QUEUE' && user.role === 'cashier' ? `${name} · Queued; Finance Manager release required`
                      : status === 'OFFICE_READY_FOR_CASHIER' ? `${name} · Cashier confirms payment`
                        : `${name} · Finance Manager payment decision`,
          status: status.replace(/_/g, ' '),
          route: 'files/:id',
          createdAt,
        });
      };

      (file.requiredPermits || []).filter((permit) => !!permit.invoiceUrl && (!permit.paidAt || ['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(permit.paymentFlow?.status || ''))).forEach((permit) => {
        addPermitPaymentTask(permit.id, permit.name, permit.paymentFlow?.status || 'PENDING_CONTACT_PERSON', permit.invoiceUploadedAt || file.updatedAt, permit.paymentFlow?.requestedBy);
      });

      // Older files store a single permit invoice directly on the shipment record.
      const legacyStatus = file.permitPaymentFlow?.status || (file.permitPaymentsDoneAt || file.status === 'PERMIT_PAYMENTS_DONE' ? 'PAID' : 'PENDING_CONTACT_PERSON');
      if (!(file.requiredPermits || []).some((permit) => permit.invoiceUrl) && file.permitInvoiceUrl && file.status !== 'PERMIT_PAYMENTS_DONE' && legacyStatus !== 'PAID') {
        addPermitPaymentTask('legacy', 'Permit', legacyStatus, file.updatedAt, file.permitPaymentFlow?.requestedBy);
      }

      declarationStages.filter(({ label }) => label !== 'Wharfage' || file.transportMode === 'SEA').forEach(({ label, flowKey }) => {
        const flow = file[flowKey];
        if (!flow?.status) return;
        if (label === 'Taxes' && file.taxPaymentConfirmed) return;
        const flowStatus = isDeclarationClientPaymentAwaitingConfirmation(flow) ? 'CLIENT_PROOF_SUBMITTED' : flow.status;
        const isOwner = flow.requestedBy === user.id;
        const isAssignedDeclarant = user.role === 'declarant' && (
          file.assignedDeclarantId === user.id || file.declarationWorkStartedBy === user.id
        );
        const assignedContact = isDeclarationPaymentContact(user, file, flow.requestedBy);
        const roleStage =
          (user.role === 'declaration_manager' && ['PENDING_DECLARATION_MANAGER', 'CLIENT_PROOF_SUBMITTED'].includes(flowStatus)) ||
          (['documentation_officer', 'declarant', 'contact_person'].includes(user.role) && assignedContact && ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(flowStatus)) ||
          (user.role === 'declarant' && (isOwner || isAssignedDeclarant) && flowStatus === 'CLIENT_PROOF_SUBMITTED') ||
          (user.role === 'coo' && flowStatus === 'OFFICE_PENDING_COO') ||
          (user.role === 'finance_manager' && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(flowStatus)) ||
          (user.role === 'cashier' && ['OFFICE_ON_QUEUE', 'OFFICE_READY_FOR_CASHIER'].includes(flowStatus));
        if (!roleStage) return;
        const action = flowStatus === 'PENDING_CONTACT_PERSON' ? 'Select payer'
          : flowStatus === 'CLIENT_PAYMENT_PENDING' ? 'Client payment is pending; contact person can report paid'
            : flowStatus === 'CLIENT_PROOF_SUBMITTED' ? `Confirm ${label.toLowerCase()} paid (proof is attached or payment was reported)`
              : flowStatus === 'PENDING_DECLARATION_MANAGER' ? 'Review declaration request'
                : flowStatus === 'OFFICE_PENDING_COO' ? 'Review office payment'
              : flowStatus === 'OFFICE_PENDING_FINANCE' ? 'Queue, pay, or approve for Cashier'
                : flowStatus === 'OFFICE_ON_QUEUE' ? (user.role === 'cashier' ? 'Queued · waiting for Finance release' : 'Queued · Finance can pay or approve for Cashier')
                  : 'Confirm payment done';
        tasks.push({
          id: `${flowKey}-${file.id}`,
          title: `${label} payment · ${file.fileNumber}`,
          fileId: file.id,
          fileNumber: file.fileNumber,
          description: action,
          status: flowStatus === 'CLIENT_PROOF_SUBMITTED' ? 'AWAITING DECLARANT CONFIRMATION' : flowStatus.replace(/_/g, ' '),
          route: 'files/:id',
          action: label === 'Taxes' && flowStatus === 'CLIENT_PROOF_SUBMITTED' ? 'tax-reflected' : undefined,
          createdAt: flow.requestedAt || file.updatedAt,
        });
      });

      const chargeStages = [
        { label: 'Port charges', flow: file.portChargesPayment, available: hasPortChargesRequest(file) },
        { label: 'Swissport charges', flow: file.swissportChargesPayment, available: hasSwissportChargesRequest(file) },
        { label: 'Delivery Order charges', flow: file.deliveryOrderChargesPayment, available: !!file.doChargesAmount || !!file.deliveryOrderChargesPayment?.status },
        { label: 'Delivery Order payment', flow: file.deliveryOrderApplicationPayment, available: !!file.doPaymentRequestInvoiceUrl },
      ];
      chargeStages.forEach(({ label, flow, available }) => {
        if (!available || !flow?.status) return;
        const assignedContact = isDeclarationPaymentContact(user, file, flow.requestedBy);
        const assignedStage =
          (assignedContact && ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(flow.status)) ||
          (user.role === 'operations_manager' && flow.status === 'OFFICE_PENDING_OPERATIONS') ||
          (user.role === 'coo' && flow.status === 'OFFICE_PENDING_COO') ||
          (user.role === 'finance_manager' && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(flow.status)) ||
          (user.role === 'cashier' && ['OFFICE_ON_QUEUE', 'OFFICE_READY_FOR_CASHIER'].includes(flow.status));
        if (!assignedStage) return;
        tasks.push({
          id: `charge-${label}-${file.id}`,
          title: `${label} · ${file.fileNumber}`,
          fileId: file.id,
          fileNumber: file.fileNumber,
          description: flow.status === 'PENDING_CONTACT_PERSON' ? 'Select who will pay this charge'
            : flow.status === 'CLIENT_PAYMENT_PENDING' ? 'Attach payment proof and mark paid'
              : flow.status === 'OFFICE_PENDING_OPERATIONS' ? 'Operations Manager review'
            : flow.status === 'OFFICE_PENDING_COO' ? 'COO review'
              : flow.status === 'OFFICE_PENDING_FINANCE' ? 'Finance payment prioritization'
                : flow.status === 'OFFICE_ON_QUEUE' ? (user.role === 'cashier' ? 'Queued · awaiting Finance Manager release' : 'Queue · Finance Manager decision required')
                  : flow.status === 'OFFICE_READY_FOR_CASHIER' ? 'Cashier payment confirmation' : 'Finance payment decision',
          status: flow.status.replace(/_/g, ' '),
          route: 'files/:id',
          createdAt: file.updatedAt,
        });
      });

      (file.additionalCharges || []).forEach((charge) => {
        const flow = charge.paymentFlow;
        if (!flow?.status) return;
        const assignedContact = isDeclarationPaymentContact(user, file, flow.requestedBy);
        const assignedStage =
          (assignedContact && ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(flow.status)) ||
          (user.role === 'operations_manager' && flow.status === 'OFFICE_PENDING_OPERATIONS') ||
          (user.role === 'coo' && flow.status === 'OFFICE_PENDING_COO') ||
          (user.role === 'finance_manager' && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(flow.status)) ||
          (user.role === 'cashier' && ['OFFICE_ON_QUEUE', 'OFFICE_READY_FOR_CASHIER'].includes(flow.status)) ||
          (user.role === 'operation_clerk' && file.assignedOperationClerkId === user.id && flow.status === 'PAID' && !flow.operationsPaymentConfirmedAt);
        if (!assignedStage) return;
        const title = charge.type.replaceAll('_', ' ');
        tasks.push({
          id: `additional-charge-${charge.id}`,
          title: `${title} · ${file.fileNumber}`,
          fileId: file.id,
          fileNumber: file.fileNumber,
          description: flow.status === 'PENDING_CONTACT_PERSON' ? 'Select who will pay this charge'
            : flow.status === 'CLIENT_PAYMENT_PENDING' ? 'Attach payment proof and mark paid'
              : flow.status === 'PAID' ? 'Review payment proof and select Payments Confirmed'
                : flow.status === 'OFFICE_PENDING_OPERATIONS' ? 'Operations Manager review'
                  : flow.status === 'OFFICE_PENDING_COO' ? 'COO review'
                    : flow.status === 'OFFICE_PENDING_FINANCE' ? 'Finance payment decision'
                      : flow.status === 'OFFICE_ON_QUEUE' ? (user.role === 'cashier' ? 'Queued · awaiting Finance Manager release' : 'Finance Manager payment decision')
                        : 'Cashier payment confirmation',
          status: flow.status.replace(/_/g, ' '),
          route: 'files/:id',
          createdAt: flow.requestedAt || file.updatedAt,
        });
      });

      if (user.role === 'shipping_line_clerk' && file.transportMode === 'SEA' && !file.deliveryOrderDocumentUrl) {
        tasks.push({
          id: `delivery-order-${file.id}`,
          title: `Delivery Order required · ${file.fileNumber}`,
          fileId: file.id,
          fileNumber: file.fileNumber,
          description: file.releaseOrderUrl ? 'Release Order is uploaded; submit the Delivery Order.' : 'SEA shipment requires a Delivery Order.',
          status: file.releaseOrderUrl ? 'WAITING FOR DELIVERY ORDER' : 'DELIVERY ORDER REQUIRED',
          route: 'shipping-line',
          createdAt: file.updatedAt,
        });
      }
    });

    return tasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [user, pettyCashRequests, files, scopedFiles]);
  const officeChargeFilesAt = (status: string) => files.filter((file) => paymentFlowFor(file).some((flow) => flow?.payer === 'OFFICE' && flow.status === status));
  const officeChargeOpsPending = officeChargeFilesAt('OFFICE_PENDING_OPERATIONS');
  const officeChargeCooPending = officeChargeFilesAt('OFFICE_PENDING_COO');
  const officeChargeFinancePending = officeChargeFilesAt('OFFICE_PENDING_FINANCE');
  const clerkWorkflowOverview = [
    {
      title: 'Permits Pending', value: permitPendingFiles.length, icon: Clock, color: 'amber' as const,
      onClick: () => showFilteredFiles('Permits Pending', permitPendingFiles),
    },
    {
      title: 'Permit Payments Confirmed', value: permitPaymentsPendingCompletion.length, icon: DollarSign, color: 'purple' as const,
      onClick: () => showFilteredFiles('Permit Payments Confirmed', permitPaymentsPendingCompletion),
    },
    {
      title: 'Permits Complete', value: permitsDoneFiles.length, icon: CheckCircle, color: 'green' as const,
      onClick: () => showFilteredFiles('Permits Complete', permitsDoneFiles),
    },
    {
      title: 'SEA Shipments', value: seaFiles.length, icon: Ship, color: 'blue' as const,
      onClick: () => showFilteredFiles('SEA Shipments', seaFiles),
    },
    {
      title: 'Delivery Orders Pending', value: pendingShippingLineFiles.length, icon: FileText, color: 'amber' as const,
      onClick: () => showFilteredFiles('Delivery Orders Pending', pendingShippingLineFiles),
    },
    {
      title: 'Charge Payer Selection', value: payerSelectionFiles.length, icon: DollarSign, color: 'amber' as const,
      onClick: () => showFilteredFiles('Charge Payer Selection', payerSelectionFiles),
    },
    {
      title: 'Office Charges: Operations Review', value: officeChargeOpsPending.length, icon: Clock, color: 'purple' as const,
      onClick: () => showFilteredFiles('Office Charges: Operations Review', officeChargeOpsPending),
    },
    {
      title: 'Office Charges: COO Review', value: officeChargeCooPending.length, icon: Clock, color: 'purple' as const,
      onClick: () => showFilteredFiles('Office Charges: COO Review', officeChargeCooPending),
    },
    {
      title: 'Office Charges: Finance', value: officeChargeFinancePending.length, icon: DollarSign, color: 'blue' as const,
      onClick: () => showFilteredFiles('Office Charges: Finance', officeChargeFinancePending),
    },
    {
      title: 'DO Payment Pending', value: doPaymentPendingFiles.length, icon: Clock, color: 'purple' as const,
      onClick: () => showFilteredFiles('DO Payment Pending', doPaymentPendingFiles),
    },
    {
      title: 'Paid, Awaiting DO Upload', value: doAwaitingUploadFiles.length, icon: FileText, color: 'blue' as const,
      onClick: () => showFilteredFiles('Paid, Awaiting DO Upload', doAwaitingUploadFiles),
    },
    {
      title: 'Ready for Collection', value: shippingLineReadyFiles.length, icon: CheckCircle, color: 'green' as const,
      onClick: () => showFilteredFiles('Delivery Orders Ready for Collection', shippingLineReadyFiles),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-500 mt-1">
            Welcome back, {user?.name}. Here's what's happening today.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Calendar className="w-4 h-4" />
          {new Date().toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {useMemo(() => getRoleSpecificStats(), [user, stats, files, approvalTasks]).map((stat, index) => (
          <StatCard
            key={index}
            title={stat.title}
            value={stat.value}
            icon={stat.icon}
            color={stat.color}
            onClick={(stat as any).onClick}
            clickable={(stat as any).clickable}
          />
        ))}
      </div>

      {user && <PermitPayerApprovalInbox user={user} />}

      {user?.role !== 'delivery_clerk' && <Card>
        <CardHeader>
          <CardTitle>Approvals &amp; Requests Requiring Your Action</CardTitle>
          <CardDescription>Requests assigned to your approval or payment stage. Reviewing one opens its existing workflow so it continues to the next approver.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {approvalTasks.length ? approvalTasks.map((task) => (
            <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">
                  {task.fileId && task.fileNumber ? <><span>{task.title.split(` · ${task.fileNumber}`)[0]} · </span><ShipmentFileLink fileId={task.fileId} fileNumber={task.fileNumber} navigate={navigate} className="font-mono" /></> : task.title}
                </p>
                <p className="break-words text-sm text-slate-600">{task.description}</p>
                <Badge variant="secondary" className="mt-2">{task.status}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {task.action === 'tax-reflected' && task.fileId && (
                  <Button size="sm" className="bg-green-600 text-white hover:bg-green-700" onClick={() => confirmTaxReflected(task.fileId!)}>
                    <CheckCircle className="mr-2 h-4 w-4" />TAX REFLECTED
                  </Button>
                )}
                <Button size="sm" variant={task.action === 'tax-reflected' ? 'outline' : 'default'} onClick={() => navigate(task.route, task.fileId ? { id: task.fileId } : undefined)}>
                  Review request <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          )) : <p className="text-sm text-slate-500">No approvals or requests are waiting for your action.</p>}
        </CardContent>
      </Card>}

      {canViewClerkWorkflowOverview && (
        <section aria-labelledby="clerk-workflow-overview-title" className="space-y-4">
          <div>
            <h2 id="clerk-workflow-overview-title" className="text-lg font-semibold text-gray-900">Permits &amp; Shipping Line Overview</h2>
            <p className="text-sm text-gray-500">Combined workload from the Permits Clerk and Shipping Line Clerk dashboards.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {clerkWorkflowOverview.map((stat) => (
              <StatCard
                key={stat.title}
                title={stat.title}
                value={stat.value}
                icon={stat.icon}
                color={stat.color}
                onClick={stat.onClick}
                clickable
              />
            ))}
          </div>
        </section>
      )}

      {/* Simple Modal for Files */}
      {filteredFilesDialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black bg-opacity-50"
            onClick={() => setFilteredFilesDialog({ ...filteredFilesDialog, open: false })}
          />

          {/* Modal Content */}
          <div className="relative bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[80vh] overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {filteredFilesDialog.transportMode === 'SEA' && <Ship className="w-5 h-5 text-blue-600" />}
                  {filteredFilesDialog.transportMode === 'AIR' && <Plane className="w-5 h-5 text-purple-600" />}
                  {filteredFilesDialog.transportMode === 'ROAD' && <Truck className="w-5 h-5 text-green-600" />}
                  {filteredFilesDialog.transportMode === 'RAIL' && <Train className="w-5 h-5 text-amber-600" />}
                  <h2 className="text-xl font-semibold text-gray-900">{filteredFilesDialog.title}</h2>
                </div>
                <button
                  onClick={() => setFilteredFilesDialog({ ...filteredFilesDialog, open: false })}
                  className="text-gray-400 hover:text-gray-600 text-2xl font-bold"
                >
                  ×
                </button>
              </div>
              <p className="text-sm text-gray-600 mt-1">
                {filteredFilesDialog.files.length} file{filteredFilesDialog.files.length !== 1 ? 's' : ''} found
              </p>
            </div>

            {/* Content */}
            <div className="p-6 overflow-y-auto max-h-[60vh]">
              <div className="space-y-3">
                {filteredFilesDialog.files.length === 0 ? (
                  <div className="text-center py-12 text-gray-500 bg-gray-50 rounded-lg">
                    <FileText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                    <p className="text-lg font-medium text-gray-900">No files found</p>
                    <p className="text-sm mt-1 text-gray-600">There are no files matching this criteria</p>
                  </div>
                ) : (
                  filteredFilesDialog.files.map((file) => (
                    <div
                      key={file.id}
                      onClick={() => {
                        setFilteredFilesDialog({ ...filteredFilesDialog, open: false });
                        navigate('files/:id', { id: file.id });
                      }}
                      className="flex items-center justify-between p-4 bg-gray-50 border-2 border-gray-200 rounded-lg hover:border-blue-400 hover:shadow-md transition-all cursor-pointer hover:bg-white"
                    >
                      <div className="flex items-center gap-4 flex-1">
                        <div className={cn(
                          'w-12 h-12 rounded-lg flex items-center justify-center',
                          file.transportMode === 'SEA' && 'bg-blue-100',
                          file.transportMode === 'AIR' && 'bg-purple-100',
                          file.transportMode === 'ROAD' && 'bg-green-100',
                          file.transportMode === 'RAIL' && 'bg-amber-100'
                        )}>
                          {file.transportMode === 'SEA' && <Ship className="w-6 h-6 text-blue-600" />}
                          {file.transportMode === 'AIR' && <Plane className="w-6 h-6 text-purple-600" />}
                          {file.transportMode === 'ROAD' && <Truck className="w-6 h-6 text-green-600" />}
                          {file.transportMode === 'RAIL' && <Train className="w-6 h-6 text-amber-600" />}
                        </div>
                        <div className="flex-1">
                          <ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-semibold" />
                          <p className="mt-1 text-sm text-gray-600">{file.client?.name} <span className="text-gray-400">·</span> {file.transportMode} <span className="text-gray-400">·</span> {file.shipmentType}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        {(() => {
                          const primaryStatus = user?.role === 'delivery_clerk' ? getDeliveryDisplayStatus(file) : getShipmentDisplayStatus(file);
                          const visibleStatus = user?.role === 'delivery_clerk' ? primaryStatus : hiddenForPermitsClerk(primaryStatus)
                            ? getShipmentDisplayStatuses(file).find((status) => !hiddenForPermitsClerk(status)) || file.status
                            : primaryStatus;
                          return <Badge variant="secondary" className={cn('max-w-full whitespace-normal break-words text-left text-xs font-medium leading-snug', statusColors[visibleStatus as FileStatus] || (visibleStatus.includes('PAID') ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'))} title={formatShipmentStatus(visibleStatus)}>{formatShipmentStatus(visibleStatus)}</Badge>;
                        })()}
                        <ArrowRight className="w-5 h-5 text-gray-400" />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      {getQuickActions().length > 0 && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
          <div className="flex flex-wrap gap-3">
            {getQuickActions().map((action, index) => (
              <Button
                key={index}
                onClick={action.onClick}
                className={cn(
                  'flex items-center gap-2 text-white hover:opacity-90 transition-opacity',
                  action.color
                )}
              >
                <action.icon className="w-4 h-4" />
                {action.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-8">
        {/* Recent Files */}
        <div className={cn(user?.role === 'administrator' ? 'lg:col-span-2' : 'lg:col-span-3')}>
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle>Recent Files</CardTitle>
                <CardDescription>Latest shipment files in the system</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate('dashboard')}>
                View All
              </Button>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {recentFiles.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No files yet</p>
                  </div>
                ) : (
                  recentFiles.map((file) => (
                    <RecentFileCard
                      key={file.id}
                      file={file}
                      onClick={() => navigate('files/:id', { id: file.id })}
                      navigate={navigate}
                      hideShippingStatuses={user?.role === 'permits_clerk'}
                      deliveryOnly={user?.role === 'delivery_clerk'}
                    />
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* System Status - Only visible to administrators */}
        {user?.role === 'administrator' && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>System Status</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                    <span className="text-sm text-gray-600">All systems operational</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full" />
                    <span className="text-sm text-gray-600">Database connected</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full" />
                    <span className="text-sm text-gray-600">Notifications active</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

    </div>
  );
}
