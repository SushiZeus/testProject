import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Download,
  CheckCircle,
  MessageSquare,
  Paperclip,
  History,
  Printer,
  Share2,
  User as UserIcon,
  Upload,
  Image as ImageIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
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
import { useFileStore } from '@/store/fileStore';
import { useAuthStore } from '@/store/authStore';
import type { FileStatus, ShippingDocument } from '@/types';
import { useDocumentStore } from '@/store/documentStore';
import { useNotificationStore } from '@/store/notificationStore';
import { getUserById } from '@/data/mockData';
import type { AppRoute } from '@/App';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { statusColors } from '@/utils/statusColors';
import { formatShipmentStatus, getShipmentDisplayStatus, getShipmentDisplayStatuses, getShipmentPendingActions, hasPortChargesRequest, hasSwissportChargesRequest } from '@/utils/shipmentStatus';
import { getFileProgress } from '@/utils/fileProgress';
import { ShipmentChargePaymentPanel } from '@/components/ShipmentChargePaymentPanel';
import { AdditionalChargesPanel } from '@/components/AdditionalChargesPanel';
import { DeclarationPaymentPanel } from '@/components/DeclarationPaymentPanel';
import { PermitPaymentPanel } from '@/components/PermitPaymentPanel';
import { getDeliveryDisplayStatus, isDeliveryKeyDocument } from '@/utils/delivery';
import { FileCommunicationPanel } from '@/components/FileCommunicationPanel';
import { Progress } from '@/components/ui/progress';

interface TimelineItemProps {
  status: string;
  title: string;
  description: string;
  timestamp: Date;
  user?: string;
  isLast?: boolean;
  isActive?: boolean;
}

function TimelineItem({ status, title, description, timestamp, user, isLast, isActive }: TimelineItemProps) {
  const statusIcons: Record<string, React.ElementType> = {
    FILE_CREATED: FileText,
    STATUS_CHANGED: CheckCircle,
    COMMENT_ADDED: MessageSquare,
    DECLARANT_ASSIGNED: UserIcon,
    default: CheckCircle,
  };

  const Icon = statusIcons[status] || statusIcons.default;

  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center">
        <div className={cn(
          'w-10 h-10 rounded-full flex items-center justify-center',
          isActive ? 'bg-orange-300 text-slate-800' : 'bg-gray-100 text-gray-500'
        )}>
          <Icon className="w-5 h-5" />
        </div>
        {!isLast && <div className="w-0.5 h-full bg-gray-200 my-2" />}
      </div>
      <div className={cn("pb-8", isLast && "pb-0")}>
        <div className="flex items-center gap-2">
          <h4 className={cn("font-semibold", isActive && "text-orange-600")}>{title}</h4>
          {isActive && <Badge className="bg-orange-100 text-orange-700">Current</Badge>}
        </div>
        <p className="text-sm text-gray-500 mt-1">{description}</p>
        <div className="flex items-center gap-4 mt-2 text-xs text-gray-400">
          <span>{new Date(timestamp).toLocaleString()}</span>
          {user && <span>by {user}</span>}
        </div>
      </div>
    </div>
  );
}

function VerificationPhoto({ photoUrl, index }: { photoUrl: string; index: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full h-full min-h-40 flex items-center justify-center p-4 text-center text-sm text-gray-500">
        Photo preview unavailable. This may be an older temporary upload link.
      </div>
    );
  }

  return (
    <img
      src={photoUrl}
      alt={`Verification photo ${index + 1}`}
      className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
      onClick={() => window.open(photoUrl, '_blank')}
      onError={() => setFailed(true)}
    />
  );
}

interface DocumentCardProps {
  document: ShippingDocument;
}

function DocumentCard({ document: doc }: DocumentCardProps) {
  const handleDownload = () => {
    // In production, this would download from server
    // For now, we'll open in new tab or trigger download
    const link = window.document.createElement('a');
    link.href = doc.fileUrl;
    link.download = doc.documentName;
    link.target = '_blank';
    link.click();
    toast.success(`Downloading ${doc.documentName}`);
  };

  return (
    <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center">
          <FileText className="w-5 h-5 text-red-600" />
        </div>
        <div>
          <p className="font-medium">{doc.documentName}</p>
          <p className="text-sm text-gray-500 capitalize">
            {doc.documentType.replace(/_/g, ' ')}
          </p>
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={handleDownload}>
        <Download className="w-4 h-4 mr-2" />
        Download
      </Button>
    </div>
  );
}

