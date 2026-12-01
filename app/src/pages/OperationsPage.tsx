import { useState } from 'react';
import {
  CheckCircle,
  DollarSign,
  Package,
  Ship,
  FileCheck,
  Upload,
  Calendar,
  FileText,
  Clock,
  TrendingUp,
  User as UserIcon,
  ClipboardList,
  Printer,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { useAuthStore } from '@/store/authStore';
import { publishSharedPermitPayerRequest, useFileStore } from '@/store/fileStore';
import { usePettyCashStore } from '@/store/pettyCashStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useDocumentStore } from '@/store/documentStore';
import type { FileStatus, ShipmentFile, User, CargoVerificationForm, VerificationAnswer } from '@/types';
import type { AppRoute } from '@/App';
import { getOperationClerkWorkload } from '@/data/mockData';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { statusColors } from '@/utils/statusColors';
import { formatShipmentStatus, getShipmentDisplayStatus, getShipmentDisplayStatuses, hasPortChargesRequest, hasSwissportChargesRequest, isSwissportChargesPaid } from '@/utils/shipmentStatus';
import { ShipmentChargePaymentPanel } from '@/components/ShipmentChargePaymentPanel';
import { AdditionalChargesPanel } from '@/components/AdditionalChargesPanel';
import { PermitPaymentPanel } from '@/components/PermitPaymentPanel';
import { hasPermitWorkflow, permitsAlreadyCompleted, permitsReadyToProceed } from '@/utils/permitWorkflow';
import { createBrandedPdfFile } from '@/utils/createBrandedPdfFile';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';
import { getDeclarationPaymentContactIds } from '@/utils/declarationPaymentAccess';
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import { accountRequest } from '@/utils/accountApi';

interface WorkloadCardProps {
  clerk: User;
  workload: {
    totalAssigned: number;
    inProgress: number;
    waitingPayments: number;
  };
  onAssign: () => void;
}

function WorkloadCard({ clerk, workload, onAssign }: WorkloadCardProps) {
  const { canManipulateOperationsModule } = useAuthStore();
  const capacity = 15; // Operation clerks can handle more files than declarants
  const utilization = (workload.totalAssigned / capacity) * 100;

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardContent className="p-4">
        <div className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100">
              <span className="text-lg font-bold text-blue-600">
                {clerk.name.split(' ').map(n => n[0]).join('')}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold">{clerk.name}</p>
              <p className="break-all text-sm text-gray-500">{clerk.email}</p>
            </div>
          </div>
          <Badge
            className={cn(
              'shrink-0',
              utilization > 80 ? 'bg-red-100 text-red-700' :
              utilization > 50 ? 'bg-amber-100 text-amber-700' :
              'bg-green-100 text-green-700'
            )}
          >
            {utilization > 80 ? 'Busy' : utilization > 50 ? 'Moderate' : 'Available'}
          </Badge>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-sm mb-1">
              <span className="text-gray-600">Workload</span>
              <span className="font-medium">{workload.totalAssigned}/{capacity}</span>
            </div>
            <Progress value={utilization} className="h-2" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-center">
            <div className="bg-gray-50 rounded-lg p-2">
              <p className="text-lg font-bold">{workload.totalAssigned}</p>
              <p className="text-xs text-gray-500">Total</p>
            </div>
            <div className="bg-blue-50 rounded-lg p-2">
              <p className="text-lg font-bold text-blue-600">{workload.inProgress}</p>
              <p className="text-xs text-gray-500">In Progress</p>
            </div>
            <div className="bg-amber-50 rounded-lg p-2">
              <p className="text-lg font-bold text-amber-600">{workload.waitingPayments}</p>
              <p className="text-xs text-gray-500">Payments</p>
            </div>
          </div>
        </div>

        <Button
          onClick={onAssign}
          variant="outline"
          className="w-full mt-4"
          disabled={!canManipulateOperationsModule()}
        >
          {canManipulateOperationsModule() ? 'Assign File' : 'View Only'}
        </Button>
      </CardContent>
    </Card>
  );
}

interface OperationsPageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

const combinedDamageAnswer = (form?: CargoVerificationForm): VerificationAnswer => {
  if (form?.q1_physicalDamage === 'YES' || form?.q6_internalDamage === 'YES') return 'YES';
  if (form?.q1_physicalDamage === 'NO' && form?.q6_internalDamage === 'NO') return 'NO';
  return form?.q1_physicalDamage || form?.q6_internalDamage || '';
};

const combinedDamageRemarks = (form?: CargoVerificationForm) =>
  [form?.q1_remarks, form?.q6_remarks].filter(Boolean).join(' | ');

const getVerificationQuestions = (file: ShipmentFile, form: CargoVerificationForm) => {
  const showContainerQuestions = file.transportMode !== 'AIR' && file.seaFreightType !== 'LCL';
  return [
    { number: 1, prompt: 'Any damages internally/externally on the cargo?', answer: combinedDamageAnswer(form), remarks: combinedDamageRemarks(form) },
    { number: 2, prompt: 'Are seals or packaging properly intact?', answer: form.q2_sealsIntact, remarks: form.q2_remarks },
    { number: 3, prompt: 'Discrepancies in cargo quantity or references?', answer: form.q3_discrepancyQuantity, remarks: form.q3_remarks },
    { number: 4, prompt: 'Same items as declared in customs entry?', answer: form.q4_sameItemsDeclared, remarks: form.q4_remarks },
    { number: 5, prompt: 'All parts seen (spare parts, logo)?', answer: form.q5_allPartsSeen, remarks: form.q5_remarks },
    { number: 6, prompt: 'Do goods need special attention (packaging)?', answer: form.q7_specialAttention, remarks: form.q7_remarks },
    ...(showContainerQuestions ? [
      { number: 7, prompt: 'Was container locked after verification?', answer: form.q8_containerLocked, remarks: form.q8_remarks },
      { number: 8, prompt: 'Was seal fixed to container?', answer: form.q9_sealFixed, remarks: [form.q9_sealNumber ? `Seal number: ${form.q9_sealNumber}` : '', form.q9_remarks].filter(Boolean).join(' | ') },
    ] : []),
    { number: showContainerQuestions ? 9 : 7, prompt: 'Samples taken by the officer?', answer: form.q10_samplesTaken, remarks: [form.q10_quantity ? `Quantity: ${form.q10_quantity}` : '', form.q10_remarks].filter(Boolean).join(' | ') },
  ];
};

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

const getOperationsFileStatuses = (file: ShipmentFile): FileStatus[] => {
  const current = getShipmentDisplayStatus(file);
  const primary = (current === 'RELEASE_ORDER_RECEIVED' && file.transportMode === 'SEA' && file.releaseOrderUrl && !file.deliveryOrderDocumentUrl
    ? 'WAITING_FOR_DELIVERY_ORDER'
    : current) as FileStatus;
  const additional = getShipmentDisplayStatuses(file).filter((status) => status !== current && status !== primary) as FileStatus[];
  return [primary, ...additional];
};