interface FileDetailPageProps {
  fileId?: string;
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

export function FileDetailPage({ fileId, navigate }: FileDetailPageProps) {
  const { user } = useAuthStore();
  const isDeliveryClerk = user?.role === 'delivery_clerk';
  const { getFileById, getActivityLogs, addComment, addDocument } = useFileStore();
  const { getDocuments } = useDocumentStore();
  const { markFileNotificationsAsRead } = useNotificationStore();
  
  // Check if user can view client details
  const canViewClientDetails = user && ['documentation_officer', 'commercial_manager', 'managing_director', 'administrator'].includes(user.role);

  const [comment, setComment] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [selectedDocType, setSelectedDocType] = useState<string>('other');

  const requestedFile = fileId ? getFileById(fileId) : null;
  const file = user?.role === 'contact_person' && requestedFile &&
    (requestedFile.contactPersonId !== user.id || requestedFile.clientId !== user.clientId)
    ? null
    : user?.role === 'customer' && requestedFile && requestedFile.clientId !== user.clientId
      ? null
      : requestedFile;
  useEffect(() => {
    if (fileId && user?.id) markFileNotificationsAsRead(fileId, user.id);
  }, [fileId, user?.id]);
  const activityLogs = fileId ? getActivityLogs(fileId) : [];
  const shipmentDocuments: ShippingDocument[] = file ? (() => {
    const documents = [...file.documents];
    const knownUrls = new Set(documents.map((document) => document.fileUrl));
    const addLinkedDocument = (document: ShippingDocument) => {
      if (!knownUrls.has(document.fileUrl)) {
        knownUrls.add(document.fileUrl);
        documents.push(document);
      }
    };
    getDocuments().filter((document) => document.relatedFileId === file.id).forEach((document) => {
      addLinkedDocument({
        id: document.id,
        fileId: file.id,
        documentType: 'other',
        documentName: document.originalName,
        fileUrl: document.fileUrl,
        uploadedBy: document.uploadedBy,
        uploadedAt: document.uploadedAt,
      });
    });
    const linkedFields: Array<[string, string | undefined]> = [
      ['Tax Assessment', file.taxAssessmentUrl], ['Tax Documents', file.taxDocumentUrl],
      ['Proforma Invoice', file.proformaInvoiceUrl], ['Client Invoice', file.clientInvoiceUrl],
      ['Wharfage Documents', file.wharfageDocumentUrl], ['Release Order', file.releaseOrderUrl],
      ['Permit Invoice', file.permitInvoiceUrl], ['Permit Document', file.permitDocumentUrl],
      ['Delivery Order Invoice', file.deliveryOrderInvoiceUrl], ['Delivery Order', file.deliveryOrderDocumentUrl], ['Drop Off Document', file.dropOffDocumentUrl],
      ['Delivery Note', file.deliveryNoteUrl],
      ['Delivery Order Payment Invoice', file.doPaymentRequestInvoiceUrl], ['Delivery Order Charges Invoice', file.doChargesInvoiceUrl],
      ['Port Charges Invoice', file.portChargesInvoiceUrl], ['Port Charges', file.portChargesUrl],
      ['Swissport Charges', file.swissportChargesUrl], ['Cargo Verification Form', file.cargoVerificationDocumentUrl],
      ['Port Charges Client Payment Proof', file.portChargesPayment?.clientPaymentProofUrl],
      ['Swissport Client Payment Proof', file.swissportChargesPayment?.clientPaymentProofUrl],
      ['Delivery Order Client Payment Proof', file.deliveryOrderApplicationPayment?.clientPaymentProofUrl],
      ['Swissport Authorization', file.swissportAuthorizationUrl], ['Shipping Line Authorization', file.shippingLineAuthorizationUrl],
      ['Customs Authorization', file.customsAuthorizationUrl], ['TBS Authorization', file.tbsAuthorizationUrl],
      ...((file.requiredPermits || []).flatMap((permit) => [
        [`${permit.name} Permit`, permit.permitUrl], [`${permit.name} Invoice`, permit.invoiceUrl],
      ] as Array<[string, string | undefined]>)),
    ];
    linkedFields.forEach(([documentName, fileUrl]) => {
      if (!fileUrl) return;
      addLinkedDocument({
        id: `${file.id}-${documentName.replace(/\\W+/g, '-').toLowerCase()}`,
        fileId: file.id,
        documentType: 'other',
        documentName: fileUrl.toLowerCase().includes('application/pdf') || documentName.toLowerCase().includes('permit') ? `${documentName}.pdf` : documentName,
        fileUrl,
        uploadedBy: file.createdBy,
        uploadedAt: file.updatedAt,
      });
    });
    return documents.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
  })() : [];
  const visibleShipmentDocuments = isDeliveryClerk
    ? shipmentDocuments.filter((document) => isDeliveryKeyDocument(`${document.documentName} ${document.documentType}`))
    : shipmentDocuments;
  const visibleActivityLogs = isDeliveryClerk
    ? activityLogs.filter((log) => {
      const activity = `${log.action} ${log.description}`;
      return /delivery|driver|truck|cargo.collect|warehouse|operations.done|moved.to.delivery/i.test(activity) &&
        !/tax|wharfage|port charges|swissport|payment|permit|finance|cashier|declaration|clearance/i.test(activity);
    })
    : activityLogs;

  const assignedContacts = file ? [
    { user: file.contactPerson || (file.contactPersonId ? getUserById(file.contactPersonId) : undefined), role: 'File Contact Person' },
    { user: file.assignedDeclarant || (file.assignedDeclarantId ? getUserById(file.assignedDeclarantId) : undefined), role: 'Declarant' },
    { user: file.assignedOperationClerk || (file.assignedOperationClerkId ? getUserById(file.assignedOperationClerkId) : undefined), role: 'Operations Clerk' },
    { user: file.assignedPermitsClerk || (file.assignedPermitsClerkId ? getUserById(file.assignedPermitsClerkId) : undefined), role: 'Permits Clerk' },
    { user: file.assignedShippingLineClerk || (file.assignedShippingLineClerkId ? getUserById(file.assignedShippingLineClerkId) : undefined), role: 'Shipping Line Clerk' },
    { user: file.assignedDeliveryClerkId ? getUserById(file.assignedDeliveryClerkId) : undefined, role: 'Delivery Clerk' },
    { user: file.assignedDriver || (file.assignedDriverId ? getUserById(file.assignedDriverId) : undefined), role: 'Driver' },
  ].filter((assignment) => assignment.user && (!isDeliveryClerk || ['Delivery Clerk', 'Driver'].includes(assignment.role))) : [];


  if (!file) {
    return (
      <div className="text-center py-12">
        <FileText className="w-16 h-16 mx-auto mb-4 text-gray-300" />
        <h2 className="text-xl font-semibold text-gray-500">File not found</h2>
        <Button onClick={() => navigate('dashboard')} className="mt-4">
          Go back to Dashboard
        </Button>
      </div>
    );
  }

  if (user?.role === 'customer') {
    const progress = getFileProgress(file);
    return <div className="mx-auto w-full max-w-4xl space-y-5">
      <Button variant="outline" size="sm" onClick={() => navigate('dashboard')}><ArrowLeft className="mr-2 h-4 w-4" />Back to my shipments</Button>
      <Card><CardHeader><CardTitle className="flex flex-wrap items-center gap-3">{file.fileNumber}<Badge variant="secondary">{formatShipmentStatus(getShipmentDisplayStatus(file))}</Badge></CardTitle><CardDescription>{file.client?.name} · {file.shipmentType} · {file.transportMode}</CardDescription></CardHeader>
        <CardContent className="space-y-5"><div><div className="mb-2 flex justify-between text-sm"><span>Shipment progress</span><span>{progress.percent}%</span></div><Progress value={progress.percent} /><p className="mt-2 text-xs text-slate-500">{progress.nextStage ? `Next stage: ${progress.nextStage}` : 'Shipment completed'}</p></div>
          <div className="space-y-2"><h2 className="font-semibold text-slate-900">Current shipment status</h2><div className="flex flex-wrap gap-2">{getShipmentDisplayStatuses(file).map((status) => <Badge key={status} variant="secondary">{formatShipmentStatus(status)}</Badge>)}</div></div>
        </CardContent>
      </Card>
      <FileCommunicationPanel file={file} />
    </div>;
  }

  const shipmentStatuses = isDeliveryClerk
    ? [getDeliveryDisplayStatus(file)]
    : getShipmentDisplayStatuses(file).filter((status) =>
      !(user?.role === 'permits_clerk' && /SWISSPORT|DELIVERY.?ORDER|RELEASE.?ORDER/i.test(status))
    );
  const shipmentPendingActions = isDeliveryClerk ? [] : getShipmentPendingActions(file).filter((action) =>
    !(user?.role === 'permits_clerk' && /Swissport|Delivery Order/i.test(action))
  );
  const fileProgress = getFileProgress(file);

  const handleAddComment = () => {
    if (!comment.trim() || !user || !fileId) return;

    addComment(fileId, user.id, comment);
    toast.success('Comment added');
    setComment('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      setUploadedFiles([...uploadedFiles, ...newFiles]);
    }
  };

  const handleUploadDocuments = () => {
    if (!file || !user || !fileId) return;

    if (uploadedFiles.length === 0) {
      toast.error('Please select at least one document to upload');
      return;
    }

    // Add uploaded documents to the file
    uploadedFiles.forEach((uploadFile) => {
      const document = {
        id: Math.random().toString(36).substr(2, 9),
        fileId: file.id,
        documentType: selectedDocType as any,
        documentName: uploadFile.name,
        fileUrl: URL.createObjectURL(uploadFile),
        uploadedBy: user.id,
        uploadedAt: new Date(),
      };
      addDocument(file.id, document);
    });

    toast.success(`${uploadedFiles.length} document(s) uploaded successfully`);
    setUploadDialogOpen(false);
    setUploadedFiles([]);
    setSelectedDocType('other');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" onClick={() => navigate('dashboard')}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-gray-900">{file.fileNumber}</h1>
              {shipmentStatuses.map((status) => (
                <Badge key={status} className={cn(statusColors[status as FileStatus] || (status.includes('PAID') ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'))}>
                  {formatShipmentStatus(status)}
                </Badge>
              ))}
            </div>
            <p className="text-gray-500 mt-1">
              {file.shipmentType} | {file.transportMode} | Created {new Date(file.createdAt).toLocaleDateString()}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm">
            <Printer className="w-4 h-4 mr-2" />
            Print
          </Button>
          <Button variant="outline" size="sm">
            <Share2 className="w-4 h-4 mr-2" />
            Share
          </Button>
        </div>
      </div>

      {!isDeliveryClerk && <Card>
        <CardContent className="p-4">
          <div className="flex justify-between text-sm mb-2">
            <span className="text-gray-600">File Progress</span>
            <span className="font-medium">{fileProgress.percent}%</span>
          </div>
          <div
            className="w-full h-2 bg-gray-100 rounded-full overflow-hidden"
            role="progressbar"
            aria-label="Shipment file progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={fileProgress.percent}
          >
            <div 
              className="h-full bg-gradient-to-r from-blue-500 to-green-500 transition-all duration-500"
              style={{ width: `${fileProgress.percent}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between gap-3 text-xs text-gray-500">
            <span>{fileProgress.completedStages} of {fileProgress.totalStages} stages complete</span>
            <span className="text-right">{fileProgress.nextStage ? `Next: ${fileProgress.nextStage}` : 'Invoicing complete'}</span>
          </div>
        </CardContent>
      </Card>}

      <FileCommunicationPanel file={file} />

      {!isDeliveryClerk && <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PermitPaymentPanel file={file} />
        {file.taxDocumentUrl && <DeclarationPaymentPanel file={file} kind="TAX" />}
        {file.transportMode === 'SEA' && file.wharfageDocumentUrl && <DeclarationPaymentPanel file={file} kind="WHARFAGE" />}
        {file.transportMode === 'SEA' && hasPortChargesRequest(file) && <ShipmentChargePaymentPanel file={file} chargeType="PORT" invoiceUrl={file.portChargesUrl} amount={file.portChargesAmount} currency={file.portChargesCurrency} />}
        {file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && <ShipmentChargePaymentPanel file={file} chargeType="SWISSPORT" invoiceUrl={file.swissportChargesUrl} amount={file.swissportChargesAmount} currency={file.swissportChargesCurrency} />}
        {file.transportMode === 'SEA' && (file.doChargesAmount != null || !!file.deliveryOrderChargesPayment?.status) && <ShipmentChargePaymentPanel file={file} chargeType="DELIVERY_ORDER" invoiceUrl={file.doChargesInvoiceUrl} amount={file.doChargesAmount} currency={file.doChargesCurrency} />}
        {file.transportMode === 'SEA' && file.doPaymentRequestInvoiceUrl && <ShipmentChargePaymentPanel file={file} chargeType="DELIVERY_ORDER_APPLICATION" invoiceUrl={file.doPaymentRequestInvoiceUrl} amount={file.doPaymentRequestAmount} currency={file.doPaymentRequestCurrency} />}
        <AdditionalChargesPanel file={file} />
      </div>}

      {!isDeliveryClerk && (file.proformaInvoiceValue != null || file.clientInvoiceAmount != null) && (
        <Card>
          <CardHeader><CardTitle>Accounts &amp; Invoicing</CardTitle><CardDescription>PFI and client invoice values for this shipment.</CardDescription></CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {file.proformaInvoiceValue != null && <div><p className="text-sm text-gray-500">PFI value</p><p className="text-lg font-semibold">TZS {file.proformaInvoiceValue.toLocaleString()}</p></div>}
            {file.clientInvoiceAmount != null && <div><p className="text-sm text-gray-500">Client invoice value</p><p className="text-lg font-semibold">TZS {file.clientInvoiceAmount.toLocaleString()}</p></div>}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="documents">Documents</TabsTrigger>
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="comments">
                Comments ({activityLogs.filter((log) => log.action === 'COMMENT_ADDED').length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview">
              <Card>
                <CardHeader>
                  <CardTitle>File Information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {canViewClientDetails && (
                    <>
                      <div>
                        <h3 className="text-sm font-medium text-gray-500 mb-3">Client Information</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="p-4 bg-gray-50 rounded-lg">
                            <p className="text-sm text-gray-500">Client Name</p>
                            <p className="font-medium">{file.client?.name}</p>
                          </div>
                          <div className="p-4 bg-gray-50 rounded-lg">
                            <p className="text-sm text-gray-500">TIN Number</p>
                            <p className="font-medium">{file.client?.tin}</p>
                          </div>
                          <div className="p-4 bg-gray-50 rounded-lg">
                            <p className="text-sm text-gray-500">Mobile</p>
                            <p className="font-medium">{file.client?.mobile}</p>
                          </div>
                          <div className="p-4 bg-gray-50 rounded-lg">
                            <p className="text-sm text-gray-500">Email</p>
                            <p className="font-medium">{file.client?.email || 'N/A'}</p>
                          </div>
                        </div>
                      </div>

                      <Separator />
                    </>
                  )}

                  <div>
                    <h3 className="text-sm font-medium text-gray-500 mb-3">Shipment Details</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-4 bg-gray-50 rounded-lg">
                        <p className="text-sm text-gray-500">Shipment Type</p>
                        <p className="font-medium">{file.shipmentType}</p>
                      </div>
                      <div className="p-4 bg-gray-50 rounded-lg">
                        <p className="text-sm text-gray-500">Transport Mode</p>
                        <p className="font-medium">{file.transportMode}</p>
                      </div>
                    </div>
                  </div>

                  {(isDeliveryClerk || file.deliveryDestination || file.deliveryScheduledAt || file.deliveryNoteUrl || file.requestedTruckSize || file.assignedDriverId || file.status === 'CARGO_CLEARED' || file.status === 'OPERATIONS_DONE' || file.status === 'MOVED_TO_DELIVERY' || file.status === 'COMMERCIAL_APPROVED' || file.status === 'DRIVER_REQUESTED' || file.status === 'DRIVER_ASSIGNED' || file.status === 'DRIVER_COLLECTING_CARGO' || file.status === 'CARGO_COLLECTED_FROM_ICD' || file.status === 'CARGO_COLLECTED_FROM_AIRPORT' || file.status === 'SHIPMENT_AT_WAREHOUSE' || file.status === 'DELIVERED_TO_CLIENT' || file.status === 'COMPLETED') && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="mb-3 text-sm font-medium text-gray-500">Delivery</h3>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="rounded-lg border bg-gray-50 p-3">
                            <p className="text-xs text-gray-500">Delivery address</p>
                            <p className="font-medium">{file.deliveryDestination || 'Not recorded'}</p>
                          </div>
                          <div className="rounded-lg border bg-gray-50 p-3">
                            <p className="text-xs text-gray-500">Scheduled delivery</p>
                            <p className="font-medium">{file.deliveryScheduledAt ? new Date(file.deliveryScheduledAt).toLocaleString() : 'Not scheduled'}</p>
                          </div>
                          <div className="rounded-lg border bg-gray-50 p-3">
                            <p className="text-xs text-gray-500">Driver / truck</p>
                            <p className="font-medium">{file.assignedDriver?.name || (file.assignedDriverId ? getUserById(file.assignedDriverId)?.name : undefined) || (file.requestedTruckSize ? `${file.requestedTruckSize} truck requested` : 'Not assigned')}</p>
                          </div>
                          <div className="rounded-lg border bg-gray-50 p-3">
                            <p className="text-xs text-gray-500">Delivery note</p>
                            {file.deliveryNoteUrl ? <a href={file.deliveryNoteUrl} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">{file.deliveryNoteName || 'View delivery note'}</a> : <p className="font-medium">Not uploaded</p>}
                          </div>
                          {file.deliveryInstructions && <div className="rounded-lg border bg-gray-50 p-3 sm:col-span-2"><p className="text-xs text-gray-500">Delivery instructions</p><p className="whitespace-pre-wrap font-medium">{file.deliveryInstructions}</p></div>}
                        </div>
                      </div>
                    </>
                  )}

                  {!isDeliveryClerk && <>
                  <Separator />

                  <div>
                    <h3 className="text-sm font-medium text-gray-500 mb-3">Assignments</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {assignedContacts.length ? assignedContacts.map(({ user: assignee, role }) => (
                        <div key={`${role}-${assignee!.id}`} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
                          <Avatar className="w-8 h-8 shrink-0">
                            <AvatarFallback className="bg-blue-500 text-white text-xs">
                              {assignee!.name[0]}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="font-medium">{assignee!.name}</p>
                            <p className="text-sm text-gray-500">{role}</p>
                            {assignee!.email && <a className="block text-sm text-blue-700 break-all hover:underline" href={`mailto:${assignee!.email}`}>{assignee!.email}</a>}
                            {assignee!.phone && <a className="block text-sm text-blue-700 hover:underline" href={`tel:${assignee!.phone}`}>{assignee!.phone}</a>}
                            {!assignee!.email && !assignee!.phone && <p className="text-xs text-gray-400">Contact details unavailable</p>}
                          </div>
                        </div>
                      )) : <p className="text-sm text-gray-500">No contacts have been assigned to this file yet.</p>}
                    </div>
                  </div>

                  {/* Arrival Dates Section */}
                  {!isDeliveryClerk && (file.eta || file.etb || file.carryInDate || file.manifestComparisonDate || file.wharfageDate) && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="text-sm font-medium text-gray-500 mb-3">
                          Arrival Dates {file.transportMode === 'SEA' ? '🚢' : '✈️'}
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {file.eta && (
                            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                              <p className="text-sm text-gray-500">ETA (Estimated Time of Arrival)</p>
                              <p className="font-medium">{new Date(file.eta).toLocaleDateString()}</p>
                            </div>
                          )}
                          {file.etb && file.transportMode === 'SEA' && (
                            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                              <p className="text-sm text-gray-500">ETB (Estimated Time of Berthing)</p>
                              <p className="font-medium">{new Date(file.etb).toLocaleDateString()}</p>
                            </div>
                          )}
                          {file.carryInDate && (
                            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                              <p className="text-sm text-gray-500">Carry In Date</p>
                              <p className="font-medium">{new Date(file.carryInDate).toLocaleDateString()}</p>
                            </div>
                          )}
                          {file.gateInDate && file.transportMode === 'AIR' && (
                            <div className="p-4 bg-green-50 rounded-lg border border-green-300">
                              <p className="text-sm text-gray-500">Gate-in Date</p>
                              <p className="font-medium">{new Date(file.gateInDate).toLocaleDateString()}</p>
                            </div>
                          )}
                          {file.manifestComparisonDate && (
                            <div className={cn(
                              "p-4 rounded-lg border",
                              file.transportMode === 'AIR' 
                                ? "bg-green-50 border-green-300" 
                                : "bg-blue-50 border-blue-200"
                            )}>
                              <p className="text-sm text-gray-500 flex items-center gap-1">
                                Manifest Comparison Date
                                {file.transportMode === 'AIR' && <span className="text-green-600 font-semibold">⚠️ CRITICAL</span>}
                              </p>
                              <p className="font-medium">{new Date(file.manifestComparisonDate).toLocaleDateString()}</p>
                            </div>
                          )}
                          {file.wharfageDate && file.transportMode === 'SEA' && (
                            <div className="p-4 bg-green-50 rounded-lg border border-green-300">
                              <p className="text-sm text-gray-500 flex items-center gap-1">
                                Wharfage Date
                                <span className="text-green-600 font-semibold">⚠️ CRITICAL</span>
                              </p>
                              <p className="font-medium">{new Date(file.wharfageDate).toLocaleDateString()}</p>
                            </div>
                          )}
                        </div>
                        {file.arrivalStatusFilled && (
                          <div className="mt-3 p-3 bg-green-50 rounded-lg border border-green-200">
                            <p className="text-sm text-green-700 flex items-center gap-2">
                              <CheckCircle className="w-4 h-4" />
                              Critical arrival date filled - Declaration can proceed
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Payment Dates Section */}
                  {!isDeliveryClerk && (file.taxPaymentConfirmedAt || file.wharfagePaymentConfirmedAt) && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="text-sm font-medium text-gray-500 mb-3">
                          Payment Confirmation Dates 💰
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {file.taxPaymentConfirmedAt && (
                            <div className="p-4 bg-green-50 rounded-lg border border-green-300">
                              <p className="text-sm text-gray-500 flex items-center gap-1">
                                <CheckCircle className="w-4 h-4 text-green-600" />
                                Tax Payment Confirmed
                              </p>
                              <p className="font-medium">{new Date(file.taxPaymentConfirmedAt).toLocaleDateString()}</p>
                              <p className="text-xs text-gray-500 mt-1">
                                {new Date(file.taxPaymentConfirmedAt).toLocaleTimeString()}
                              </p>
                            </div>
                          )}
                          {file.wharfagePaymentConfirmedAt && file.transportMode === 'SEA' && (
                            <div className="p-4 bg-green-50 rounded-lg border border-green-300">
                              <p className="text-sm text-gray-500 flex items-center gap-1">
                                <CheckCircle className="w-4 h-4 text-green-600" />
                                Wharfage Payment Confirmed
                              </p>
                              <p className="font-medium">{new Date(file.wharfagePaymentConfirmedAt).toLocaleDateString()}</p>
                              <p className="text-xs text-gray-500 mt-1">
                                {new Date(file.wharfagePaymentConfirmedAt).toLocaleTimeString()}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Verification Photos Section */}
                  {!isDeliveryClerk && file.verificationPhotos && file.verificationPhotos.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="text-sm font-medium text-gray-500 mb-3">
                          Verification Photos 📸 ({file.verificationPhotos.length}/7)
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                          {file.verificationPhotos.map((photoUrl: string, index: number) => (
                            <div key={index} className="relative group">
                              <div className="aspect-square rounded-lg overflow-hidden bg-gray-100 border-2 border-gray-200 hover:border-blue-400 transition-colors">
                                <VerificationPhoto photoUrl={photoUrl} index={index} />
                              </div>
                              <div className="absolute top-2 right-2 bg-black/60 text-white text-xs px-2 py-1 rounded">
                                {index + 1}/{file.verificationPhotos?.length || 0}
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full mt-2 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={() => window.open(photoUrl, '_blank')}
                              >
                                <ImageIcon className="w-3 h-3 mr-1" />
                                View Full Size
                              </Button>
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                          <p className="text-sm text-blue-700 flex items-center gap-2">
                            <CheckCircle className="w-4 h-4" />
                            {file.verificationPhotos.length} verification photo(s) uploaded by operations team
                          </p>
                        </div>
                      </div>
                    </>
                  )}

                  </>}

                  {/* Release Order Section */}
                  {file.releaseOrderUrl && (
                    <>
                      <Separator />
                      <div>
                        <h3 className="text-sm font-medium text-gray-500 mb-3">
                          Release Order 📄
                        </h3>
                        <div className="p-4 bg-green-50 rounded-lg border border-green-300">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center">
                                <FileText className="w-6 h-6 text-green-600" />
                              </div>
                              <div>
                                <p className="font-medium text-green-900">Release Order Uploaded</p>
                                {file.releaseOrderUploadedAt && (
                                  <p className="text-sm text-green-700">
                                    {new Date(file.releaseOrderUploadedAt).toLocaleDateString()} at {new Date(file.releaseOrderUploadedAt).toLocaleTimeString()}
                                  </p>
                                )}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => window.open(file.releaseOrderUrl, '_blank')}
                              className="border-green-300 hover:bg-green-100"
                            >
                              <Download className="w-4 h-4 mr-2" />
                              View/Download
                            </Button>
                          </div>
                        </div>
                        {file.status === 'RELEASE_ORDER_RECEIVED' && (
                          <div className="mt-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                            <p className="text-sm text-blue-700 flex items-center gap-2">
                              <CheckCircle className="w-4 h-4" />
                              Release order received and ready for processing
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="documents">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>Uploaded Documents</CardTitle>
                      <CardDescription>
                        {visibleShipmentDocuments.length} document(s) available
                      </CardDescription>
                    </div>
                    {user?.role === 'documentation_officer' && (
                      <Button onClick={() => setUploadDialogOpen(true)} size="sm">
                        <Upload className="w-4 h-4 mr-2" />
                        Upload Documents
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {visibleShipmentDocuments.length === 0 ? (
                      <div className="text-center py-8 text-gray-500">
                        <Paperclip className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p>No documents uploaded</p>
                        {user?.role === 'documentation_officer' && (
                          <Button onClick={() => setUploadDialogOpen(true)} variant="outline" className="mt-4">
                            <Upload className="w-4 h-4 mr-2" />
                            Upload First Document
                          </Button>
                        )}
                      </div>
                    ) : (
                      visibleShipmentDocuments.map((doc: ShippingDocument) => (
                        <DocumentCard key={doc.id} document={doc} />
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="timeline">
              <Card>
                <CardHeader>
                  <CardTitle>Activity Timeline</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-0">
                    {visibleActivityLogs.length === 0 ? (
                      <div className="text-center py-8 text-gray-500">
                        <History className="w-12 h-12 mx-auto mb-3 opacity-50" />
                        <p>No activity recorded</p>
                      </div>
                    ) : (
                      visibleActivityLogs.map((log, index: number) => (
                        <TimelineItem
                          key={log.id}
                          status={log.action}
                          title={log.action.replace(/_/g, ' ')}
                          description={log.description}
                          timestamp={log.createdAt}
                          user={log.user?.name}
                          isLast={index === activityLogs.length - 1}
                          isActive={index === 0}
                        />
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="comments">
              <Card>
                <CardHeader>
                  <CardTitle>Comments</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex gap-3">
                      <Textarea
                        placeholder="Add a comment..."
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="flex-1"
                      />
                      <Button onClick={handleAddComment} disabled={!comment.trim()}>
                        Post
                      </Button>
                    </div>
                    
                    <div className="space-y-4">
                      {activityLogs
                        .filter((log) => log.action === 'COMMENT_ADDED')
                        .map((log) => {
                          const userName = log.user?.name || 'Unknown User';
                          return (
                            <div key={log.id} className="flex gap-3 p-4 bg-gray-50 rounded-lg">
                              <Avatar className="w-8 h-8">
                                <AvatarFallback className="bg-blue-500 text-white text-xs">
                                  {userName[0]}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-medium">{userName}</span>
                                  <span className="text-xs text-gray-400">
                                    {new Date(log.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <p className="text-gray-600 mt-1">{log.description}</p>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle>Current Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {shipmentStatuses.map((status) => (
                  <Badge key={status} className={cn('text-sm', statusColors[status as FileStatus] || (status.includes('PAID') ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'))}>
                    {formatShipmentStatus(status)}
                  </Badge>
                ))}
              </div>

              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">File Number</span>
                  <span className="font-mono">{file.fileNumber}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Created</span>
                  <span>{new Date(file.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Last Updated</span>
                  <span>{new Date(file.updatedAt).toLocaleDateString()}</span>
                </div>
                {!isDeliveryClerk && file.taxPaymentConfirmedAt && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Tax Paid</span>
                    <span className="text-green-600 font-medium">
                      {new Date(file.taxPaymentConfirmedAt).toLocaleDateString()}
                    </span>
                  </div>
                )}
                {!isDeliveryClerk && file.wharfagePaymentConfirmedAt && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Wharfage Paid</span>
                    <span className="text-green-600 font-medium">
                      {new Date(file.wharfagePaymentConfirmedAt).toLocaleDateString()}
                    </span>
                  </div>
                )}
              </div>

              <Separator />

              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-500">Next Steps</p>
                {isDeliveryClerk ? (
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    <li>{file.deliveryDestination ? 'Delivery address recorded.' : 'Delivery address still needs to be recorded.'}</li>
                    <li>{file.assignedDriver?.name || file.assignedDriverId ? 'Driver assigned.' : file.requestedTruckSize ? `${file.requestedTruckSize} truck requested.` : 'Driver not yet assigned.'}</li>
                    <li>{file.deliveryNoteUrl ? 'Delivery note uploaded.' : 'Delivery note can be uploaded before or after delivery.'}</li>
                  </ul>
                ) : shipmentPendingActions.length > 0 ? (
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    {shipmentPendingActions.map((action) => <li key={action}>{action}</li>)}
                  </ul>
                ) : <p className="text-sm text-slate-500">No pending approval or payment action.</p>}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Upload Documents Dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Documents</DialogTitle>
            <DialogDescription>
              Upload additional documents to file {file.fileNumber}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Document Type</Label>
              <Select value={selectedDocType} onValueChange={setSelectedDocType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="commercial_invoice">Commercial Invoice</SelectItem>
                  <SelectItem value="packing_list">Packing List</SelectItem>
                  <SelectItem value="bill_of_lading">Bill of Lading</SelectItem>
                  <SelectItem value="airway_bill">Airway Bill</SelectItem>
                  <SelectItem value="road_consignment_note">Road Consignment Note</SelectItem>
                  <SelectItem value="coc">Certificate of Conformity (COC)</SelectItem>
                  <SelectItem value="coo">Certificate of Origin (COO)</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Select Documents to Upload</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  multiple
                  onChange={handleFileUpload}
                  className="hidden"
                  id="doc-file-upload"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.xls"
                />
                <label htmlFor="doc-file-upload" className="cursor-pointer">
                  <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">
                    Click to upload documents
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    Supported: PDF, DOC, Images, Excel
                  </p>
                </label>
              </div>
              
              {uploadedFiles.length > 0 && (
                <div className="mt-3 space-y-2">
                  <p className="text-sm font-medium">Selected Files ({uploadedFiles.length}):</p>
                  {uploadedFiles.map((uploadFile, index) => (
                    <div key={index} className="flex items-center gap-2 p-2 bg-green-50 rounded text-sm">
                      <FileText className="w-4 h-4 text-green-600" />
                      <span className="flex-1">{uploadFile.name}</span>
                      <span className="text-xs text-gray-500">
                        {(uploadFile.size / 1024).toFixed(1)} KB
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setUploadedFiles(uploadedFiles.filter((_, i) => i !== index))}
                      >
                        ×
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setUploadDialogOpen(false);
              setUploadedFiles([]);
              setSelectedDocType('other');
            }}>
              Cancel
            </Button>
            <Button 
              onClick={handleUploadDocuments}
              disabled={uploadedFiles.length === 0}
            >
              <Upload className="w-4 h-4 mr-2" />
              Upload {uploadedFiles.length > 0 && `(${uploadedFiles.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