export function OperationsPage({ navigate }: OperationsPageProps) {
  const { user, hasPermission, canManipulateOperationsModule } = useAuthStore();
  const { files, assignOperationClerk, updateFileStatus, addDocument } = useFileStore();
  const { createRequest } = usePettyCashStore();
  const { addNotification } = useNotificationStore();
  const { uploadDocument, updateDocument, getDocuments } = useDocumentStore();

  const [activeTab, setActiveTab] = useState('all');
  const [selectedFile, setSelectedFile] = useState<ShipmentFile | null>(null);
  const [processDialogOpen, setProcessDialogOpen] = useState(false);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [pettyCashDialogOpen, setPettyCashDialogOpen] = useState(false);
  const [permitsDoneDialogOpen, setPermitsDoneDialogOpen] = useState(false);
  const [etaEtbDialogOpen, setEtaEtbDialogOpen] = useState(false);
  const [deliveryOrderDialogOpen, setDeliveryOrderDialogOpen] = useState(false);
  const [selectedClerk, setSelectedClerk] = useState('');

  const [pettyCashForm, setPettyCashForm] = useState({
    amount: '',
    currency: 'TZS',
    description: '',
  });

  const [etaEtbForm, setEtaEtbForm] = useState({
    eta: '',
    etb: '',
  });

  const [deliveryOrderForm, setDeliveryOrderForm] = useState({
    invoiceFile: null as File | null,
    documentFile: null as File | null,
    dropOffFile: null as File | null,
  });

  const [permitForm, setPermitForm] = useState({
    invoiceFile: null as File | null,
    documentFile: null as File | null,
  });

  const [permitInvoiceDialogOpen, setPermitInvoiceDialogOpen] = useState(false);
  const [permitDocumentDialogOpen, setPermitDocumentDialogOpen] = useState(false);

  // New state for operations uploads
  const [verificationPhotosDialogOpen, setVerificationPhotosDialogOpen] = useState(false);
  const [releaseOrderDialogOpen, setReleaseOrderDialogOpen] = useState(false);
  const [portChargesDialogOpen, setPortChargesDialogOpen] = useState(false);
  const [swissportChargesDialogOpen, setSwissportChargesDialogOpen] = useState(false);
  const [doReviewDialogOpen, setDoReviewDialogOpen] = useState(false); // NEW: DO Review
  const [verificationPhotos, setVerificationPhotos] = useState<File[]>([]);
  const [releaseOrderFile, setReleaseOrderFile] = useState<File | null>(null);
  const [portChargesFile, setPortChargesFile] = useState<File | null>(null);
  const [swissportChargesFile, setSwissportChargesFile] = useState<File | null>(null);
  const [portChargesAmount, setPortChargesAmount] = useState('');
  const [swissportChargesAmount, setSwissportChargesAmount] = useState('');

  // Cargo Verification Form state
  const [verificationFormDialogOpen, setVerificationFormDialogOpen] = useState(false);
  const emptyVerificationForm = (): CargoVerificationForm => ({
    station: '', verificationDate: new Date().toISOString().split('T')[0],
    verificationOfficer: user?.name || '', tansadNo: '',
    q1_physicalDamage: '', q1_remarks: '',
    q2_sealsIntact: '', q2_remarks: '',
    q3_discrepancyQuantity: '', q3_remarks: '',
    q4_sameItemsDeclared: '', q4_remarks: '',
    q5_allPartsSeen: '', q5_remarks: '',
    q6_internalDamage: '', q6_remarks: '',
    q7_specialAttention: '', q7_remarks: '',
    q8_containerLocked: '', q8_remarks: '',
    q9_sealFixed: '', q9_sealNumber: '', q9_remarks: '',
    q10_samplesTaken: '', q10_quantity: '', q10_remarks: '',
    generalRemarks: '', officerName: user?.name || '',
  });
  const [verificationForm, setVerificationForm] = useState<CargoVerificationForm>(emptyVerificationForm());

  const operationClerks = getManagedUsersSnapshot().filter((u: User) => u.role === 'operation_clerk' && u.isActive);
  const canManipulate = canManipulateOperationsModule();
  const fileHasDocument = (file: ShipmentFile, matches: string[]) =>
    file.documents.some((document) => matches.some((match) => document.documentName.toLowerCase().includes(match)));
  const hasReleaseOrder = (file: ShipmentFile) => !!file.releaseOrderUrl || fileHasDocument(file, ['release order']);
  const hasDeliveryOrder = (file: ShipmentFile) => !!file.deliveryOrderDocumentUrl || file.documents.some((document) => {
    const name = document.documentName.toLowerCase();
    return name.includes('delivery order') && !/(invoice|charge|payment|proof|drop.?off)/.test(name);
  });
  const canUploadPortCharges = (file: ShipmentFile) => hasReleaseOrder(file) && hasDeliveryOrder(file);
  const canUploadAirReleaseOrder = (file: ShipmentFile) => file.transportMode !== 'AIR' || (!!file.taxPaymentConfirmed && (
    (file.additionalChargesDecision === 'NO_ADDITIONAL_CHARGES' && !hasSwissportChargesRequest(file)) ||
    (file.additionalChargesDecision === 'ADDITIONAL_CHARGES' && !file.additionalCharges?.some((charge) => charge.type === 'SWISSPORT') && !hasSwissportChargesRequest(file)) ||
    isSwissportChargesPaid(file) || !!file.additionalCharges?.some((charge) => charge.type === 'SWISSPORT' && !!charge.paymentFlow?.operationsPaymentConfirmedAt)
  ));
  const airReleaseOrderBlockReason = (file: ShipmentFile) =>
    !file.taxPaymentConfirmed ? 'Waiting for taxes to be paid' :
    !canUploadAirReleaseOrder(file) ? 'Waiting for selected Swissport charges to be paid and confirmed' :
    'Upload Release Order';
  const hasPortChargesRequestData = (file: ShipmentFile) => hasPortChargesRequest(file) || file.documents.some((document) => {
    const name = document.documentName.toLowerCase();
    return name.includes('port charge');
  });
  const hasCargoVerification = (file: ShipmentFile) =>
    !!file.cargoVerificationCompletedAt || !!file.cargoVerificationForm || !!file.cargoVerificationDocumentUrl;
  const isPermitPaymentConfirmed = (permit: NonNullable<ShipmentFile['requiredPermits']>[number]) =>
    permit.paymentFlow?.status === 'PAYMENT_REFLECTED' || permit.paymentFlow?.status === 'PAID' ||
    (!!permit.paidAt && !permit.paymentFlow?.status);
  const permitsAreComplete = (file: ShipmentFile) => !hasPermitWorkflow(file) || permitsAlreadyCompleted(file);
  const hasPendingPermits = (file: ShipmentFile) => hasPermitWorkflow(file) && !permitsAreComplete(file);
  const canConfirmShipmentChargePayment = (file: ShipmentFile) =>
    user?.role === 'finance_manager' || user?.role === 'cashier' || user?.role === 'operations_manager' ||
    (user?.role === 'operation_clerk' && file.assignedOperationClerkId === user.id);
  const legacyAdditionalChargesComplete = (file: ShipmentFile) =>
    (!hasPortChargesRequest(file) || !!file.portChargesPaidAt || !!file.portChargesPayment?.operationsPaymentConfirmedAt) &&
    (!hasSwissportChargesRequest(file) || isSwissportChargesPaid(file));
  const additionalChargeSelectionComplete = (file: ShipmentFile) => {
    const selectedPaymentsComplete = (file.additionalCharges || []).every((charge) => !!charge.paymentFlow?.operationsPaymentConfirmedAt);
    if (file.additionalChargesDecision === 'NO_ADDITIONAL_CHARGES') return selectedPaymentsComplete && legacyAdditionalChargesComplete(file);
    if (file.additionalChargesDecision !== 'ADDITIONAL_CHARGES') return false;
    const hasLegacyCharge = hasPortChargesRequest(file) || hasSwissportChargesRequest(file);
    return (!!file.additionalCharges?.length || hasLegacyCharge) &&
      selectedPaymentsComplete &&
      legacyAdditionalChargesComplete(file);
  };
  const airSwissportComplete = (file: ShipmentFile) => {
    if (file.additionalChargesDecision === 'NO_ADDITIONAL_CHARGES') return !hasSwissportChargesRequest(file) || isSwissportChargesPaid(file);
    if (file.additionalChargesDecision === 'ADDITIONAL_CHARGES') {
      const selectedSwissport = file.additionalCharges?.some((charge) => charge.type === 'SWISSPORT');
      return selectedSwissport ? file.additionalCharges?.some((charge) => charge.type === 'SWISSPORT' && !!charge.paymentFlow?.operationsPaymentConfirmedAt) : !hasSwissportChargesRequest(file) || isSwissportChargesPaid(file);
    }
    return hasSwissportChargesRequest(file) && isSwissportChargesPaid(file);
  };
  const canMarkAirOperationsDone = (file: ShipmentFile) =>
    additionalChargeSelectionComplete(file) && hasReleaseOrder(file) && airSwissportComplete(file) &&
    hasCargoVerification(file) && permitsAreComplete(file);
  const canMarkSeaOperationsDone = (file: ShipmentFile) =>
    additionalChargeSelectionComplete(file) && (file.seaFreightType !== 'FCL' || !!file.demurrageDecision) && hasReleaseOrder(file) && hasDeliveryOrder(file) && hasCargoVerification(file) && permitsAreComplete(file);
  const seaOperationsBlockReason = (file: ShipmentFile) =>
    hasPendingPermits(file) ? 'WAITING FOR PERMITS' :
    file.seaFreightType === 'FCL' && !file.demurrageDecision ? 'Waiting for Shipping Line Clerk demurrage selection' :
    !additionalChargeSelectionComplete(file) ? 'Record additional charges or select no additional charges' :
    !hasReleaseOrder(file) ? 'Upload Release Order first' :
    !hasDeliveryOrder(file) ? 'WAITING FOR DELIVERY ORDER' :
    !hasCargoVerification(file) ? 'Complete the cargo verification form first' :
    'Select to mark operations completed';
  const airOperationsBlockReason = (file: ShipmentFile) =>
    hasPendingPermits(file) ? 'WAITING FOR PERMITS' :
    !additionalChargeSelectionComplete(file) ? 'Record additional charges or select no additional charges' :
    !airSwissportComplete(file) ? 'Waiting for selected Swissport charges to be paid and confirmed' :
    !hasReleaseOrder(file) ? 'Upload Release Order first' :
    !hasCargoVerification(file) ? 'Complete the cargo verification form first' :
    'Select to mark operations completed';

  const operationFiles = files.filter((f: ShipmentFile) =>
    f.status === 'READY_FOR_OPERATIONS' ||
    f.status === 'TAXES_PAID' ||
    f.status === 'WAITING_FOR_PERMIT' ||
    f.status === 'WAITING_FOR_RELEASE_ORDER' ||
    f.status === 'RELEASE_ORDER_RECEIVED' ||
    f.status === 'WAITING_FOR_DELIVERY_ORDER' ||
    f.status === 'DELIVERY_ORDER_SUBMITTED' ||
    f.status === 'DELIVERY_ORDER_PAYMENTS_DONE' ||
    f.status === 'RECEIVED_BY_CLERK' ||
    f.status === 'WAITING_FOR_WHARFAGE_PAYMENT' ||
    f.status === 'WAITING_FOR_PERMIT_PAYMENTS' ||
    f.status === 'PERMIT_PAYMENTS_DONE' ||
    f.status === 'PERMITS_DONE' ||
    f.status === 'WAITING_FOR_PORT_CHARGES_PAYMENT' ||
    f.status === 'PORT_CHARGES_PAID' ||
    f.status === 'WAITING_FOR_SWISSPORT_PAYMENTS' ||
    f.status === 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT' ||
    f.status === 'SWISSPORT_CHARGES_PAID' ||
    f.status === 'CARGO_CLEARED' ||
    f.status === 'OPERATIONS_DONE' ||
    f.status === 'VERIFICATION_FORM_PENDING' ||
    f.status === 'VERIFICATION_FORM_COMPLETED' ||
    f.status === 'DRIVER_REQUESTED' ||
    f.status === 'DRIVER_ASSIGNED' ||
    f.status === 'DRIVER_COLLECTING_CARGO' ||
    f.status === 'CARGO_COLLECTED_FROM_AIRPORT' ||
    f.status === 'CARGO_COLLECTED_FROM_ICD' ||
    f.status === 'DELIVERED_TO_CLIENT' ||
    hasPendingPermits(f) ||
    !!f.requiredPermits?.length ||
    !!f.permitDocumentUrl
  );

  const filteredFiles = operationFiles.filter((file: ShipmentFile) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'ready') return file.status === 'READY_FOR_OPERATIONS' || file.status === 'TAXES_PAID' || file.status === 'WAITING_FOR_PERMIT' || file.status === 'PERMITS_DONE' || hasPendingPermits(file);
    if (activeTab === 'permits') return !!file.requiredPermits?.length || !!file.permitInvoiceUrl || !!file.permitDocumentUrl;
    if (activeTab === 'swissport') return file.transportMode === 'AIR' && file.status !== 'OPERATIONS_DONE' && (!!file.assignedOperationClerkId || hasSwissportChargesRequest(file));
    if (activeTab === 'delivery') return file.status === 'OPERATIONS_DONE' || file.status === 'SWISSPORT_CHARGES_PAID' || file.status === 'CARGO_CLEARED' || file.status === 'VERIFICATION_FORM_PENDING' || file.status === 'VERIFICATION_FORM_COMPLETED';
    if (activeTab === 'myfiles') return file.assignedOperationClerkId === user?.id;
    return true;
  });

  const handleAcceptFile = () => {
    if (!selectedFile || !user) return;

    assignOperationClerk(selectedFile.id, user.id, user.id);
    toast.success('File accepted successfully');
    setProcessDialogOpen(false);
    setSelectedFile(null);
  };

  const handleAssignClerk = () => {
    if (!selectedClerk || !user) return;

    // If no file is selected, show error
    if (!selectedFile) {
      toast.error('Please select a file to assign');
      return;
    }

    assignOperationClerk(selectedFile.id, selectedClerk, user.id);

    addNotification({
      userId: selectedClerk,
      title: 'File Assigned',
      message: `File ${selectedFile.fileNumber} has been assigned to you`,
      type: 'info',
      fileId: selectedFile.id,
      link: '/operations',
    });

    toast.success('Operation clerk assigned successfully');
    setAssignDialogOpen(false);
    setSelectedFile(null);
    setSelectedClerk('');
  };

  const handlePettyCashRequest = () => {
    if (!user) return;

    const amount = parseFloat(pettyCashForm.amount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    if (!pettyCashForm.description.trim()) {
      toast.error('Please provide a description');
      return;
    }

    createRequest({
      fileId: selectedFile?.id || undefined,
      requestedBy: user.id,
      amount,
      currency: pettyCashForm.currency,
      description: pettyCashForm.description,
    });

    addNotification({
      userId: '5',
      title: 'New Petty Cash Request',
      message: `Request for ${pettyCashForm.currency} ${amount.toLocaleString()} ${selectedFile ? `on file ${selectedFile.fileNumber}` : '(General Request)'}`,
      type: 'info',
      link: '/petty-cash',
    });

    toast.success('Petty cash request submitted successfully');
    setPettyCashDialogOpen(false);
    setPettyCashForm({ amount: '', currency: 'TZS', description: '' });
    setSelectedFile(null);
  };

  const handlePermitsDone = async () => {
    if (!selectedFile || !user || user.role !== 'permits_clerk') return;
    if (!hasPermitWorkflow(selectedFile) || !permitsReadyToProceed(selectedFile) || permitsAlreadyCompleted(selectedFile)) {
      toast.error('Confirm payment for each invoiced permit, or upload and approve available permits, before proceeding');
      return;
    }

    try {
      await accountRequest('permit-completions', {
        fileId: selectedFile.id,
        fileNumber: selectedFile.fileNumber,
        clientId: selectedFile.clientId,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sync permit completion to other sessions');
      return;
    }

    // Update file status to PERMITS_DONE
    updateFileStatus(
      selectedFile.id,
      'PERMITS_DONE',
      user.id,
      {
        permitsDoneAt: new Date(),
        assignedPermitsClerkId: user.id,
      }
    );

    const recipients = new Set([selectedFile.assignedOperationClerkId, ...getManagedUsersSnapshot().filter((candidate) => candidate.isActive && candidate.role === 'operations_manager').map((candidate) => candidate.id)].filter((id): id is string => !!id));
    recipients.forEach((userId) => addNotification({ userId, title: 'Permits Complete · Operations can proceed', message: `Permits for file ${selectedFile.fileNumber} are complete. Continue the clearance procedures.`, type: 'success', fileId: selectedFile.id, link: `/files/${selectedFile.id}` }));

    toast.success('Permits Completed — file is ready for Operations');
    setPermitsDoneDialogOpen(false);
    setSelectedFile(null);
  };

  const handlePermitPaymentReflected = async (file: ShipmentFile, permitId?: string) => {
    if (!user || user.role !== 'permits_clerk') return;
    const permit = file.requiredPermits?.find((item) => item.id === permitId);
    const flow = permitId ? permit?.paymentFlow : file.permitPaymentFlow;
    if (!flow || !['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(flow.status || '')) return;
    if (file.assignedPermitsClerkId !== user.id && flow.requestedBy !== user.id) return;
    const now = new Date();
    const nextFlow = { ...flow, status: 'PAYMENT_REFLECTED' as const, paymentReflectedAt: now, paymentReflectedBy: user.id };
    try {
      await publishSharedPermitPayerRequest({
        action: 'UPDATE_FLOW', ...(flow.sharedRequestId ? { id: flow.sharedRequestId } : {}),
        fileNumber: file.fileNumber, clientId: file.clientId, permitName: permit?.name || 'Permit',
        status: 'PAYMENT_REFLECTED', flow: nextFlow,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sync the payment reflection');
      return;
    }
    if (!permitId) {
      updateFileStatus(file.id, 'PERMIT_PAYMENTS_DONE', user.id, { permitPaymentFlow: nextFlow, permitPaymentsDoneAt: now });
      toast.success('Permit payment reflected. Proceed is ready for selection.');
      return;
    }
    const requiredPermits = (file.requiredPermits || []).map((item) => item.id === permitId
      ? { ...item, paymentFlow: nextFlow, paidAt: item.paidAt || now, paidBy: item.paidBy || user.id }
      : item);
    const invoices = requiredPermits.filter((item) => !!item.invoiceUrl);
    const allReflected = invoices.length > 0 && invoices.every((item) => ['PAYMENT_REFLECTED', 'PAID'].includes(item.paymentFlow?.status || ''));
    const nextStatus = allReflected && ['WAITING_FOR_PERMIT_PAYMENTS', 'WAITING_FOR_PERMITS'].includes(file.status) ? 'PERMIT_PAYMENTS_DONE' : file.status;
    updateFileStatus(file.id, nextStatus, user.id, {
      requiredPermits,
      ...(nextStatus === 'PERMIT_PAYMENTS_DONE' ? { permitPaymentsDoneAt: now } : {}),
    });
    toast.success(`${permit?.name || 'Permit'} payment reflected. Proceed is ready when all permit requirements are complete.`);
  };

  const handlePermitInvoiceUpload = async () => {
    if (!selectedFile || !user) return;

    if (!permitForm.invoiceFile) {
      toast.error('Please select a permit invoice file to upload');
      return;
    }

    const requestedAt = new Date();
    const contactPersonId = selectedFile.contactPersonId || selectedFile.contactPerson?.id || getDeclarationPaymentContactIds(selectedFile, user.id)[0];
    if (!selectedFile.clientId || !contactPersonId) {
      toast.error('The file needs a linked client and assigned Contact Person before requesting permit payment.');
      return;
    }
    const sharedRequestId = crypto.randomUUID();
    updateFileStatus(
      selectedFile.id,
      'WAITING_FOR_PERMIT_PAYMENTS',
      user.id,
      {
        permitInvoiceUrl: URL.createObjectURL(permitForm.invoiceFile),
        permitPaymentFlow: { requestedBy: user.id, requestedAt, status: 'PENDING_CONTACT_PERSON', sharedRequestId },
        assignedPermitsClerkId: user.id,
      }
    );

    try {
      await publishSharedPermitPayerRequest({ action: 'CREATE', id: sharedRequestId, fileId: selectedFile.id, fileNumber: selectedFile.fileNumber, clientId: selectedFile.clientId, contactPersonId, permitName: 'Permit' });
    } catch {
      toast.error('Permit invoice saved, but the Contact Person alert could not sync yet. The local system will retry while it is running.');
    }

    toast.success('Permit invoice uploaded — waiting for the Contact Person to select the payer');
    setPermitInvoiceDialogOpen(false);
    setPermitForm({ invoiceFile: null, documentFile: null });
    setSelectedFile(null);
  };

  const handlePermitDocumentUpload = async () => {
    if (!selectedFile || !user || user.role !== 'permits_clerk') return;
    if (selectedFile.status !== 'PERMIT_PAYMENTS_DONE' && selectedFile.permitPaymentFlow?.status !== 'PAID' && !selectedFile.permitPaymentsDoneAt && !selectedFile.permitsDoneAt) {
      toast.error('Permit payment must be confirmed before uploading the permit');
      return;
    }

    if (!permitForm.documentFile) {
      toast.error('Please select the permit document to upload');
      return;
    }

    let document;
    try {
      document = await uploadDocument({
        file: permitForm.documentFile,
        category: 'shipment',
        subCategory: 'permit',
        description: `Issued permit for file ${selectedFile.fileNumber}`,
        tags: [selectedFile.fileNumber, 'permit'],
        relatedFileId: selectedFile.id,
        visibility: 'public',
      }, user.id);
    } catch {
      toast.error('Could not save the permit document. Please try again.');
      return;
    }
    addDocument(selectedFile.id, {
      id: document.id, fileId: selectedFile.id, documentType: 'other',
      documentName: document.originalName, fileUrl: document.fileUrl,
      uploadedBy: user.id, uploadedAt: new Date(),
    });
    updateFileStatus(
      selectedFile.id,
      permitsAlreadyCompleted(selectedFile) ? selectedFile.status : 'PERMIT_PAYMENTS_DONE',
      user.id,
      {
        permitDocumentUrl: document.fileUrl,
        assignedPermitsClerkId: user.id,
      }
    );

    toast.success(permitsAlreadyCompleted(selectedFile) ? 'Optional permit document uploaded; Permits Complete remains active' : 'Optional permit document uploaded. Select Proceed after payment confirmation.');
    setPermitDocumentDialogOpen(false);
    setPermitForm({ invoiceFile: null, documentFile: null });
    setSelectedFile(null);
  };

  const handleEtaEtbSubmit = () => {
    if (!selectedFile || !user) return;

    if (!etaEtbForm.eta) {
      toast.error('Please enter ETA (Estimated Time of Arrival)');
      return;
    }

    // For SEA shipments, ETB is required
    if (selectedFile.transportMode === 'SEA' && !etaEtbForm.etb) {
      toast.error('Please enter ETB (Estimated Time of Berthing) for SEA shipments');
      return;
    }

    // Update file with ETA/ETB
    updateFileStatus(
      selectedFile.id,
      selectedFile.status, // Keep current status
      user.id,
      {
        eta: new Date(etaEtbForm.eta),
        etb: etaEtbForm.etb ? new Date(etaEtbForm.etb) : undefined,
        assignedShippingLineClerkId: user.id,
      }
    );

    toast.success('ETA/ETB information saved successfully');
    setEtaEtbDialogOpen(false);
    setEtaEtbForm({ eta: '', etb: '' });
    setSelectedFile(null);
  };

  const handleDeliveryOrderInvoiceUpload = () => {
    if (!selectedFile || !user) return;

    if (!deliveryOrderForm.invoiceFile) {
      toast.error('Please select an invoice file to upload');
      return;
    }

    // Update file status to WAITING_FOR_DO_PAYMENT
    updateFileStatus(
      selectedFile.id,
      'WAITING_FOR_DO_PAYMENT',
      user.id,
      {
        deliveryOrderInvoiceUrl: URL.createObjectURL(deliveryOrderForm.invoiceFile),
        assignedShippingLineClerkId: user.id,
      }
    );

    // Notify finance
    getManagedUsersSnapshot().filter((candidate) => candidate.role === 'finance_manager' && candidate.isActive).forEach((candidate) => addNotification({
      userId: candidate.id,
      title: 'Delivery Order Payment Required',
      message: `Delivery order invoice uploaded for file ${selectedFile.fileNumber}`,
      type: 'info',
      fileId: selectedFile.id,
      link: '/operations',
    }));

    toast.success('Delivery order invoice uploaded - Waiting for payment');
    setDeliveryOrderDialogOpen(false);
    setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null });
    setSelectedFile(null);
  };

  const handleDeliveryOrderSubmit = async () => {
    if (!selectedFile || !user) return;

    if (!deliveryOrderForm.documentFile) {
      toast.error('Please select the delivery order document to upload');
      return;
    }

    const deliveryOrderDocument = await uploadDocument({
      file: deliveryOrderForm.documentFile,
      category: 'shipment',
      subCategory: 'delivery_order',
      relatedFileId: selectedFile.id,
      description: `Delivery Order for ${selectedFile.fileNumber}`,
      visibility: 'public',
    }, user.id);
    const dropOffDocument = deliveryOrderForm.dropOffFile
      ? await uploadDocument({
          file: deliveryOrderForm.dropOffFile,
          category: 'shipment',
          subCategory: 'drop_off',
          relatedFileId: selectedFile.id,
          description: `Drop Off document for ${selectedFile.fileNumber}`,
          visibility: 'public',
        }, user.id)
      : undefined;

    // Update file status to DELIVERY_ORDER_SUBMITTED
    updateFileStatus(
      selectedFile.id,
      'DELIVERY_ORDER_SUBMITTED',
      user.id,
      {
        deliveryOrderDocumentUrl: deliveryOrderDocument.fileUrl,
        ...(dropOffDocument ? { dropOffDocumentUrl: dropOffDocument.fileUrl } : {}),
        deliveryOrderSubmittedAt: new Date(),
      }
    );

    // Notify operations manager
    addNotification({
      userId: '5', // Operations Manager
      title: 'Delivery Order Submitted',
      message: `Delivery order for file ${selectedFile.fileNumber} has been submitted`,
      type: 'success',
      fileId: selectedFile.id,
      link: '/operations',
    });

    toast.success('Delivery order submitted successfully');
    setDeliveryOrderDialogOpen(false);
    setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null });
    setSelectedFile(null);
  };

  const handleUploadVerificationPhotos = async () => {
    if (!selectedFile || !user) return;

    if (verificationPhotos.length === 0 || verificationPhotos.length > 7) {
      toast.error('Please upload 1-7 verification photos');
      return;
    }

    const uploadedPhotos = await Promise.all(verificationPhotos.map((photo, index) => uploadDocument({
      file: photo,
      category: 'shipment',
      subCategory: 'verification_photo',
      relatedFileId: selectedFile.id,
      description: `Verification photo ${index + 1} for ${selectedFile.fileNumber}`,
      visibility: 'public',
      tags: ['verification', 'photo'],
    }, user.id)));
    const photoUrls = uploadedPhotos.map((document) => document.fileUrl);
    updateFileStatus(
      selectedFile.id,
      selectedFile.status,
      user.id,
      {
        verificationPhotos: photoUrls,
      }
    );

    toast.success(`${verificationPhotos.length} verification photo(s) uploaded successfully`);
    setVerificationPhotosDialogOpen(false);
    setVerificationPhotos([]);
    setSelectedFile(null);
  };

  const handleUploadReleaseOrder = () => {
    if (!selectedFile || !user) return;

    if (!canUploadAirReleaseOrder(selectedFile)) {
      toast.error(`Air Release Order cannot be uploaded yet. ${airReleaseOrderBlockReason(selectedFile)}.`);
      return;
    }

    if (!releaseOrderFile) {
      toast.error('Please select a release order file to upload');
      return;
    }

    updateFileStatus(
      selectedFile.id,
      selectedFile.transportMode === 'SEA' ? 'WAITING_FOR_DELIVERY_ORDER' : 'RELEASE_ORDER_RECEIVED',
      user.id,
      {
        releaseOrderUrl: URL.createObjectURL(releaseOrderFile),
        releaseOrderUploadedAt: new Date(),
      }
    );

    if (selectedFile.transportMode === 'SEA') {
      getManagedUsersSnapshot().filter((candidate) => candidate.role === 'shipping_line_clerk' && candidate.isActive).forEach((candidate) => addNotification({
        userId: candidate.id,
        title: 'Delivery Order Required',
        message: `File ${selectedFile.fileNumber} has a Release Order and is waiting for its Delivery Order.`,
        type: 'info',
        fileId: selectedFile.id,
        link: '/shipping-line',
      }));
    }

    toast.success(selectedFile.transportMode === 'SEA' ? 'Release order uploaded - waiting for Delivery Order' : 'Release Order uploaded');
    setReleaseOrderDialogOpen(false);
    setReleaseOrderFile(null);
    setSelectedFile(null);
  };

  const handleUploadPortCharges = async () => {
    if (!selectedFile || !user) return;

    if (!canUploadPortCharges(selectedFile)) {
      toast.error('Both the Release Order and Delivery Order must be uploaded before Port Charges can be requested');
      return;
    }

    const amount = Number(portChargesAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter the Port Charges amount');
      return;
    }

    let invoiceUrl: string | undefined = selectedFile.portChargesUrl;
    if (portChargesFile) {
      try {
        const invoice = await uploadDocument({ file: portChargesFile, category: 'shipment', subCategory: 'port_charges_invoice', relatedFileId: selectedFile.id, description: `Port Charges attachment for ${selectedFile.fileNumber}`, visibility: 'public' }, user.id);
        invoiceUrl = invoice.fileUrl;
      } catch {
        toast.error('Could not save the Port Charges attachment. Try a smaller file.');
        return;
      }
    }

    updateFileStatus(
      selectedFile.id,
      selectedFile.operationsDoneAt ? selectedFile.status : 'WAITING_FOR_PORT_CHARGES_PAYMENT',
      user.id,
      {
        portChargesUrl: invoiceUrl,
        portChargesAmount: amount,
        portChargesCurrency: 'TZS',
        portChargesPayment: { status: 'PENDING_CONTACT_PERSON', requestedBy: user.id, requestedAt: new Date() },
        portChargesPaidAt: undefined,
      }
    );

    // Ask the file contact to choose the payer before sending an approval request.
    getDeclarationPaymentContactIds(selectedFile).forEach((contactId) => addNotification({
      userId: contactId,
      title: 'Port Charges Need a Payer',
      message: `Port Charges amount is ready for file ${selectedFile.fileNumber}. Select client or office payment in file details.`,
      type: 'info',
      fileId: selectedFile.id,
      link: `/files/${selectedFile.id}`,
    }));

    toast.success('Port Charges fund request sent to the contact person');
    setPortChargesDialogOpen(false);
    setPortChargesFile(null);
    setPortChargesAmount('');
    setSelectedFile(null);
  };

  const handleUploadSwissportCharges = async () => {
    if (!selectedFile || !user) return;

    const amount = Number(swissportChargesAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter the Swissport Charges amount');
      return;
    }
    const sameAmount = amount === selectedFile.swissportChargesAmount;
    const alreadyPaid = isSwissportChargesPaid(selectedFile);
    if (alreadyPaid && !sameAmount) {
      toast.error('This Swissport charge is already paid. Its amount cannot be changed here.');
      return;
    }

    let invoiceUrl: string | undefined = selectedFile.swissportChargesUrl;
    if (swissportChargesFile) {
      try {
        const invoice = await uploadDocument({ file: swissportChargesFile, category: 'shipment', subCategory: 'swissport_charges_invoice', relatedFileId: selectedFile.id, description: `Swissport Charges attachment for ${selectedFile.fileNumber}`, visibility: 'public' }, user.id);
        invoiceUrl = invoice.fileUrl;
      } catch {
        toast.error('Could not save the Swissport Charges attachment. Try a smaller file.');
        return;
      }
    }
    if (sameAmount && (alreadyPaid || !!selectedFile.swissportChargesPayment?.status)) {
      if (invoiceUrl !== selectedFile.swissportChargesUrl) {
        updateFileStatus(selectedFile.id, selectedFile.status, user.id, { swissportChargesUrl: invoiceUrl });
        toast.success('Swissport attachment updated; the payment decision is unchanged');
      } else {
        toast.info('Swissport charge is unchanged; the payment decision is unchanged');
      }
      setSwissportChargesDialogOpen(false);
      setSwissportChargesFile(null);
      setSwissportChargesAmount('');
      setSelectedFile(null);
      return;
    }
    updateFileStatus(
      selectedFile.id,
      'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT',
      user.id,
      {
        swissportChargesUrl: invoiceUrl,
        swissportChargesAmount: amount,
        swissportChargesCurrency: 'TZS',
        swissportChargesPayment: { status: 'PENDING_CONTACT_PERSON', requestedBy: user.id, requestedAt: new Date() },
        swissportChargesPaidAt: undefined,
      }
    );

    // Ask the file contact to choose the payer before sending an approval request.
    getDeclarationPaymentContactIds(selectedFile).forEach((contactId) => addNotification({
      userId: contactId,
      title: 'Swissport Charges Need a Payer',
      message: `Swissport Charges amount is ready for file ${selectedFile.fileNumber}. Select client or office payment in file details.`,
      type: 'info',
      fileId: selectedFile.id,
      link: `/files/${selectedFile.id}`,
    }));

    toast.success('Swissport Charges fund request sent to the contact person');
    setSwissportChargesDialogOpen(false);
    setSwissportChargesFile(null);
    setSwissportChargesAmount('');
    setSelectedFile(null);
  };

  // NEW: Handle DO Review and Approval by Operations
  const handleApproveDeliveryOrder = () => {
    if (!selectedFile || !user) return;

    updateFileStatus(
      selectedFile.id,
      selectedFile.status,
      user.id,
      {
        doReviewedByOperations: true,
        doReviewedByOperationsAt: new Date(),
        doReviewedByOperationsUser: user.id,
      }
    );

    toast.success('Delivery Order approved ✓ - Port Charges button now enabled');
    setDoReviewDialogOpen(false);
    setSelectedFile(null);
  };

  const handleRequiredPermitInvoiceUpload = async (file: ShipmentFile, permitId: string, invoice: File) => {
    if (!user || user.role !== 'permits_clerk') return;
    const selectedPermit = file.requiredPermits?.find((permit) => permit.id === permitId);
    if (!selectedPermit || selectedPermit.permitAvailable !== false || selectedPermit.permitUrl || selectedPermit.invoiceUrl) {
      toast.error('Select Not available before uploading an invoice; availability is locked after an upload');
      return;
    }
    const contactPersonId = file.contactPersonId || file.contactPerson?.id || getDeclarationPaymentContactIds(file, user.id)[0];
    if (!file.clientId || !contactPersonId) {
      toast.error('The file needs a linked client and assigned Contact Person before requesting permit payment.');
      return;
    }
    let uploadedDocument;
    try {
      uploadedDocument = await uploadDocument({
        file: invoice,
        category: 'shipment',
        subCategory: `${(file.requiredPermits || []).find((permit) => permit.id === permitId)?.name || 'Permit'} Invoice`,
        description: `Permit invoice for file ${file.fileNumber}`,
        tags: [file.fileNumber, 'permit-invoice'],
        relatedFileId: file.id,
        visibility: 'role_specific',
      }, user.id);
    } catch {
      toast.error('Could not save the permit invoice. Please try again.');
      return;
    }
    const requestedAt = new Date();
    const sharedRequestId = crypto.randomUUID();
    const requiredPermits = (file.requiredPermits || []).map((permit) => permit.id === permitId
      ? { ...permit, invoiceUrl: uploadedDocument.fileUrl, invoiceDocumentId: uploadedDocument.id, invoiceUploadedAt: requestedAt, paidAt: undefined, paidBy: undefined, paymentFlow: { requestedBy: user.id, requestedAt, status: 'PENDING_CONTACT_PERSON' as const, sharedRequestId } }
      : permit);
    addDocument(file.id, {
      id: uploadedDocument.id,
      fileId: file.id,
      documentType: 'other',
      documentName: uploadedDocument.originalName,
      fileUrl: uploadedDocument.fileUrl,
      uploadedBy: user.id,
      uploadedAt: new Date(),
    });
    updateFileStatus(file.id, 'WAITING_FOR_PERMIT_PAYMENTS', user.id, {
      requiredPermits,
      permitsDoneAt: undefined,
      assignedPermitsClerkId: user.id,
    });
    try {
      await publishSharedPermitPayerRequest({ action: 'CREATE', id: sharedRequestId, fileId: file.id, fileNumber: file.fileNumber, clientId: file.clientId, contactPersonId, permitName: selectedPermit.name });
    } catch {
      toast.error('Permit invoice saved, but the Contact Person alert could not sync yet. The local system will retry while it is running.');
    }
    toast.success(`Invoice uploaded for ${requiredPermits.find((permit) => permit.id === permitId)?.name}`);
  };

  const handleRequiredPermitUpload = async (file: ShipmentFile, permitId: string, permitFile: File) => {
    if (!user || user.role !== 'permits_clerk') return;
    if (permitFile.type !== 'application/pdf' && !permitFile.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload the issued permit as a PDF file');
      return;
    }
    const permit = (file.requiredPermits || []).find((item) => item.id === permitId);
    if (!permit) return;
    if (permit.permitAvailable === false && permit.invoiceUrl && !isPermitPaymentConfirmed(permit)) {
      toast.error('The permit invoice must be paid before uploading the issued permit');
      return;
    }
    if (permit.permitAvailable === false && !permit.invoiceUrl) {
      toast.error('This permit was marked Not available. Upload its invoice and record payment first.');
      return;
    }
    const pdfName = `${permit.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Permit'}.pdf`;
    const namedPdf = new File([permitFile], pdfName, { type: 'application/pdf' });
    let uploadedDocument;
    try {
      uploadedDocument = await uploadDocument({
        file: namedPdf,
        category: 'shipment',
        subCategory: permit.name,
        description: `Issued ${permit.name} permit for file ${file.fileNumber}`,
        tags: [file.fileNumber, 'permit', permit.name],
        relatedFileId: file.id,
        visibility: 'public',
      }, user.id);
    } catch {
      toast.error('Could not save the permit. Please try again.');
      return;
    }
    const requiredPermits = (file.requiredPermits || []).map((item) => item.id === permitId
      ? { ...item, permitAvailable: item.permitAvailable ?? true, permitUrl: uploadedDocument.fileUrl, permitDocumentId: uploadedDocument.id, permitApprovedAt: undefined, permitApprovedBy: undefined }
      : item);
    addDocument(file.id, {
      id: uploadedDocument.id,
      fileId: file.id,
      documentType: 'other',
      documentName: uploadedDocument.originalName,
      fileUrl: uploadedDocument.fileUrl,
      uploadedBy: user.id,
      uploadedAt: new Date(),
    });
    updateFileStatus(file.id, file.status, user.id, { requiredPermits });
    toast.success(`${permit.name} permit uploaded for review`);
  };

  const handleRequiredPermitAvailability = (file: ShipmentFile, permitId: string, available: boolean) => {
    if (!user || user.role !== 'permits_clerk') return;
    const permit = file.requiredPermits?.find((item) => item.id === permitId);
    if (!permit) return;
    if (permit.permitUrl || permit.invoiceUrl) {
      toast.error('Permit availability is locked after a permit document or invoice is uploaded');
      return;
    }
    const requiredPermits = (file.requiredPermits || []).map((permit) => permit.id === permitId
      ? { ...permit, permitAvailable: available, permitApprovedAt: undefined, permitApprovedBy: undefined }
      : permit);
    updateFileStatus(file.id, file.status, user.id, { requiredPermits, permitsDoneAt: undefined });
  };

  const handleApproveRequiredPermit = (file: ShipmentFile, permitId: string) => {
    if (!user || user.role !== 'permits_clerk') return;
    const permit = file.requiredPermits?.find((item) => item.id === permitId);
    if (!permit?.permitUrl) {
      toast.error('Upload or open the permit document before approving it');
      return;
    }
    if (permit.permitAvailable === false && (!permit.invoiceUrl || !isPermitPaymentConfirmed(permit))) {
      toast.error('Finance/Cashier must acknowledge payment before this permit can be approved');
      return;
    }
    const linkedDocument = (permit.permitDocumentId && getDocuments().find((document) => document.id === permit.permitDocumentId))
      || getDocuments().find((document) => document.relatedFileId === file.id && document.originalName === permit.name + '.pdf');
    if (linkedDocument) {
      updateDocument(linkedDocument.id, { visibility: 'public', allowedRoles: ['administrator', 'documentation_officer', 'declaration_manager', 'declarant', 'permits_clerk', 'operations_manager', 'operation_clerk', 'finance_manager', 'cashier', 'coo', 'commercial_manager', 'managing_director'] });
    }
    const requiredPermits = (file.requiredPermits || []).map((item) => item.id === permitId
      ? { ...item, permitApprovedAt: new Date(), permitApprovedBy: user.id }
      : item);
    updateFileStatus(file.id, file.status, user.id, { requiredPermits, assignedPermitsClerkId: user.id });
    toast.success(`${permit.name} approved.`);
  };
  const handleOperationsDone = (file: ShipmentFile) => {
    if (!user) return;
    if (file.status === 'OPERATIONS_DONE' || file.operationsDoneAt) return;
    const blockReason = file.transportMode === 'AIR'
      ? !canMarkAirOperationsDone(file) && airOperationsBlockReason(file)
      : file.transportMode === 'SEA'
        ? !canMarkSeaOperationsDone(file) && seaOperationsBlockReason(file)
        : 'Operations completion is available for Air and Sea shipments here';
    if (blockReason) {
      toast.error(blockReason);
      return;
    }

    // All validations passed - mark operations as done
    updateFileStatus(
      file.id,
      'OPERATIONS_DONE',
      user.id,
      {
        operationsDoneAt: new Date(),
      } as Partial<ShipmentFile>
    );

    // Notify active delivery clerks - the Operations Completed status moves the file into their queue.
    getManagedUsersSnapshot().filter((candidate) => candidate.isActive && candidate.role === 'delivery_clerk').forEach((deliveryClerk) => {
      addNotification({
        userId: deliveryClerk.id,
        title: 'Operations Completed - Ready for Delivery',
        message: `File ${file.fileNumber} operations completed and verified. Please arrange delivery and request a driver.`,
        type: 'success',
        fileId: file.id,
        link: '/delivery',
      });
    });

    // Notify operations manager
    addNotification({
      userId: '5', // Operations Manager
      title: 'Operations Completed',
      message: `File ${file.fileNumber} operations marked as done and moved to delivery`,
      type: 'success',
      fileId: file.id,
      link: '/operations',
    });

    toast.success('Operations marked as done ✓ - File moved to delivery');
    setSelectedFile(null);
  };

  // ── Cargo Verification Form ──────────────────────────────────────────────
  const handleOpenVerificationForm = (file: ShipmentFile) => {
    if (user?.role !== 'operation_clerk' || file.assignedOperationClerkId !== user.id) return;
    setSelectedFile(file);
    // Pre-fill from existing data if already partially filled
    if (file.cargoVerificationForm) {
      setVerificationForm({
        ...file.cargoVerificationForm,
        q1_physicalDamage: combinedDamageAnswer(file.cargoVerificationForm),
        q1_remarks: combinedDamageRemarks(file.cargoVerificationForm),
        q6_internalDamage: '',
        q6_remarks: '',
      });
    } else {
      setVerificationForm({
        station: '', verificationDate: new Date().toISOString().split('T')[0],
        verificationOfficer: user?.name || '', tansadNo: '',
        q1_physicalDamage: '', q1_remarks: '',
        q2_sealsIntact: '', q2_remarks: '',
        q3_discrepancyQuantity: '', q3_remarks: '',
        q4_sameItemsDeclared: '', q4_remarks: '',
        q5_allPartsSeen: '', q5_remarks: '',
        q6_internalDamage: '', q6_remarks: '',
        q7_specialAttention: '', q7_remarks: '',
        q8_containerLocked: '', q8_remarks: '',
        q9_sealFixed: '', q9_sealNumber: '', q9_remarks: '',
        q10_samplesTaken: '', q10_quantity: '', q10_remarks: '',
        generalRemarks: '', officerName: user?.name || '',
      });
    }
    setVerificationFormDialogOpen(true);
  };

  const handleSubmitVerificationForm = async () => {
    if (!selectedFile || !user || user.role !== 'operation_clerk' || selectedFile.assignedOperationClerkId !== user.id) return;

    // Validate all YES/NO questions are answered
    const questions: (keyof CargoVerificationForm)[] = [
      'q1_physicalDamage','q2_sealsIntact','q3_discrepancyQuantity',
      'q4_sameItemsDeclared','q5_allPartsSeen','q7_specialAttention','q10_samplesTaken',
    ];
    const showContainerVerificationQuestions = selectedFile.transportMode !== 'AIR' && selectedFile.seaFreightType !== 'LCL';
    if (showContainerVerificationQuestions) questions.splice(7, 0, 'q8_containerLocked', 'q9_sealFixed');
    for (const q of questions) {
      if (!verificationForm[q]) {
        toast.error('Please answer all inspection questions (YES or NO)');
        return;
      }
    }
    if (!verificationForm.station.trim()) {
      toast.error(selectedFile.transportMode === 'AIR' ? 'Please select a Cargo Handler' : 'Please enter the station (ICD)');
      return;
    }
    if (!verificationForm.verificationOfficer.trim()) { toast.error('Please enter the verification officer name'); return; }
    if (!verificationForm.officerName.trim()) { toast.error('Please enter your name in the signature section'); return; }

    const completedForm: CargoVerificationForm = {
      ...verificationForm,
      q6_internalDamage: '', q6_remarks: '',
      ...(!showContainerVerificationQuestions ? {
        q8_containerLocked: '', q8_remarks: '', q9_sealFixed: '', q9_sealNumber: '', q9_remarks: '',
      } : {}),
      completedAt: new Date(),
      completedBy: user.id,
    };

    let verificationDocument;
    try {
      const questionLines = getVerificationQuestions(selectedFile, completedForm).flatMap((question) => [
        `${question.number}. ${question.prompt}`,
        `Answer: ${question.answer || 'Not answered'}`,
        ...(question.remarks.trim() ? [`Remarks: ${question.remarks.trim()}`] : []),
        '',
      ]);
      const reportLines = [
        'CARGO VERIFICATION FORM',
        `File: ${selectedFile.fileNumber}`,
        `Completed: ${new Date().toLocaleString()}`,
        `${selectedFile.transportMode === 'AIR' ? 'Cargo handler' : 'Station (ICD)'}: ${completedForm.station}`,
        `Verification officer: ${completedForm.verificationOfficer}`,
        `TANSAD No: ${completedForm.tansadNo}`,
        '',
        ...questionLines,
        ...(completedForm.generalRemarks.trim() ? [`General remarks: ${completedForm.generalRemarks.trim()}`, ''] : []),
        `Officer name: ${completedForm.officerName}`,
      ];
      const reportFile = await createBrandedPdfFile(`Cargo-Verification-${selectedFile.fileNumber}.pdf`, reportLines);
      verificationDocument = await uploadDocument({
        file: reportFile,
        category: 'shipment',
        subCategory: 'Cargo Verification Form',
        description: `Completed cargo verification form for file ${selectedFile.fileNumber}`,
        tags: [selectedFile.fileNumber, 'cargo-verification'],
        relatedFileId: selectedFile.id,
        visibility: 'role_specific',
      }, user.id);
    } catch {
      toast.error('Could not save the verification form to Documents. Please try again.');
      return;
    }
    const verificationStatus = selectedFile.transportMode === 'AIR' && hasSwissportChargesRequest(selectedFile) && !isSwissportChargesPaid(selectedFile)
      ? 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT'
      : 'VERIFICATION_FORM_COMPLETED';
    updateFileStatus(
      selectedFile.id,
      verificationStatus,
      user.id,
      {
        cargoVerificationForm: completedForm,
        cargoVerificationCompletedAt: new Date(),
        cargoVerificationCompletedBy: user.id,
        cargoVerificationDocumentId: verificationDocument.id,
        cargoVerificationDocumentUrl: verificationDocument.fileUrl,
      } as Partial<ShipmentFile>
    );

    addNotification({
      userId: '5', // Operations Manager
      title: 'Cargo Verification Complete',
      message: `Cargo verification form completed for file ${selectedFile.fileNumber} - Ready for driver assignment`,
      type: 'success',
      fileId: selectedFile.id,
      link: '/operations',
    });

    toast.success('Cargo verification form submitted - File ready for driver assignment');
    setVerificationFormDialogOpen(false);
    setSelectedFile(null);
  };

  const handlePrintVerificationForm = (file: ShipmentFile) => {
    const form = file.cargoVerificationForm;
    if (!form) return;
    const yn = (v: VerificationAnswer) => v === 'YES' ? '☑ YES  ☐ NO' : v === 'NO' ? '☐ YES  ☑ NO' : '☐ YES  ☐ NO';
    const questions = getVerificationQuestions(file, form);
    const questionMarkup = questions.map((question) => `
      <section class="question">
        <div class="question-main"><span class="number">${question.number}</span><span class="prompt">${escapeHtml(question.prompt)}</span><span class="answer">${yn(question.answer)}</span></div>
        ${question.remarks.trim() ? `<div class="remarks"><strong>Remarks</strong><span>${escapeHtml(question.remarks.trim())}</span></div>` : ''}
      </section>`).join('');
    const generalRemarksMarkup = form.generalRemarks.trim()
      ? `<div class="general-remarks"><strong>General remarks</strong><p>${escapeHtml(form.generalRemarks.trim())}</p></div>`
      : '';
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`
<!DOCTYPE html>
<html>
<head>
  <title>Cargo Verification Form - ${file.fileNumber}</title>
  <style>
    :root { color-scheme: light; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 24px auto; max-width: 900px; color: #24252b; }
    .brand { display: flex; align-items: center; justify-content: center; padding: 8px 0 14px; border-bottom: 4px solid #f47721; }
    .brand img { display: block; width: min(440px, 75vw); height: auto; object-fit: contain; }
    .title-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 18px 0 14px; }
    h1 { margin: 0; font-size: 19px; letter-spacing: .04em; color: #2b318e; }
    .file-no { border-radius: 5px; background: #2b318e; color: #fff; padding: 8px 11px; font-size: 11px; font-weight: 700; }
    .meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 18px; margin: 0 0 18px; padding: 12px; border: 1px solid #dfe2f3; border-radius: 7px; background: #f7f8fc; }
    .field { min-width: 0; padding: 4px 0; border-bottom: 1px solid #d9dce8; overflow-wrap: anywhere; }
    .field strong { color: #2b318e; }
    .questions { border-top: 1px solid #d9dce8; }
    .question { break-inside: avoid; padding: 12px 8px; border-bottom: 1px solid #d9dce8; }
    .question:nth-child(odd) { background: #fafbfe; }
    .question-main { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: start; gap: 10px; }
    .number { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: #fff0e5; color: #d45d0b; font-weight: 700; }
    .prompt { padding-top: 4px; color: #2b318e; font-size: 11px; font-weight: 700; line-height: 1.5; }
    .answer { padding: 4px 9px; border-radius: 4px; background: #eef0fb; color: #2b318e; font-weight: 700; white-space: nowrap; }
    .remarks { display: flex; gap: 7px; margin: 8px 0 0 38px; color: #4b5563; line-height: 1.5; overflow-wrap: anywhere; }
    .remarks strong, .general-remarks strong { flex: 0 0 auto; color: #d45d0b; }
    .general-remarks { margin-top: 16px; padding: 11px 13px; border-left: 3px solid #f47721; background: #fff8f2; line-height: 1.5; }
    .general-remarks p { margin: 5px 0 0; }
    .signature { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 22px; }
    .signature div { min-height: 28px; padding: 6px 0; border-bottom: 1px solid #818798; }
    .signature strong { color: #2b318e; }
    .note { margin-top: 16px; padding-top: 10px; border-top: 2px solid #f47721; color: #505466; font-size: 9px; line-height: 1.6; }
    @media print { body { margin: 12mm auto; } .question, .meta, .brand { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
    @media (max-width: 600px) { body { margin: 12px; } .meta { grid-template-columns: 1fr; } .title-row { align-items: flex-start; flex-direction: column; } .question-main { grid-template-columns: 28px minmax(0, 1fr); } .answer { grid-column: 2; justify-self: start; } }
  </style>
</head>
<body>
  <div class="brand"><img src="/dow-elef-logo-transparent.png" alt="Dow Elef International logo"></div>
  <div class="title-row"><h1>CARGO VERIFICATION FORM</h1><div class="file-no">FILE NO: ${escapeHtml(file.fileNumber)}</div></div>
  <div class="meta">
    <div class="field"><strong>${file.transportMode === 'AIR' ? 'CARGO HANDLER' : 'STATION (ICD)'}:</strong> ${escapeHtml(form.station)}</div>
    <div class="field"><strong>DATE:</strong> ${escapeHtml(form.verificationDate)}</div>
    <div class="field"><strong>VERIFICATION OFFICER / TRA OFFICER:</strong> ${escapeHtml(form.verificationOfficer)}</div>
    <div class="field"><strong>B/L, AWB NO:</strong> ${escapeHtml(file.blNumber || file.awbNumber || '')}</div>
    <div class="field"><strong>CONTAINER/CHS NO:</strong> ${escapeHtml(file.containerNumbers || '')}</div>
    <div class="field"><strong>CARGO DESCRIPTION:</strong> ${escapeHtml(file.cargoDescription || '')}</div>
    <div class="field"><strong>CONSIGNEE:</strong> ${escapeHtml(file.client?.name || '')}</div>
    <div class="field"><strong>TANSAD NO:</strong> ${escapeHtml(form.tansadNo)}</div>
  </div>
  <div class="questions">${questionMarkup}</div>
  ${generalRemarksMarkup}
  <div class="signature"><div><strong>OFFICER NAME:</strong> ${escapeHtml(form.officerName)}</div><div><strong>OFFICER SIGNATURE:</strong> __________________________</div><div><strong>ASSIGNED BY:</strong> __________________________</div><div><strong>DATE:</strong> ${escapeHtml(form.verificationDate)}</div></div>
  <div class="note">A copy of the Bill of Lading/AWB, packing list and Customs entry should accompany verification. Take photos before, during and after verification. Repack and arrange cargo properly after verification to prevent damage.</div>
  <script>window.onload = function(){ window.print(); }</script>
</body>
</html>`);
    printWindow.document.close();
  };

  const stats = {
    waiting: files.filter((f: ShipmentFile) => f.status === 'READY_FOR_OPERATIONS' || f.status === 'WAITING_FOR_PERMIT' || f.status === 'PERMITS_DONE' || hasPendingPermits(f)).length,
    inProgress: files.filter((f: ShipmentFile) =>
      f.assignedOperationClerkId &&
      (f.status === 'WAITING_FOR_RELEASE_ORDER' ||
       f.status === 'RELEASE_ORDER_RECEIVED' ||
       f.status === 'WAITING_FOR_DELIVERY_ORDER' ||
       f.status === 'DELIVERY_ORDER_SUBMITTED' ||
       f.status === 'RECEIVED_BY_CLERK' ||
       f.status === 'WAITING_FOR_WHARFAGE_PAYMENT' ||
       f.status === 'WAITING_FOR_PERMIT_PAYMENTS' ||
       f.status === 'PERMIT_PAYMENTS_DONE' ||
       f.status === 'PERMITS_DONE' ||
       f.status === 'WAITING_FOR_PORT_CHARGES_PAYMENT' ||
       f.status === 'PORT_CHARGES_PAID' ||
       f.status === 'WAITING_FOR_SWISSPORT_PAYMENTS' ||
       f.status === 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT' ||
       f.status === 'SWISSPORT_CHARGES_PAID' ||
       f.status === 'CARGO_CLEARED' ||
       f.status === 'OPERATIONS_DONE' ||
       f.status === 'VERIFICATION_FORM_PENDING')
    ).length,
    completed: files.filter((f: ShipmentFile) =>
      f.status === 'VERIFICATION_FORM_COMPLETED' ||
      f.status === 'DRIVER_REQUESTED' ||
      f.status === 'DRIVER_ASSIGNED' ||
      f.status === 'CARGO_COLLECTED_FROM_AIRPORT'
    ).length,
    myFiles: user?.role === 'operation_clerk'
      ? files.filter((f: ShipmentFile) => f.assignedOperationClerkId === user.id).length
      : 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Operations Department</h1>
          <p className="text-gray-500 mt-1">
            Manage permits, shipping, and delivery operations
          </p>
        </div>
        {(hasPermission('create_petty_cash_request') || user?.role === 'operations_manager') && (
          <div className="flex gap-2">
            {hasPermission('create_petty_cash_request') && (
              <Button onClick={() => navigate('petty-cash')}>
                <DollarSign className="w-4 h-4 mr-2" />
                Request Petty Cash
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.waiting}</p>
                <p className="text-sm text-gray-500">Waiting</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.inProgress}</p>
                <p className="text-sm text-gray-500">In Progress</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.completed}</p>
                <p className="text-sm text-gray-500">Completed</p>
              </div>
            </div>
          </CardContent>
        </Card>
        {user?.role === 'operation_clerk' && (
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                  <UserIcon className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{stats.myFiles}</p>
                  <p className="text-sm text-gray-500">My Files</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {user?.role === 'operations_manager' && canManipulate && (
        <div>
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Operation Clerk Workload</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {operationClerks.map((clerk: User) => (
              <WorkloadCard
                key={clerk.id}
                clerk={clerk}
                workload={getOperationClerkWorkload(clerk.id, files)}
                onAssign={() => {
                  // Check if there are files ready for operations
                  const readyFiles = files.filter(f => f.status === 'READY_FOR_OPERATIONS' || f.status === 'WAITING_FOR_PERMIT' || f.status === 'PERMITS_DONE' || hasPendingPermits(f));
                  if (readyFiles.length === 0) {
                    toast.error('No files ready or waiting for permits to assign');
                    return;
                  }
                  // If there's only one file, auto-select it
                  if (readyFiles.length === 1) {
                    setSelectedFile(readyFiles[0]);
                  }
                  setSelectedClerk(clerk.id);
                  setAssignDialogOpen(true);
                }}
              />
            ))}
          </div>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="ready">Ready</TabsTrigger>
          <TabsTrigger value="permits">Permits</TabsTrigger>
          {user?.role !== 'permits_clerk' && <TabsTrigger value="swissport">Swissport</TabsTrigger>}
          {user?.role !== 'permits_clerk' && <TabsTrigger value="delivery">Delivery</TabsTrigger>}
          {user?.role === 'operation_clerk' && (
            <TabsTrigger value="myfiles">My Files</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value={activeTab} className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Operation Files</CardTitle>
              <CardDescription>Manage files in operations pipeline</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-medium text-gray-500">File Number</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Client</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Status</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Assigned Clerk</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-500">
                          <Package className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No files found</p>
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((file: ShipmentFile) => (
                        <tr key={file.id} className="border-b hover:bg-gray-50 transition-colors">
                          <td className="py-4 px-4">
                            <div>
                              <ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-mono font-medium" />
                              <p className="text-sm text-gray-500">{file.shipmentType} | {file.transportMode}</p>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <p className="font-medium">{file.client?.name}</p>
                          </td>
                          <td className="py-4 px-4">
                            {user?.role === 'permits_clerk' ? (
                              <Badge variant="secondary" className="text-xs">{hasPendingPermits(file) ? 'PERMITS REQUIRED' : 'PERMIT REVIEW'}</Badge>
                            ) : (() => {
                                const statuses = getOperationsFileStatuses(file);
                                const primaryStatus = statuses[0] || file.status;
                                const swissportStatus = file.transportMode === 'AIR'
                                  ? statuses.find((status) => status !== primaryStatus && /SWISSPORT/.test(status))
                                  : undefined;
                                const deliveryStatus = statuses.find((status) => status === 'MOVED_TO_DELIVERY');
                                const visibleStatuses = [...new Set([primaryStatus, swissportStatus, deliveryStatus].filter((status): status is FileStatus => !!status))];
                                return <div className="flex min-w-56 flex-wrap gap-1.5">
                                  {visibleStatuses.map((status) => (
                                    <Badge key={status} variant="secondary" className={cn('max-w-64 whitespace-normal break-words text-left text-xs leading-snug', statusColors[status])}>{formatShipmentStatus(status)}</Badge>
                                  ))}
                                </div>;
                              })()}
                          </td>
                          <td className="py-4 px-4">
                            {file.assignedOperationClerk ? (
                              <span className="text-sm">{file.assignedOperationClerk.name}</span>
                            ) : (
                              <span className="text-sm text-gray-400">Not assigned</span>
                            )}
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Button variant="ghost" size="sm" onClick={() => navigate('files/:id', { id: file.id })}>
                                View
                              </Button>
                              {canManipulate && user?.role === 'operations_manager' && (file.status === 'READY_FOR_OPERATIONS' || file.status === 'TAXES_PAID' || file.status === 'WAITING_FOR_PERMIT' || file.status === 'PERMITS_DONE' || hasPendingPermits(file)) && (
                                <Button size="sm" onClick={() => { setSelectedFile(file); setAssignDialogOpen(true); }}>
                                  Assign
                                </Button>
                              )}
                              {canManipulate && (user?.role === 'operations_manager' || user?.role === 'operation_clerk') &&
                               (file.status === 'READY_FOR_OPERATIONS' || file.status === 'TAXES_PAID' || file.status === 'PERMITS_DONE') && (
                                <Button size="sm" onClick={() => { setSelectedFile(file); setProcessDialogOpen(true); }}>
                                  Accept
                                </Button>
                              )}

                              {/* OPERATION CLERK UPLOADS - Only for assigned user */}
                              {(user?.role === 'operation_clerk' || user?.role === 'operations_manager') &&
                               file.assignedOperationClerkId === user?.id &&
                               !file.operationsDoneAt && file.status !== 'OPERATIONS_DONE' && (
                                <>
                                  {/* Upload Verification Photos */}
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => { setSelectedFile(file); setVerificationPhotosDialogOpen(true); }}
                                    className={file.verificationPhotos?.length ? 'bg-green-50 border-green-300' : ''}
                                  >
                                    <Upload className="w-3 h-3 mr-1" />
                                    {file.verificationPhotos?.length ? `✓ Photos (${file.verificationPhotos.length})` : 'Upload Photos'}
                                  </Button>

                                  {/* Upload Release Order */}
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => { setSelectedFile(file); setReleaseOrderDialogOpen(true); }}
                                    disabled={!canUploadAirReleaseOrder(file)}
                                    className={file.releaseOrderUrl ? 'bg-green-50 border-green-300' : !canUploadAirReleaseOrder(file) ? 'bg-gray-100 text-gray-400 border-gray-200 opacity-60 cursor-not-allowed' : ''}
                                    title={!canUploadAirReleaseOrder(file) ? airReleaseOrderBlockReason(file) : 'Upload Release Order'}
                                  >
                                    <Upload className="w-3 h-3 mr-1" />
                                    {file.releaseOrderUrl ? '✓ Release Order' : 'Release Order'}
                                  </Button>

                                  {/* Upload Port Charges (SEA only) */}
                                  {file.transportMode === 'SEA' && (
                                    <>
                                      {!file.deliveryOrderDocumentUrl && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          disabled
                                          className="bg-gray-100 text-gray-500 border-gray-300 cursor-not-allowed"
                                          title="WAITING FOR DELIVERY ORDER"
                                        >
                                          <FileText className="w-3 h-3 mr-1" />
                                          DELIVERY ORDER
                                        </Button>
                                      )}
                                      {/* Show DO Document if received */}
                                      {file.deliveryOrderDocumentUrl && (
                                        <div className="flex items-center gap-2">
                                          <Badge variant="secondary" className="bg-green-100 text-green-700 text-xs">
                                            DO Received
                                          </Badge>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => {
                                              if (file.deliveryOrderDocumentUrl) {
                                                window.open(file.deliveryOrderDocumentUrl, '_blank');
                                              }
                                            }}
                                            title="Download Delivery Order"
                                          >
                                            <FileText className="w-3 h-3 mr-1" />
                                            View DO
                                          </Button>

                                          {/* NEW: REVIEW DO Button */}
                                          {!(hasReleaseOrder(file) && hasDeliveryOrder(file)) && !file.doReviewedByOperations && (
                                            <Button
                                              size="sm"
                                              onClick={() => { setSelectedFile(file); setDoReviewDialogOpen(true); }}
                                              className="bg-purple-600 hover:bg-purple-700 text-white"
                                              title="Review and approve DO before Port Charges"
                                            >
                                              <CheckCircle className="w-3 h-3 mr-1" />
                                              REVIEW DO
                                            </Button>
                                          )}

                                          {/* Badge showing DO is approved */}
                                          {!(hasReleaseOrder(file) && hasDeliveryOrder(file)) && file.doReviewedByOperations && (
                                            <Badge variant="secondary" className="bg-blue-100 text-blue-700 text-xs">
                                              ✓ DO Approved
                                            </Badge>
                                          )}
                                        </div>
                                      )}

                                      <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => { if (!canUploadPortCharges(file)) return; setSelectedFile(file); setPortChargesAmount(file.portChargesAmount?.toString() || ''); setPortChargesFile(null); setPortChargesDialogOpen(true); }}
                                        disabled={!canUploadPortCharges(file)}
                                        className={hasPortChargesRequestData(file) ? 'bg-green-50 border-green-300' : !canUploadPortCharges(file) ? 'bg-gray-100 text-gray-400 border-gray-200 opacity-60 cursor-not-allowed' : ''}
                                        title={!hasReleaseOrder(file) ? 'Waiting for Release Order to be uploaded' : !hasDeliveryOrder(file) ? 'Waiting for Delivery Order to be uploaded' : hasPortChargesRequestData(file) ? 'Update Port Charges amount or optional attachment' : 'Enter Port Charges amount'}
                                      >
                                        <Upload className="w-3 h-3 mr-1" />
                                        {hasPortChargesRequestData(file) ? '✓ Port Charges' : !canUploadPortCharges(file) ? 'Port Charges (waiting)' : 'Port Charges'}
                                      </Button>
                                    </>
                                  )}

                                  {/* Upload Swissport Charges (AIR only) - Requires release order first */}
                                  {file.transportMode === 'AIR' && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        setSelectedFile(file);
                                        setSwissportChargesAmount(file.swissportChargesAmount?.toString() || '');
                                        setSwissportChargesFile(null);
                                        setSwissportChargesDialogOpen(true);
                                      }}
                                      className={hasSwissportChargesRequest(file) ? 'bg-green-50 border-green-300' : ''}
                                      title={isSwissportChargesPaid(file) ? 'Add an optional attachment without changing the paid charge' : 'Create or update the Swissport Charges fund request'}
                                    >
                                      <Upload className="w-3 h-3 mr-1" />
                                      {hasSwissportChargesRequest(file) ? '✓ Swissport' : 'Swissport Charges'}
                                    </Button>
                                  )}
                                </>
                              )}

                              {file.transportMode === 'SEA' && !!file.operationsDoneAt &&
                               (user?.role === 'operation_clerk' || user?.role === 'operations_manager') &&
                               file.assignedOperationClerkId === user.id && canUploadPortCharges(file) && (
                                <Button size="sm" variant="outline" onClick={() => {
                                  setSelectedFile(file);
                                  setPortChargesAmount(file.portChargesAmount?.toString() || '');
                                  setPortChargesFile(null);
                                  setPortChargesDialogOpen(true);
                                }}>
                                  <Upload className="mr-1 h-3 w-3" />
                                  {hasPortChargesRequestData(file) ? 'Update Port Charges' : 'Request Port Charges Payment'}
                                </Button>
                              )}

                              {file.transportMode === 'SEA' && hasPortChargesRequestData(file) && <ShipmentChargePaymentPanel file={file} chargeType="PORT" invoiceUrl={file.portChargesUrl} amount={file.portChargesAmount} currency={file.portChargesCurrency} />}
                              {file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && <ShipmentChargePaymentPanel file={file} chargeType="SWISSPORT" invoiceUrl={file.swissportChargesUrl} amount={file.swissportChargesAmount} currency={file.swissportChargesCurrency} />}
                              {file.transportMode === 'SEA' && (file.doChargesAmount != null || !!file.deliveryOrderChargesPayment?.status) && <ShipmentChargePaymentPanel file={file} chargeType="DELIVERY_ORDER" invoiceUrl={file.doChargesInvoiceUrl} amount={file.doChargesAmount} currency={file.doChargesCurrency} />}
                              <AdditionalChargesPanel file={file} />
                              {canConfirmShipmentChargePayment(file) && file.transportMode === 'AIR' && isSwissportChargesPaid(file) && (
                                <Button size="sm" disabled className="bg-green-600 text-white opacity-100">
                                  <CheckCircle className="w-3 h-3 mr-1" /> SWISSPORT PAID
                                </Button>
                              )}
                              {canConfirmShipmentChargePayment(file) && file.transportMode === 'SEA' && file.portChargesPaidAt && (
                                <Button size="sm" disabled className="bg-green-600 text-white opacity-100">
                                  <CheckCircle className="w-3 h-3 mr-1" /> PORT CHARGES PAID
                                </Button>
                              )}

                              {/* OPERATIONS COMPLETED - SEA button stays visible until all required steps are complete */}
                              {user?.role === 'operation_clerk' &&
                               file.assignedOperationClerkId === user?.id &&
                               file.transportMode === 'SEA' &&
                               file.status !== 'OPERATIONS_DONE' && !file.operationsDoneAt && (
                                <Button
                                  size="sm"
                                  disabled={!canMarkSeaOperationsDone(file)}
                                  onClick={() => handleOperationsDone(file)}
                                  className={canMarkSeaOperationsDone(file) ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-gray-300 text-gray-600 cursor-not-allowed'}
                                  title={seaOperationsBlockReason(file)}
                                >
                                  <CheckCircle className="w-3 h-3 mr-1" />
                                  Operations Completed
                                </Button>
                              )}
                              {user?.role === 'operation_clerk' && file.assignedOperationClerkId === user?.id && file.transportMode === 'SEA' && file.status !== 'OPERATIONS_DONE' && !file.operationsDoneAt && !canMarkSeaOperationsDone(file) && (
                                <span className="w-full basis-full text-xs font-medium text-amber-700" role="status">
                                  {seaOperationsBlockReason(file)}
                                </span>
                              )}

                              {/* AIR OPERATIONS COMPLETED stays visible while requirements are pending */}
                              {user?.role === 'operation_clerk' &&
                               file.assignedOperationClerkId === user?.id &&
                               file.transportMode === 'AIR' &&
                               file.status !== 'OPERATIONS_DONE' && !file.operationsDoneAt && (
                                <Button
                                  size="sm"
                                  disabled={!canMarkAirOperationsDone(file)}
                                  onClick={() => handleOperationsDone(file)}
                                  className={canMarkAirOperationsDone(file) ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-gray-300 text-gray-600 cursor-not-allowed'}
                                  title={airOperationsBlockReason(file)}
                                >
                                  <CheckCircle className="w-3 h-3 mr-1" />
                                  Operations Completed
                                </Button>
                              )}

                              {/* CARGO VERIFICATION FORM - Available for all shipments that have operation clerk assigned */}
                              {user?.role === 'operation_clerk' &&
                               file.assignedOperationClerkId === user?.id &&
                               !file.cargoVerificationForm && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenVerificationForm(file)}
                                  className="border-purple-600 text-purple-600 hover:bg-purple-50"
                                  title="Fill cargo verification form (can be done at any time)"
                                >
                                  <ClipboardList className="w-3 h-3 mr-1" />
                                  Fill Verification Form
                                </Button>
                              )}

                              {/* VIEW/PRINT VERIFICATION FORM - After form is completed */}
                              {user?.role === 'operation_clerk' && file.assignedOperationClerkId === user.id && file.cargoVerificationForm && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handlePrintVerificationForm(file)}
                                  className="bg-green-50 border-green-300 text-green-700"
                                  title="View and print completed verification form"
                                >
                                  <Printer className="w-3 h-3 mr-1" />
                                  View/Print Form
                                </Button>
                              )}

                              {user?.role === 'permits_clerk' && !!file.requiredPermits?.length && (
                                <div className="w-full basis-full rounded-lg p-3 space-y-3">
                                  {file.requiredPermits.map((permit) => (
                                    <div key={permit.id} className="flex flex-wrap items-center gap-2 rounded-md border bg-white p-3">
                                      <span className="min-w-24 font-medium">{permit.name}</span>
                                      {permit.kind === 'COC' && file.documents.some((document) => document.documentType === 'coc') ? (
                                        <Badge variant="secondary" className="bg-blue-100 text-blue-700">COC uploaded at file opening</Badge>
                                      ) : (
                                        <div className="flex items-center gap-3" role="radiogroup" aria-label={`${permit.name} availability`}>
                                          <label className="flex items-center gap-1 text-sm">
                                            <input type="radio" name={`permit-available-${file.id}-${permit.id}`} checked={permit.permitAvailable === true} disabled={!!permit.permitUrl || !!permit.invoiceUrl} onChange={() => handleRequiredPermitAvailability(file, permit.id, true)} />
                                            Available
                                          </label>
                                          <label className="flex items-center gap-1 text-sm">
                                            <input type="radio" name={`permit-available-${file.id}-${permit.id}`} checked={permit.permitAvailable === false} disabled={!!permit.permitUrl || !!permit.invoiceUrl} onChange={() => handleRequiredPermitAvailability(file, permit.id, false)} />
                                            Not available
                                          </label>
                                        </div>
                                      )}
                                      {permit.permitAvailable === true && !permit.permitUrl && (
                                        <Input
                                          type="file"
                                          accept="application/pdf,.pdf"
                                          className="max-w-xs"
                                          aria-label={`Upload available ${permit.name} permit PDF`}
                                          onChange={(event) => {
                                            const issuedPermit = event.currentTarget.files?.[0];
                                            if (issuedPermit) handleRequiredPermitUpload(file, permit.id, issuedPermit);
                                            event.currentTarget.value = '';
                                          }}
                                        />
                                      )}
                                      {permit.permitUrl && (
                                        <a href={permit.permitUrl} download={`${permit.name.replace(/[\\/:*?"<>|]/g, '-')}.pdf`} className="text-sm text-green-700 underline">
                                          View/download {permit.name} permit (PDF)
                                        </a>
                                      )}
                                      {permit.permitUrl && !permit.permitApprovedAt && (
                                        <Button size="sm" onClick={() => handleApproveRequiredPermit(file, permit.id)} className="bg-green-600 text-white hover:bg-green-700">
                                          <CheckCircle className="w-3 h-3 mr-1" /> Approve Permit
                                        </Button>
                                      )}
                                      {permit.permitApprovedAt && <Badge className="bg-green-100 text-green-700">✓ Approved</Badge>}
                                      {permit.permitAvailable === false && !permit.invoiceUrl && (
                                        <Input
                                          type="file"
                                          accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                                          className="max-w-xs"
                                          aria-label={`Upload ${permit.name} invoice`}
                                          onChange={(event) => {
                                            const invoice = event.currentTarget.files?.[0];
                                            if (invoice) handleRequiredPermitInvoiceUpload(file, permit.id, invoice);
                                            event.currentTarget.value = '';
                                          }}
                                        />
                                      )}
                                      {permit.invoiceUrl && (
                                        <a href={permit.invoiceUrl} download={`${permit.name}-invoice`} className="text-sm text-blue-700 underline">
                                          View/download invoice
                                        </a>
                                      )}
                                      {permit.invoiceUrl && !isPermitPaymentConfirmed(permit) && <Badge className={permit.paymentFlow?.status === 'OFFICE_ON_QUEUE' ? 'bg-amber-100 text-amber-800' : permit.paymentFlow?.status === 'OFFICE_READY_FOR_CASHIER' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-700'}>{({
                                        PENDING_CONTACT_PERSON: 'Waiting for Contact Person payer selection',
                                        CLIENT_PAYMENT_PENDING: 'Waiting for client payment',
                                        CLIENT_PROOF_SUBMITTED: 'Awaiting Permits Clerk payment confirmation',
                                        OFFICE_PAYMENT_AWAITING_REFLECTION: 'Awaiting Permits Clerk payment reflection',
                                        PAYMENT_REFLECTED: 'Payment reflected',
                                        OFFICE_PENDING_OPERATIONS: 'Waiting for Operations Manager',
                                        OFFICE_PENDING_COO: 'Waiting for COO',
                                        OFFICE_PENDING_FINANCE: 'Waiting for Finance Manager',
                                        OFFICE_ON_QUEUE: 'Queued · Finance Manager action',
                                        OFFICE_READY_FOR_CASHIER: 'Approved for Cashier',
                                        PAID: 'Payment confirmed',
                                        REJECTED: 'Rejected · resubmission required',
                                      } as Record<string, string>)[permit.paymentFlow?.status || 'PENDING_CONTACT_PERSON']}</Badge>}
                                      {permit.invoiceUrl && ['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(permit.paymentFlow?.status || '') && (file.assignedPermitsClerkId === user?.id || permit.paymentFlow?.requestedBy === user?.id) && (
                                        <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => void handlePermitPaymentReflected(file, permit.id)}>
                                          <CheckCircle className="mr-1 h-4 w-4" />PAYMENT REFLECTED
                                        </Button>
                                      )}
                                      {permit.invoiceUrl && isPermitPaymentConfirmed(permit) && <Badge className="bg-green-100 text-green-700">✓ Payment confirmed · Permit upload optional</Badge>}
                                      {permit.permitAvailable === false && isPermitPaymentConfirmed(permit) && !permit.permitUrl && (
                                        <Input
                                          type="file"
                                          accept="application/pdf,.pdf"
                                          className="max-w-xs"
                                          aria-label={`Optional upload of paid ${permit.name} permit PDF`}
                                          onChange={(event) => {
                                            const issuedPermit = event.currentTarget.files?.[0];
                                            if (issuedPermit) handleRequiredPermitUpload(file, permit.id, issuedPermit);
                                            event.currentTarget.value = '';
                                          }}
                                        />
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {user?.role === 'operation_clerk' && (!!file.requiredPermits?.length || !!file.permitDocumentUrl) && (
                                <div className="w-full basis-full rounded-lg border border-green-200 bg-green-50 p-3 space-y-2">
                                  <p className="font-semibold text-green-900">Approved permits for Operations</p>
                                  {file.requiredPermits?.map((permit) => {
                                    const isApproved = !!permit.permitApprovedAt || !!file.permitsDoneAt || file.status === 'PERMITS_DONE';
                                    return (
                                      <div key={permit.id} className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-medium">{permit.name}</span>
                                        {permit.permitUrl && isApproved ? (
                                          <a href={permit.permitUrl} download={`${permit.name.replace(/[\\/:*?"<>|]/g, '-')}.pdf`} className="text-sm text-blue-700 underline">
                                            Download {permit.name} permit (PDF)
                                          </a>
                                        ) : permit.permitUrl ? (
                                          <Badge className="bg-amber-100 text-amber-800">Uploaded; awaiting Permits Clerk approval</Badge>
                                        ) : isPermitPaymentConfirmed(permit) ? (
                                          <Badge className="bg-green-100 text-green-800">Payment confirmed · upload optional</Badge>
                                        ) : (
                                          <Badge className="bg-amber-100 text-amber-800">Waiting for permit upload or payment</Badge>
                                        )}
                                      </div>
                                    );
                                  })}
                                  {file.permitDocumentUrl && (
                                    <a href={file.permitDocumentUrl} download={`Permit-${file.fileNumber}.pdf`} className="text-sm text-blue-700 underline">
                                      Download uploaded permit (PDF)
                                    </a>
                                  )}
                                </div>
                              )}
                              {(user?.role === 'finance_manager' || user?.role === 'cashier') && <div className="w-full basis-full"><PermitPaymentPanel file={file} /></div>}
                              {user?.role === 'operation_clerk' && file.assignedOperationClerkId === user.id && file.cargoVerificationDocumentUrl && (
                                <a href={file.cargoVerificationDocumentUrl} download={`Cargo-Verification-${file.fileNumber}.pdf`} className="text-sm text-blue-700 underline">
                                  Download Verification Form
                                </a>
                              )}
                              {/* PERMITS CLERK WORKFLOW */}
                              {user?.role === 'permits_clerk' && !file.requiredPermits?.length && (
                                <>
                                  {/* Upload Permit Invoice Button */}
                                  {file.status === 'RECEIVED_BY_CLERK' && !file.permitInvoiceUrl && (
                                    <Button
                                      size="sm"
                                      onClick={() => { setSelectedFile(file); setPermitInvoiceDialogOpen(true); }}
                                    >
                                      <Upload className="w-4 h-4 mr-1" />
                                      Upload Permit Invoice
                                    </Button>
                                  )}

                                  {/* Waiting for Permit Payment Status */}
                                  {file.status === 'WAITING_FOR_PERMIT_PAYMENTS' && (
                                    <Badge variant="secondary" className="bg-amber-100 text-amber-700 text-xs">
                                      {({
                                        PENDING_CONTACT_PERSON: 'Waiting for Contact Person payer selection',
                                        CLIENT_PAYMENT_PENDING: 'Waiting for client payment',
                                        CLIENT_PROOF_SUBMITTED: 'Awaiting Permits Clerk payment confirmation',
                                        OFFICE_PAYMENT_AWAITING_REFLECTION: 'Awaiting Permits Clerk payment reflection',
                                        PAYMENT_REFLECTED: 'Payment reflected',
                                        OFFICE_PENDING_OPERATIONS: 'Waiting for Operations Manager',
                                        OFFICE_PENDING_COO: 'Waiting for COO',
                                        OFFICE_PENDING_FINANCE: 'Waiting for Finance Manager',
                                        OFFICE_ON_QUEUE: 'Queued · Finance Manager action',
                                        OFFICE_READY_FOR_CASHIER: 'Approved for Cashier',
                                        PAID: 'Payment confirmed',
                                        REJECTED: 'Rejected · resubmission required',
                                      } as Record<string, string>)[file.permitPaymentFlow?.status || 'PENDING_CONTACT_PERSON']}
                                    </Badge>
                                  )}

                                  {['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(file.permitPaymentFlow?.status || '') && (file.assignedPermitsClerkId === user?.id || file.permitPaymentFlow?.requestedBy === user?.id) && (
                                    <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => void handlePermitPaymentReflected(file)}>
                                      <CheckCircle className="mr-1 h-4 w-4" />PAYMENT REFLECTED
                                    </Button>
                                  )}

                                  {/* Upload Permit Document (after payment) */}
                                  {(file.status === 'PERMIT_PAYMENTS_DONE' || ['PAYMENT_REFLECTED', 'PAID'].includes(file.permitPaymentFlow?.status || '') || !!file.permitPaymentsDoneAt || !!file.permitsDoneAt) && !file.permitDocumentUrl && (
                                    <Button
                                      size="sm"
                                      onClick={() => { setSelectedFile(file); setPermitDocumentDialogOpen(true); }}
                                      className="bg-blue-600 hover:bg-blue-700 text-white"
                                    >
                                      <Upload className="w-4 h-4 mr-1" />
                                      Upload Permit Document (Optional)
                                    </Button>
                                  )}

                                </>
                              )}

                              {user?.role === 'permits_clerk' && hasPermitWorkflow(file) && !permitsAlreadyCompleted(file) && (
                                <Button size="sm" disabled={!permitsReadyToProceed(file)} onClick={() => { setSelectedFile(file); setPermitsDoneDialogOpen(true); }} className={permitsReadyToProceed(file) ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-slate-200 text-slate-500'} title={permitsReadyToProceed(file) ? 'Payments confirmed. Proceed to Operations; paid permit uploads are optional.' : 'Confirm each permit payment, or upload and approve available permits first'}>
                                  <FileCheck className="mr-1 h-4 w-4" />Proceed
                                </Button>
                              )}

                              {/* PERMITS DONE Button - Visible to all for status tracking */}
                              {file.permitsDoneAt && (
                                <Badge variant="secondary" className="bg-green-100 text-green-700 text-xs">
                                  ✓ Permits Complete
                                </Badge>
                              )}

                              {/* Show WAITING FOR PERMITS status to all users */}
                              {file.status === 'RECEIVED_BY_CLERK' && !file.permitInvoiceUrl && user?.role !== 'permits_clerk' && (
                                <Badge variant="secondary" className="bg-amber-100 text-amber-700 text-xs">
                                  Waiting for Permits
                                </Badge>
                              )}

                              {/* ETA/ETB Button - For shipping line clerk (SEA shipments) */}
                              {user?.role === 'shipping_line_clerk' && file.transportMode === 'SEA' &&
                               (file.status === 'RECEIVED_BY_CLERK' || file.status === 'PERMITS_DONE' ||
                                file.status === 'WAITING_FOR_PERMIT_PAYMENTS' || file.status === 'PERMIT_PAYMENTS_DONE') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => { setSelectedFile(file); setEtaEtbDialogOpen(true); }}
                                  className={file.eta ? 'bg-blue-50 border-blue-300 text-blue-700' : ''}
                                >
                                  <Ship className="w-4 h-4 mr-1" />
                                  {file.eta ? '✓ ETA/ETB' : 'Set ETA/ETB'}
                                </Button>
                              )}

                              {/* Delivery Order Workflow - For shipping line clerk (SEA shipments) */}
                              {user?.role === 'shipping_line_clerk' && file.transportMode === 'SEA' && (
                                <>
                                  {/* Upload Invoice Button */}
                                  {file.status === 'PERMITS_DONE' && !file.deliveryOrderInvoiceUrl && (
                                    <Button
                                      size="sm"
                                      onClick={() => { setSelectedFile(file); setDeliveryOrderDialogOpen(true); }}
                                    >
                                      <Upload className="w-4 h-4 mr-1" />
                                      Upload DO Invoice
                                    </Button>
                                  )}

                                  {/* Waiting for Payment Status */}
                                  {file.status === 'WAITING_FOR_DO_PAYMENT' && (
                                    <Badge variant="secondary" className="bg-amber-100 text-amber-700 text-xs">
                                      Waiting for DO Payment
                                    </Badge>
                                  )}

                                  {/* Submit Delivery Order Button (after payment) */}
                                  {file.status === 'DELIVERY_ORDER_PAYMENTS_DONE' && !file.deliveryOrderSubmittedAt && (
                                    <Button
                                      size="sm"
                                      onClick={() => { setSelectedFile(file); setDeliveryOrderDialogOpen(true); }}
                                      className="bg-green-600 hover:bg-green-700 text-white"
                                    >
                                      <CheckCircle className="w-4 h-4 mr-1" />
                                      Submit Delivery Order
                                    </Button>
                                  )}
                                </>
                              )}

                              {/* Petty Cash button for operations manager and operation clerk - Navigate with file pre-selected */}
                              {(user?.role === 'operations_manager' || user?.role === 'operation_clerk') && hasPermission('create_petty_cash_request') && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => navigate('petty-cash', { fileId: file.id })}
                                >
                                  <DollarSign className="w-3 h-3 mr-1" />
                                  Petty Cash
                                </Button>
                              )}
                              {!canManipulate && user?.role !== 'operation_clerk' && (
                                <Badge variant="secondary" className="text-xs bg-orange-100 text-orange-700">
                                  View Only
                                </Badge>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={processDialogOpen} onOpenChange={setProcessDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Accept File</DialogTitle>
            <DialogDescription>
              {selectedFile && `Accept file ${selectedFile.fileNumber} for processing`}
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <p className="text-sm text-gray-600">
              By accepting this file, you acknowledge that you will be responsible for:
            </p>
            <ul className="list-disc list-inside mt-2 text-sm text-gray-600 space-y-1">
              {selectedFile?.transportMode === 'AIR' ? (
                <>
                  <li>Coordinating with the Permits Clerk on required permits</li>
                  <li>Following up until the cargo clearance process is complete</li>
                </>
              ) : (
                <>
                  <li>Processing permits and required documentation</li>
                  <li>Coordinating with shipping lines</li>
                  <li>Arranging cargo collection and delivery</li>
                </>
              )}
            </ul>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setProcessDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAcceptFile}>
              <CheckCircle className="w-4 h-4 mr-2" />
              Accept File
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={pettyCashDialogOpen} onOpenChange={setPettyCashDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Petty Cash</DialogTitle>
            <DialogDescription>
              Submit a petty cash request for operational expenses
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>File (Optional)</Label>
              <Select
                value={selectedFile ? selectedFile.id : 'none'}
                onValueChange={(id: string) => {
                  if (id) {
                    setSelectedFile(files.find((f: ShipmentFile) => f.id === id) || null);
                  } else {
                    setSelectedFile(null);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a file (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No file - General request</SelectItem>
                  {files
                    .filter((f: ShipmentFile) => f.assignedOperationClerkId === user?.id)
                    .map((file: ShipmentFile) => (
                      <SelectItem key={file.id} value={file.id}>
                        {file.fileNumber} - {file.client?.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500">
                You can request petty cash without selecting a file
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Amount</Label>
                <Input
                  type="number"
                  placeholder="0.00"
                  value={pettyCashForm.amount}
                  onChange={(e) => setPettyCashForm({ ...pettyCashForm, amount: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Currency</Label>
                <Select
                  value={pettyCashForm.currency}
                  onValueChange={(v: string) => setPettyCashForm({ ...pettyCashForm, currency: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TZS">TZS</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description *</Label>
              <Textarea
                placeholder="Describe what the funds are for..."
                value={pettyCashForm.description}
                onChange={(e) => setPettyCashForm({ ...pettyCashForm, description: e.target.value })}
                rows={4}
              />
            </div>

            <div className="p-3 bg-blue-50 rounded-lg">
              <p className="text-sm text-blue-700">
                {selectedFile
                  ? `Request will be linked to file: ${selectedFile.fileNumber}`
                  : 'This will be a general petty cash request (not linked to any file)'}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setPettyCashDialogOpen(false);
              setPettyCashForm({ amount: '', currency: 'TZS', description: '' });
              setSelectedFile(null);
            }}>
              Cancel
            </Button>
            <Button
              onClick={handlePettyCashRequest}
              disabled={!pettyCashForm.amount || !pettyCashForm.description}
            >
              <DollarSign className="w-4 h-4 mr-2" />
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Operation Clerk</DialogTitle>
            <DialogDescription>
              {selectedFile && `Assign an operation clerk to file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {!selectedFile && (
              <div className="space-y-2">
                <Label>Select File</Label>
                <Select
                  value=""
                  onValueChange={(fileId: string) => {
                    const file = files.find(f => f.id === fileId);
                    setSelectedFile(file || null);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a file to assign" />
                  </SelectTrigger>
                  <SelectContent>
                    {files
                    .filter(f => f.status === 'READY_FOR_OPERATIONS' || f.status === 'WAITING_FOR_PERMIT' || f.status === 'PERMITS_DONE' || hasPendingPermits(f))
                      .map((file) => (
                        <SelectItem key={file.id} value={file.id}>
                          {file.fileNumber} - {file.client?.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>Select Operation Clerk</Label>
              <Select value={selectedClerk} onValueChange={setSelectedClerk}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose an operation clerk" />
                </SelectTrigger>
                <SelectContent>
                  {operationClerks.map((clerk: User) => {
                    const workload = getOperationClerkWorkload(clerk.id, files);
                    return (
                      <SelectItem key={clerk.id} value={clerk.id}>
                        <div className="flex items-center justify-between w-full">
                          <span>{clerk.name}</span>
                          <span className="text-xs text-gray-500 ml-4">
                            ({workload.totalAssigned} files)
                          </span>
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAssignClerk} disabled={!selectedClerk || !selectedFile}>
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permit Invoice Upload Dialog */}
      <Dialog open={permitInvoiceDialogOpen} onOpenChange={setPermitInvoiceDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Permit Invoice</DialogTitle>
            <DialogDescription>
              {selectedFile && `Upload permit invoice for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <Upload className="w-6 h-6 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-blue-700">
                  Upload the permit invoice. After payment is confirmed, the Permits Clerk can select Proceed. Permit documents can be uploaded later.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Permit Invoice *</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setPermitForm({ ...permitForm, invoiceFile: e.target.files[0] });
                    }
                  }}
                  className="hidden"
                  id="permit-invoice-upload"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.xls"
                />
                <label htmlFor="permit-invoice-upload" className="cursor-pointer">
                  <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">
                    {permitForm.invoiceFile
                      ? permitForm.invoiceFile.name
                      : 'Click to upload permit invoice'}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    Supported: PDF, DOC, Images, Excel
                  </p>
                </label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setPermitInvoiceDialogOpen(false);
              setPermitForm({ invoiceFile: null, documentFile: null });
            }}>
              Cancel
            </Button>
            <Button
              onClick={handlePermitInvoiceUpload}
              disabled={!permitForm.invoiceFile}
            >
              <Upload className="w-4 h-4 mr-2" />
              Upload Invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permit Document Upload Dialog */}
      <Dialog open={permitDocumentDialogOpen} onOpenChange={setPermitDocumentDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Permit Document</DialogTitle>
            <DialogDescription>
              {selectedFile && `Upload permit document for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-200">
              <CheckCircle className="w-6 h-6 text-green-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-green-700">
                  Payment confirmed. You may upload the permit document now or after selecting Proceed.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Permit Document (optional)</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setPermitForm({ ...permitForm, documentFile: e.target.files[0] });
                    }
                  }}
                  className="hidden"
                  id="permit-document-upload"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                />
                <label htmlFor="permit-document-upload" className="cursor-pointer">
                  <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">
                    {permitForm.documentFile
                      ? permitForm.documentFile.name
                      : 'Click to upload permit document'}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    Supported: PDF, DOC, Images
                  </p>
                </label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setPermitDocumentDialogOpen(false);
              setPermitForm({ invoiceFile: null, documentFile: null });
            }}>
              Cancel
            </Button>
            <Button
              onClick={handlePermitDocumentUpload}
              disabled={!permitForm.documentFile}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Upload className="w-4 h-4 mr-2" />
              Upload Document
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permits Done Dialog */}
      <Dialog open={permitsDoneDialogOpen} onOpenChange={setPermitsDoneDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Proceed to Operations</DialogTitle>
            <DialogDescription>
              {selectedFile && `Confirm all permits for file ${selectedFile.fileNumber} are complete and release the file to Operations`}
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="flex items-center gap-3 p-4 bg-green-50 rounded-lg border border-green-200">
              <FileCheck className="w-8 h-8 text-green-600 flex-shrink-0" />
              <div>
                <p className="font-medium text-green-900">Permits Completion</p>
                <p className="text-sm text-green-700 mt-1">
                  By selecting Proceed, you confirm that each required permit payment is complete or that an available permit has been approved. Paid permit documents can be uploaded later.
                </p>
              </div>
            </div>

            {selectedFile && (
              <div className="mt-4 space-y-2 p-4 bg-gray-50 rounded-lg">
                <p className="text-sm font-medium">File Details:</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  <div>
                    <span className="text-gray-500">File Number:</span>
                    <p className="font-mono font-medium">{selectedFile.fileNumber}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Client:</span>
                    <p className="font-medium">{selectedFile.client?.name}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Transport Mode:</span>
                    <p>{selectedFile.transportMode}</p>
                  </div>
                  <div>
                    <span className="text-gray-500">Shipment Type:</span>
                    <p>{selectedFile.shipmentType}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPermitsDoneDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handlePermitsDone} className="bg-green-600 hover:bg-green-700 text-white">
              <FileCheck className="w-4 h-4 mr-2" />
              Proceed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ETA/ETB Dialog - For Shipping Line Clerk */}
      <Dialog open={etaEtbDialogOpen} onOpenChange={setEtaEtbDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set ETA/ETB Information</DialogTitle>
            <DialogDescription>
              {selectedFile && `Enter estimated arrival times for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <Ship className="w-6 h-6 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-blue-700">
                  {selectedFile?.transportMode === 'SEA'
                    ? 'For SEA shipments, both ETA and ETB are required'
                    : 'Enter the estimated time of arrival for this shipment'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>ETA (Estimated Time of Arrival) *</Label>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-gray-400" />
                <Input
                  type="date"
                  value={etaEtbForm.eta}
                  onChange={(e) => setEtaEtbForm({ ...etaEtbForm, eta: e.target.value })}
                  className="flex-1"
                />
              </div>
            </div>

            {selectedFile?.transportMode === 'SEA' && (
              <div className="space-y-2">
                <Label>ETB (Estimated Time of Berthing) *</Label>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-gray-400" />
                  <Input
                    type="date"
                    value={etaEtbForm.etb}
                    onChange={(e) => setEtaEtbForm({ ...etaEtbForm, etb: e.target.value })}
                    className="flex-1"
                  />
                </div>
              </div>
            )}

            {selectedFile && (selectedFile.eta || selectedFile.etb) && (
              <div className="p-3 bg-green-50 rounded-lg border border-green-200">
                <p className="text-sm text-green-700 font-medium mb-2">Current Values:</p>
                {selectedFile.eta && (
                  <p className="text-sm text-green-600">
                    ETA: {new Date(selectedFile.eta).toLocaleDateString()}
                  </p>
                )}
                {selectedFile.etb && (
                  <p className="text-sm text-green-600">
                    ETB: {new Date(selectedFile.etb).toLocaleDateString()}
                  </p>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setEtaEtbDialogOpen(false);
              setEtaEtbForm({ eta: '', etb: '' });
            }}>
              Cancel
            </Button>
            <Button onClick={handleEtaEtbSubmit}>
              <Ship className="w-4 h-4 mr-2" />
              Save ETA/ETB
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delivery Order Dialog - For Shipping Line Clerk */}
      <Dialog open={deliveryOrderDialogOpen} onOpenChange={setDeliveryOrderDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {selectedFile?.status === 'PERMITS_DONE'
                ? 'Upload Delivery Order Invoice'
                : 'Submit Delivery Order'}
            </DialogTitle>
            <DialogDescription>
              {selectedFile && `Delivery order workflow for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {selectedFile?.status === 'PERMITS_DONE' && (
              <>
                <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                  <Upload className="w-6 h-6 text-blue-600 flex-shrink-0" />
                  <div>
                    <p className="text-sm text-blue-700">
                      Upload the delivery order invoice. After payment is confirmed, you can submit the delivery order document.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Delivery Order Invoice *</Label>
                  <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-blue-400 transition-colors cursor-pointer">
                    <input
                      type="file"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setDeliveryOrderForm({ ...deliveryOrderForm, invoiceFile: e.target.files[0] });
                        }
                      }}
                      className="hidden"
                      id="do-invoice-upload"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.xls"
                    />
                    <label htmlFor="do-invoice-upload" className="cursor-pointer">
                      <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                      <p className="text-sm text-gray-500">
                        {deliveryOrderForm.invoiceFile
                          ? deliveryOrderForm.invoiceFile.name
                          : 'Click to upload invoice'}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        Supported: PDF, DOC, Images, Excel
                      </p>
                    </label>
                  </div>
                </div>
              </>
            )}

            {selectedFile?.status === 'DELIVERY_ORDER_PAYMENTS_DONE' && (
              <>
                <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-200">
                  <CheckCircle className="w-6 h-6 text-green-600 flex-shrink-0" />
                  <div>
                    <p className="text-sm text-green-700">
                      Payment confirmed! Upload the delivery order document to complete the submission.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Delivery Order Document *</Label>
                  <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-blue-400 transition-colors cursor-pointer">
                    <input
                      type="file"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setDeliveryOrderForm({ ...deliveryOrderForm, documentFile: e.target.files[0] });
                        }
                      }}
                      className="hidden"
                      id="do-document-upload"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    />
                    <label htmlFor="do-document-upload" className="cursor-pointer">
                      <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                      <p className="text-sm text-gray-500">
                        {deliveryOrderForm.documentFile
                          ? deliveryOrderForm.documentFile.name
                          : 'Click to upload delivery order'}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        Supported: PDF, DOC, Images
                      </p>
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Drop Off Document (optional)</Label>
                  <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-blue-400 transition-colors cursor-pointer">
                    <input
                      type="file"
                      onChange={(e) => setDeliveryOrderForm({ ...deliveryOrderForm, dropOffFile: e.target.files?.[0] || null })}
                      className="hidden"
                      id="do-drop-off-upload"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    />
                    <label htmlFor="do-drop-off-upload" className="cursor-pointer">
                      <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                      <p className="text-sm text-gray-500">{deliveryOrderForm.dropOffFile?.name || 'Click to upload Drop Off document'}</p>
                      <p className="text-xs text-gray-400 mt-1">Optional · PDF, DOC, or image</p>
                    </label>
                  </div>
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setDeliveryOrderDialogOpen(false);
              setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null });
            }}>
              Cancel
            </Button>
            {selectedFile?.status === 'PERMITS_DONE' && (
              <Button
                onClick={handleDeliveryOrderInvoiceUpload}
                disabled={!deliveryOrderForm.invoiceFile}
              >
                <Upload className="w-4 h-4 mr-2" />
                Upload Invoice
              </Button>
            )}
            {selectedFile?.status === 'DELIVERY_ORDER_PAYMENTS_DONE' && (
              <Button
                onClick={handleDeliveryOrderSubmit}
                disabled={!deliveryOrderForm.documentFile}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                <CheckCircle className="w-4 h-4 mr-2" />
                Submit Delivery Order
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Verification Photos Dialog */}
      <Dialog open={verificationPhotosDialogOpen} onOpenChange={setVerificationPhotosDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Verification Photos</DialogTitle>
            <DialogDescription>
              {selectedFile && `Upload verification photos for file ${selectedFile.fileNumber} (Max 7 photos)`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Select Photos (1-7)</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files) {
                      const files = Array.from(e.target.files).slice(0, 7);
                      setVerificationPhotos(files);
                    }
                  }}
                  className="hidden"
                  id="verification-photos-upload"
                />
                <label htmlFor="verification-photos-upload" className="cursor-pointer">
                  <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">Click to upload photos</p>
                  <p className="text-xs text-gray-400 mt-1">Maximum 7 photos (JPG, PNG)</p>
                </label>
              </div>

              {verificationPhotos.length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-medium">Selected Photos ({verificationPhotos.length}/7):</p>
                  {verificationPhotos.map((file, index) => (
                    <div key={index} className="flex items-center gap-2 p-2 bg-green-50 rounded text-sm">
                      <FileText className="w-4 h-4 text-green-600" />
                      <span className="flex-1">{file.name}</span>
                      <Button size="sm" variant="ghost" onClick={() => setVerificationPhotos(verificationPhotos.filter((_, i) => i !== index))}>×</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
              <p className="text-sm text-blue-700">
                <span className="font-medium">Note:</span> Upload clear photos of the cargo for verification purposes. Maximum 7 photos allowed.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setVerificationPhotosDialogOpen(false); setVerificationPhotos([]); }}>Cancel</Button>
            <Button onClick={handleUploadVerificationPhotos} disabled={verificationPhotos.length === 0 || verificationPhotos.length > 7}>
              <Upload className="w-4 h-4 mr-2" />
              Upload {verificationPhotos.length} Photo{verificationPhotos.length !== 1 ? 's' : ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Release Order Dialog */}
      <Dialog open={releaseOrderDialogOpen} onOpenChange={setReleaseOrderDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Release Order</DialogTitle>
            <DialogDescription>
              {selectedFile && `Upload release order for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Select Release Order Document</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setReleaseOrderFile(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                  id="release-order-upload"
                />
                <label htmlFor="release-order-upload" className="cursor-pointer">
                  <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">Click to upload release order</p>
                  <p className="text-xs text-gray-400 mt-1">PDF, JPG, PNG</p>
                </label>
              </div>

              {releaseOrderFile && (
                <div className="mt-3 p-2 bg-green-50 rounded text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-green-600" />
                  <span className="flex-1">{releaseOrderFile.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => setReleaseOrderFile(null)}>×</Button>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setReleaseOrderDialogOpen(false); setReleaseOrderFile(null); }}>Cancel</Button>
            <Button onClick={handleUploadReleaseOrder} disabled={!releaseOrderFile}>
              <Upload className="w-4 h-4 mr-2" />
              Upload Release Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Port Charges Dialog */}
      <Dialog open={portChargesDialogOpen} onOpenChange={setPortChargesDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Port Charges</DialogTitle>
            <DialogDescription>
              {selectedFile && `Upload port charges for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2"><Label>Port Charges amount (TZS) *</Label><Input type="number" min="0" value={portChargesAmount} onChange={(event) => setPortChargesAmount(event.target.value)} placeholder="Enter charge amount" /></div>
            <div className="space-y-2">
              <Label>Optional attachment (photo or document)</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  accept="image/*,.pdf,.doc,.docx"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setPortChargesFile(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                  id="port-charges-upload"
                />
                <label htmlFor="port-charges-upload" className="cursor-pointer">
                  <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">Click to attach Port Charges evidence (optional)</p>
                  <p className="text-xs text-gray-400 mt-1">Photo, PDF, DOC, DOCX</p>
                </label>
              </div>

              {portChargesFile && (
                <div className="mt-3 p-2 bg-green-50 rounded text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-green-600" />
                  <span className="flex-1">{portChargesFile.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => setPortChargesFile(null)}>×</Button>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setPortChargesDialogOpen(false); setPortChargesFile(null); setPortChargesAmount(''); }}>Cancel</Button>
            <Button onClick={handleUploadPortCharges} disabled={!portChargesAmount}>
              <Upload className="w-4 h-4 mr-2" />
              Upload Port Charges
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload Swissport Charges Dialog */}
      <Dialog open={swissportChargesDialogOpen} onOpenChange={setSwissportChargesDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Swissport Charges Payment</DialogTitle>
            <DialogDescription>
              {selectedFile && `Enter the Swissport amount for file ${selectedFile.fileNumber}. The contact person will select who pays before the approval and payment steps.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2"><Label>Swissport Charges amount (TZS) *</Label><Input type="number" min="0" value={swissportChargesAmount} onChange={(event) => setSwissportChargesAmount(event.target.value)} placeholder="Enter charge amount" disabled={!!selectedFile && isSwissportChargesPaid(selectedFile)} /></div>
            <div className="space-y-2">
              <Label>Optional attachment (photo or document)</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  accept="image/*,.pdf,.doc,.docx"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setSwissportChargesFile(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                  id="swissport-charges-upload"
                />
                <label htmlFor="swissport-charges-upload" className="cursor-pointer">
                  <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">Click to attach Swissport Charges evidence (optional)</p>
                  <p className="text-xs text-gray-400 mt-1">Photo, PDF, DOC, DOCX</p>
                </label>
              </div>

              {swissportChargesFile && (
                <div className="mt-3 p-2 bg-green-50 rounded text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-green-600" />
                  <span className="flex-1">{swissportChargesFile.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => setSwissportChargesFile(null)}>×</Button>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setSwissportChargesDialogOpen(false); setSwissportChargesFile(null); setSwissportChargesAmount(''); }}>Cancel</Button>
            <Button onClick={handleUploadSwissportCharges} disabled={!swissportChargesAmount || (!!selectedFile && isSwissportChargesPaid(selectedFile) && !swissportChargesFile)}>
              <Upload className="w-4 h-4 mr-2" />
              {selectedFile && isSwissportChargesPaid(selectedFile) ? 'Save Optional Attachment' : 'Submit Payment Request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cargo Verification Form Dialog */}
      <Dialog open={verificationFormDialogOpen && user?.role === 'operation_clerk'} onOpenChange={setVerificationFormDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5" />
              Cargo Verification Form
            </DialogTitle>
            <DialogDescription>
              {selectedFile && `Complete cargo verification for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Header Information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="station">{selectedFile?.transportMode === 'AIR' ? 'Cargo Handler *' : 'Station (ICD) *'}</Label>
                {selectedFile?.transportMode === 'AIR' ? (
                  <Select
                    value={verificationForm.station}
                    onValueChange={(station) => setVerificationForm({ ...verificationForm, station })}
                  >
                    <SelectTrigger id="station">
                      <SelectValue placeholder="Select cargo handler" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SWISSPORT">SWISSPORT</SelectItem>
                      <SelectItem value="DHL">DHL</SelectItem>
                      <SelectItem value="UPS">UPS</SelectItem>
                      <SelectItem value="FEDEX">FEDEX</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="station"
                    value={verificationForm.station}
                    onChange={(e) => setVerificationForm({ ...verificationForm, station: e.target.value })}
                    placeholder="Enter station name"
                  />
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="verificationDate">Verification Date *</Label>
                <Input
                  id="verificationDate"
                  type="date"
                  value={verificationForm.verificationDate}
                  onChange={(e) => setVerificationForm({ ...verificationForm, verificationDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="verificationOfficer">Verification Officer / TRA Officer *</Label>
                <Input
                  id="verificationOfficer"
                  value={verificationForm.verificationOfficer}
                  onChange={(e) => setVerificationForm({ ...verificationForm, verificationOfficer: e.target.value })}
                  placeholder="Enter officer name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tansadNo">TANSAD No *</Label>
                <Input
                  id="tansadNo"
                  value={verificationForm.tansadNo}
                  onChange={(e) => setVerificationForm({ ...verificationForm, tansadNo: e.target.value })}
                  placeholder="Enter TANSAD number"
                />
              </div>
            </div>

            {/* Inspection Checklist */}
            <div className="border rounded-lg p-4 space-y-4">
              <h3 className="font-semibold text-sm">Inspection Checklist</h3>

              {/* Question 1 */}
              <div className="space-y-2 border-b pb-3">
                <Label>1. Any damages internally/externally on the cargo? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q1" value="YES" checked={verificationForm.q1_physicalDamage === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q1_physicalDamage: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q1" value="NO" checked={verificationForm.q1_physicalDamage === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q1_physicalDamage: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q1_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q1_remarks: e.target.value })} />
              </div>

              {/* Question 2 */}
              <div className="space-y-2 border-b pb-3">
                <Label>2. Are seals or packaging properly intact? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q2" value="YES" checked={verificationForm.q2_sealsIntact === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q2_sealsIntact: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q2" value="NO" checked={verificationForm.q2_sealsIntact === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q2_sealsIntact: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q2_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q2_remarks: e.target.value })} />
              </div>

              {/* Question 3 */}
              <div className="space-y-2 border-b pb-3">
                <Label>3. Discrepancies in cargo quantity or references? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q3" value="YES" checked={verificationForm.q3_discrepancyQuantity === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q3_discrepancyQuantity: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q3" value="NO" checked={verificationForm.q3_discrepancyQuantity === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q3_discrepancyQuantity: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q3_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q3_remarks: e.target.value })} />
              </div>

              {/* Question 4 */}
              <div className="space-y-2 border-b pb-3">
                <Label>4. Same items as declared in customs entry? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q4" value="YES" checked={verificationForm.q4_sameItemsDeclared === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q4_sameItemsDeclared: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q4" value="NO" checked={verificationForm.q4_sameItemsDeclared === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q4_sameItemsDeclared: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q4_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q4_remarks: e.target.value })} />
              </div>

              {/* Question 5 */}
              <div className="space-y-2 border-b pb-3">
                <Label>5. All parts seen (spare parts, logo)? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q5" value="YES" checked={verificationForm.q5_allPartsSeen === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q5_allPartsSeen: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q5" value="NO" checked={verificationForm.q5_allPartsSeen === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q5_allPartsSeen: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q5_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q5_remarks: e.target.value })} />
              </div>

              {/* Question 7 */}
              <div className="space-y-2 border-b pb-3">
                <Label>6. Do goods need special attention (packaging)? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q7" value="YES" checked={verificationForm.q7_specialAttention === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q7_specialAttention: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q7" value="NO" checked={verificationForm.q7_specialAttention === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q7_specialAttention: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q7_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q7_remarks: e.target.value })} />
              </div>

              {/* Container-only questions are omitted for AIR and SEA LCL shipments. */}
              {selectedFile && selectedFile.transportMode !== 'AIR' && selectedFile.seaFreightType !== 'LCL' && <div className="space-y-2 border-b pb-3">
                <Label>7. Was container locked after verification? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q8" value="YES" checked={verificationForm.q8_containerLocked === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q8_containerLocked: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q8" value="NO" checked={verificationForm.q8_containerLocked === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q8_containerLocked: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Remarks" value={verificationForm.q8_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q8_remarks: e.target.value })} />
              </div>}

              {selectedFile && selectedFile.transportMode !== 'AIR' && selectedFile.seaFreightType !== 'LCL' && <div className="space-y-2 border-b pb-3">
                <Label>8. Was seal fixed to container? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q9" value="YES" checked={verificationForm.q9_sealFixed === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q9_sealFixed: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q9" value="NO" checked={verificationForm.q9_sealFixed === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q9_sealFixed: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Seal Number" value={verificationForm.q9_sealNumber} onChange={(e) => setVerificationForm({ ...verificationForm, q9_sealNumber: e.target.value })} />
                <Input placeholder="Remarks" value={verificationForm.q9_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q9_remarks: e.target.value })} />
              </div>}

              {/* Samples question follows the visible container-only questions. */}
              <div className="space-y-2">
                <Label>{selectedFile && selectedFile.transportMode !== 'AIR' && selectedFile.seaFreightType !== 'LCL' ? '9' : '7'}. Samples taken by officer? *</Label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q10" value="YES" checked={verificationForm.q10_samplesTaken === 'YES'} onChange={(e) => setVerificationForm({ ...verificationForm, q10_samplesTaken: e.target.value as VerificationAnswer })} />
                    <span>YES</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="q10" value="NO" checked={verificationForm.q10_samplesTaken === 'NO'} onChange={(e) => setVerificationForm({ ...verificationForm, q10_samplesTaken: e.target.value as VerificationAnswer })} />
                    <span>NO</span>
                  </label>
                </div>
                <Input placeholder="Quantity" value={verificationForm.q10_quantity} onChange={(e) => setVerificationForm({ ...verificationForm, q10_quantity: e.target.value })} />
                <Input placeholder="Remarks" value={verificationForm.q10_remarks} onChange={(e) => setVerificationForm({ ...verificationForm, q10_remarks: e.target.value })} />
              </div>
            </div>

            {/* Footer */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="generalRemarks">General Remarks</Label>
                <Textarea
                  id="generalRemarks"
                  value={verificationForm.generalRemarks}
                  onChange={(e) => setVerificationForm({ ...verificationForm, generalRemarks: e.target.value })}
                  placeholder="Enter any additional remarks"
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="officerName">Officer Name (Signature) *</Label>
                <Input
                  id="officerName"
                  value={verificationForm.officerName}
                  onChange={(e) => setVerificationForm({ ...verificationForm, officerName: e.target.value })}
                  placeholder="Enter your name"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setVerificationFormDialogOpen(false); setSelectedFile(null); }}>Cancel</Button>
            <Button onClick={handleSubmitVerificationForm}>
              <CheckCircle className="w-4 h-4 mr-2" />
              Submit Verification Form
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DO Review Dialog - NEW: Phase 2 Implementation */}
      <Dialog open={doReviewDialogOpen} onOpenChange={setDoReviewDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Delivery Order</DialogTitle>
            <DialogDescription>
              Verify DO details before allowing Port Charges upload
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <FileText className="w-6 h-6 text-blue-600 flex-shrink-0" />
              <p className="text-sm text-blue-700">
                Review the Delivery Order details received from Shipping Line Clerk
              </p>
            </div>

            <Button
              variant="outline"
              onClick={() => {
                if (selectedFile?.deliveryOrderDocumentUrl) {
                  window.open(selectedFile.deliveryOrderDocumentUrl, '_blank');
                }
              }}
              className="w-full"
            >
              <FileText className="w-4 h-4 mr-2" />
              View DO Document
            </Button>

            <div className="bg-gray-50 p-4 rounded-lg space-y-2">
              <p className="font-semibold text-gray-700 mb-3">Shipping Details:</p>
              {selectedFile?.containerNumbers && (
                <p className="text-sm"><strong>Container Numbers:</strong> {selectedFile.containerNumbers}</p>
              )}
              {selectedFile?.blNumber && (
                <p className="text-sm"><strong>BL Number:</strong> {selectedFile.blNumber}</p>
              )}
              {selectedFile?.doNumber && (
                <p className="text-sm"><strong>DO Number:</strong> {selectedFile.doNumber}</p>
              )}
              {selectedFile?.hblNumber && (
                <p className="text-sm"><strong>HBL:</strong> {selectedFile.hblNumber}</p>
              )}
              {selectedFile?.mblNumber && (
                <p className="text-sm"><strong>MBL:</strong> {selectedFile.mblNumber}</p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDoReviewDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleApproveDeliveryOrder}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              <CheckCircle className="w-4 h-4 mr-2" />
              Approve DO - Enable Port Charges
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
