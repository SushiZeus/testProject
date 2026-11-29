import { useState } from 'react';
import { Ship, FileText, Package, CheckCircle, Upload, Calendar, DollarSign } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { usePettyCashStore } from '@/store/pettyCashStore';
import { useDocumentStore } from '@/store/documentStore';
import type { ShipmentFile } from '@/types';
import type { AppRoute } from '@/App';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { statusColors } from '@/utils/statusColors';
import { formatShipmentStatus, getShipmentDisplayStatus } from '@/utils/shipmentStatus';
import { ShipmentChargePaymentPanel } from '@/components/ShipmentChargePaymentPanel';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';
import { ShippingLineDemurragePanel } from '@/components/ShippingLineDemurragePanel';
import { getDeclarationPaymentContactIds } from '@/utils/declarationPaymentAccess';

interface ShippingLinePageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

export function ShippingLinePage({ navigate }: ShippingLinePageProps) {
  const { user } = useAuthStore();
  const { files, updateFileStatus } = useFileStore();
  const { addNotification } = useNotificationStore();
  const { createRequest } = usePettyCashStore();
  const { uploadDocument } = useDocumentStore();

  const [activeTab, setActiveTab] = useState('all');
  const [selectedFile, setSelectedFile] = useState<ShipmentFile | null>(null);
  const [etaEtbDialogOpen, setEtaEtbDialogOpen] = useState(false);
  const [deliveryOrderDialogOpen, setDeliveryOrderDialogOpen] = useState(false);
  const [shippingDetailsDialogOpen, setShippingDetailsDialogOpen] = useState(false);
  const [pettyCashDialogOpen, setPettyCashDialogOpen] = useState(false);
  const [doPaymentRequestDialogOpen, setDoPaymentRequestDialogOpen] = useState(false);
  const [selectedFileForCash, setSelectedFileForCash] = useState<string>('none');
  const [cashRequestFileLocked, setCashRequestFileLocked] = useState(false);
  const [selectedFileForDoPayment, setSelectedFileForDoPayment] = useState<ShipmentFile | null>(null);
  const [pettyCashForm, setPettyCashForm] = useState({
    amount: '',
    currency: 'TZS',
    description: '',
  });

  const [doPaymentForm, setDoPaymentForm] = useState({
    amount: '',
    currency: 'TZS',
    invoiceFile: null as File | null,
  });

  const [etaEtbForm, setEtaEtbForm] = useState({ eta: '', etb: '' });
  const [deliveryOrderForm, setDeliveryOrderForm] = useState({
    invoiceFile: null as File | null,
    documentFile: null as File | null,
    dropOffFile: null as File | null,
    deliveryOrderExpiryDate: '',
    dropOffExpiryDate: '',
  });
  const [shippingDetailsForm, setShippingDetailsForm] = useState({
    containerNumbers: '',
  });

  // Include every SEA clearance file that can require a Delivery Order.
  const seaShipments = files.filter((f: ShipmentFile) => 
    f.transportMode === 'SEA' && 
    ['IMPORT', 'EXPORT', 'RE-EXPORT', 'POST ENTRY'].includes(f.shipmentType)
  );

  const filteredFiles = seaShipments.filter((file: ShipmentFile) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'import') return file.shipmentType === 'IMPORT' || file.shipmentType === 'POST ENTRY';
    if (activeTab === 'export') return file.shipmentType === 'EXPORT' || file.shipmentType === 'RE-EXPORT';
    if (activeTab === 'waiting_do') return !file.deliveryOrderDocumentUrl;
    return true;
  });

  const stats = {
    totalSea: seaShipments.length,
    imports: seaShipments.filter(f => f.shipmentType === 'IMPORT' || f.shipmentType === 'POST ENTRY').length,
    exports: seaShipments.filter(f => f.shipmentType === 'EXPORT' || f.shipmentType === 'RE-EXPORT').length,
    waitingDO: seaShipments.filter(f => !f.deliveryOrderDocumentUrl).length,
  };

  const handleEtaEtbSubmit = () => {
    if (!selectedFile || !user) return;

    if (!etaEtbForm.eta) {
      toast.error('Please enter ETA (Estimated Time of Arrival)');
      return;
    }

    if (!etaEtbForm.etb) {
      toast.error('Please enter ETB (Estimated Time of Berthing) for SEA shipments');
      return;
    }

    updateFileStatus(
      selectedFile.id,
      selectedFile.status,
      user.id,
      {
        eta: new Date(etaEtbForm.eta),
        etb: new Date(etaEtbForm.etb),
        assignedShippingLineClerkId: user.id,
      }
    );

    toast.success('ETA/ETB information saved successfully');
    setEtaEtbDialogOpen(false);
    setEtaEtbForm({ eta: '', etb: '' });
    setSelectedFile(null);
  };

  const handleDeliveryOrderSubmit = async () => {
    if (!selectedFile || !user) return;

    if (!deliveryOrderForm.documentFile && !deliveryOrderForm.dropOffFile) {
      toast.error('Select a Delivery Order or Drop Off document to upload');
      return;
    }
    if (deliveryOrderForm.documentFile && !deliveryOrderForm.deliveryOrderExpiryDate) {
      toast.error('Enter the Delivery Order expiry date');
      return;
    }
    if (deliveryOrderForm.dropOffFile && !deliveryOrderForm.dropOffExpiryDate) {
      toast.error('Enter the Drop Off expiry date');
      return;
    }
    const uploadedDocument = deliveryOrderForm.documentFile
      ? await uploadDocument({ file: deliveryOrderForm.documentFile, category: 'shipment', subCategory: 'delivery_order', relatedFileId: selectedFile.id, description: `Delivery Order for ${selectedFile.fileNumber}`, visibility: 'public' }, user.id)
      : undefined;
    const dropOffDocument = deliveryOrderForm.dropOffFile
      ? await uploadDocument({ file: deliveryOrderForm.dropOffFile, category: 'shipment', subCategory: 'drop_off', relatedFileId: selectedFile.id, description: `Drop Off document for ${selectedFile.fileNumber}`, visibility: 'public' }, user.id)
      : undefined;
    updateFileStatus(
      selectedFile.id,
      selectedFile.status,
      user.id,
      {
        ...(uploadedDocument ? { deliveryOrderDocumentUrl: uploadedDocument.fileUrl, deliveryOrderSubmittedAt: new Date(), deliveryOrderExpiryDate: deliveryOrderForm.deliveryOrderExpiryDate } : {}),
        ...(dropOffDocument ? { dropOffDocumentUrl: dropOffDocument.fileUrl } : {}),
        ...(dropOffDocument ? { dropOffExpiryDate: deliveryOrderForm.dropOffExpiryDate } : {}),
      }
    );

    // Notify Operations Manager (ID: 5)
    uploadedDocument && addNotification({
      userId: '5',
      title: 'Delivery Order Submitted',
      message: `Delivery order for file ${selectedFile.fileNumber} has been submitted and is now available in Operations`,
      type: 'success',
      fileId: selectedFile.id,
      link: '/operations',
    });

    // Also notify all Operation Clerks (IDs: 6, 13, 14)
    uploadedDocument && ['6', '13', '14'].forEach(clerkId => {
      addNotification({
        userId: clerkId,
        title: 'Delivery Order Available',
        message: `Delivery Order for file ${selectedFile.fileNumber} has been uploaded and is now available in Operations.`,
        type: 'info',
        fileId: selectedFile.id,
        link: '/operations',
      });
    });

    toast.success(uploadedDocument ? 'Delivery Order uploaded successfully' : 'Drop Off document uploaded successfully');
    setDeliveryOrderDialogOpen(false);
    setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null, deliveryOrderExpiryDate: '', dropOffExpiryDate: '' });
    setSelectedFile(null);
  };

  const handleShippingDetailsSubmit = () => {
    if (!selectedFile || !user) return;
    if (selectedFile.seaFreightType !== 'FCL') {
      toast.error('Container numbers can only be entered for FCL shipments');
      return;
    }
    if (!shippingDetailsForm.containerNumbers.trim()) {
      toast.error('Please enter the FCL container number(s)');
      return;
    }

    updateFileStatus(
      selectedFile.id,
      selectedFile.status,
      user.id,
      {
        containerNumbers: shippingDetailsForm.containerNumbers.trim(),
      }
    );

    toast.success('Shipping details saved successfully');
    setShippingDetailsDialogOpen(false);
    setShippingDetailsForm({ containerNumbers: '' });
    setSelectedFile(null);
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
      fileId: (selectedFileForCash && selectedFileForCash !== 'none') ? selectedFileForCash : undefined,
      requestedBy: user.id,
      amount,
      currency: pettyCashForm.currency,
      description: pettyCashForm.description,
    });

    // Notify Operations Manager (ID: 5)
    addNotification({
      userId: '5',
      title: 'New Petty Cash Request',
      message: `Request for ${pettyCashForm.currency} ${amount.toLocaleString()} from Shipping Line ${(selectedFileForCash && selectedFileForCash !== 'none') ? `on file ${files.find(f => f.id === selectedFileForCash)?.fileNumber}` : '(General Request)'}`,
      type: 'info',
      link: '/petty-cash',
    });

    toast.success('Petty cash request submitted successfully - Sent to Operations Manager');
    setPettyCashDialogOpen(false);
    setPettyCashForm({ amount: '', currency: 'TZS', description: '' });
    setSelectedFileForCash('none');
    setCashRequestFileLocked(false);
  };

  // NEW: Handle DO Payment Request
  const handleDoPaymentRequest = async () => {
    if (!selectedFileForDoPayment || !user) return;

    const amount = parseFloat(doPaymentForm.amount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    if (!doPaymentForm.invoiceFile) {
      toast.error('Please upload an invoice for the DO payment request');
      return;
    }

    const invoiceDocument = await uploadDocument({ file: doPaymentForm.invoiceFile, category: 'shipment', subCategory: 'delivery_order_invoice', relatedFileId: selectedFileForDoPayment.id, description: `Delivery Order payment invoice for ${selectedFileForDoPayment.fileNumber}`, visibility: 'public' }, user.id);
    // Create DO payment request on the file
    updateFileStatus(
      selectedFileForDoPayment.id,
      selectedFileForDoPayment.status, // Keep current status
      user.id,
      {
        doPaymentRequestAmount: amount,
        doPaymentRequestCurrency: doPaymentForm.currency,
        doPaymentRequestInvoiceUrl: invoiceDocument.fileUrl,
        doPaymentRequestStatus: 'PENDING',
        doPaymentRequestRequestedAt: new Date(),
        doPaymentRequestPaidAt: undefined,
        deliveryOrderApplicationPayment: { status: 'PENDING_CONTACT_PERSON', requestedBy: user.id, requestedAt: new Date() },
      }
    );

    // Ask the file contact to choose the payer for the invoice.
    getDeclarationPaymentContactIds(selectedFileForDoPayment).forEach((contactId) => addNotification({
      userId: contactId,
      title: 'Delivery Order Payment Needs a Payer',
      message: `Delivery Order invoice for ${doPaymentForm.currency} ${amount.toLocaleString()} is ready on file ${selectedFileForDoPayment.fileNumber}. Select client or office payment in file details.`,
      type: 'info',
      fileId: selectedFileForDoPayment.id,
      link: `/files/${selectedFileForDoPayment.id}`,
    }));

    toast.success('Delivery Order invoice uploaded - Waiting for payer selection');
    setDoPaymentRequestDialogOpen(false);
    setDoPaymentForm({ amount: '', currency: 'TZS', invoiceFile: null });
    setSelectedFileForDoPayment(null);
  };

  // NEW: Handle DO Charges Payment Confirmation
  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Shipping Line Department</h1>
          <p className="text-gray-500 mt-1">
            Manage SEA shipments delivery orders and shipping documentation
          </p>
        </div>
        <Button onClick={() => { setSelectedFileForCash('none'); setCashRequestFileLocked(false); setPettyCashDialogOpen(true); }}>
          <DollarSign className="w-4 h-4 mr-2" />
          Request Petty Cash
        </Button>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <Ship className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.totalSea}</p>
                <p className="text-sm text-gray-500">Total SEA</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                <Package className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.imports}</p>
                <p className="text-sm text-gray-500">Imports</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                <Package className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.exports}</p>
                <p className="text-sm text-gray-500">Exports</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
                <FileText className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.waitingDO}</p>
                <p className="text-sm text-gray-500">Waiting D.O</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs and Files Table */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto">
          <TabsTrigger value="all">All SEA</TabsTrigger>
          <TabsTrigger value="import">Imports</TabsTrigger>
          <TabsTrigger value="export">Exports</TabsTrigger>
          <TabsTrigger value="waiting_do">Waiting D.O</TabsTrigger>
        </TabsList>

        <TabsContent value={activeTab} className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>SEA Shipment Files</CardTitle>
              <CardDescription>Manage delivery orders and shipping documentation for SEA shipments</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-medium text-gray-500">File Number</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Client</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Status</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Shipment</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-500">
                          <Ship className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No SEA shipment files found</p>
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((file: ShipmentFile) => (
                        <tr key={file.id} className="border-b hover:bg-gray-50 transition-colors">
                          <td className="py-4 px-4">
                            <div>
                              <ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-mono font-medium" />
                              <p className="text-xs text-gray-500">SEA · {file.shipmentType}</p>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <p className="font-medium">{file.client?.name}</p>
                          </td>
                          <td className="py-4 px-4">
                            <Badge variant="secondary" className={cn('text-xs', statusColors[getShipmentDisplayStatus(file)])}>
                              {formatShipmentStatus(getShipmentDisplayStatus(file))}
                            </Badge>
                          </td>
                          <td className="py-4 px-4 text-sm text-slate-600">
                            {[file.seaFreightType, file.blNumber ? `BL ${file.blNumber}` : undefined, file.doNumber ? `DO ${file.doNumber}` : undefined].filter(Boolean).join(' · ') || 'Details in file'}
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Button variant="ghost" size="sm" onClick={() => navigate('files/:id', { id: file.id })}>
                                View
                              </Button>

                              {/* Shipping Details Button */}
                              {file.seaFreightType === 'FCL' && <Button
                                size="sm" 
                                variant="outline"
                                onClick={() => { 
                                  setSelectedFile(file); 
                                  setShippingDetailsForm({
                                    containerNumbers: file.containerNumbers || '',
                                  });
                                  setShippingDetailsDialogOpen(true); 
                                }}
                              >
                                <FileText className="w-3 h-3 mr-1" />
                                {file.containerNumbers ? 'Edit Container Numbers' : 'Add Container Numbers'}
                              </Button>}

                              {/* ETA/ETB Button */}
                              <Button 
                                size="sm" 
                                variant="outline"
                                onClick={() => { setSelectedFile(file); setEtaEtbDialogOpen(true); }}
                                className={file.eta ? 'bg-blue-50 border-blue-300 text-blue-700' : ''}
                              >
                                <Ship className="w-3 h-3 mr-1" />
                                {file.eta ? '✓ ETA/ETB' : 'Set ETA/ETB'}
                              </Button>

                              {/* REQUEST DO PAYMENT Button - NEW */}
                              {!file.deliveryOrderDocumentUrl && !file.doPaymentRequestStatus && (
                                <Button 
                                  size="sm" 
                                  onClick={() => { 
                                    setSelectedFileForDoPayment(file);
                                    setDoPaymentRequestDialogOpen(true);
                                  }}
                                  className="bg-purple-600 hover:bg-purple-700 text-white"
                                >
                                  <Upload className="w-3 h-3 mr-1" />
                                  REQUEST DO PAYMENT
                                </Button>
                              )}

                              {/* DO Payment Status Badge */}
                              {file.doPaymentRequestStatus === 'PENDING' && (
                                <Badge variant="secondary" className="bg-amber-100 text-amber-700 text-xs">
                                  DO Payment Pending
                                </Badge>
                              )}

                              {file.doPaymentRequestInvoiceUrl && <ShipmentChargePaymentPanel file={file} chargeType="DELIVERY_ORDER_APPLICATION" invoiceUrl={file.doPaymentRequestInvoiceUrl} amount={file.doPaymentRequestAmount} currency={file.doPaymentRequestCurrency} />}

                              {/* SUBMIT DO Button - After payment confirmed */}
                              {file.doPaymentRequestStatus === 'PAID' && 
                               file.deliveryOrderPaymentsDoneAt && 
                               !file.deliveryOrderSubmittedAt && (
                                <Button 
                                  size="sm" 
                                  onClick={() => {
                                    setSelectedFile(file);
                                    setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null, deliveryOrderExpiryDate: '', dropOffExpiryDate: '' });
                                    setDeliveryOrderDialogOpen(true);
                                  }}
                                  className="bg-green-600 hover:bg-green-700 text-white"
                                >
                                  <CheckCircle className="w-3 h-3 mr-1" />
                                  SUBMIT DO
                                </Button>
                              )}

                              {/* DO Submitted Badge */}
                              {file.deliveryOrderSubmittedAt && (
                                <Badge variant="secondary" className="bg-green-100 text-green-700 text-xs">
                                  ✓ DO Submitted
                                </Badge>
                              )}
                              {file.deliveryOrderDocumentUrl && <p className="w-full text-xs text-slate-600">D.O expires: {file.deliveryOrderExpiryDate || 'Not recorded'}</p>}
                              {file.dropOffDocumentUrl && <p className="w-full text-xs text-slate-600">Drop Off expires: {file.dropOffExpiryDate || 'Not recorded'}</p>}
                              {file.deliveryOrderDocumentUrl && !file.dropOffDocumentUrl && <Button size="sm" variant="outline" onClick={() => {
                                setSelectedFile(file);
                                setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null, deliveryOrderExpiryDate: file.deliveryOrderExpiryDate || '', dropOffExpiryDate: '' });
                                setDeliveryOrderDialogOpen(true);
                              }}><Upload className="mr-1 h-3 w-3" />Upload Drop Off</Button>}

                              {/* Request Petty Cash for this file */}
                              <Button 
                                size="sm" 
                                variant="outline"
                                onClick={() => { 
                                  setSelectedFileForCash(file.id);
                                  setCashRequestFileLocked(true);
                                  setPettyCashDialogOpen(true);
                                }}
                                className="border-orange-300 text-orange-600 hover:bg-orange-50"
                              >
                                <DollarSign className="w-3 h-3 mr-1" />
                                Request Cash
                              </Button>
                              {file.seaFreightType === 'FCL' && <div className="basis-full"><ShippingLineDemurragePanel file={file} /></div>}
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

      {/* Shipping Details Dialog */}
      <Dialog open={shippingDetailsDialogOpen} onOpenChange={setShippingDetailsDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Shipping Documentation Details</DialogTitle>
            <DialogDescription>
              {selectedFile && `Record shipping details for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <Ship className="w-6 h-6 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-blue-700">
                  Bill of lading number and type are supplied by the Documentation Officer. Enter container numbers here for FCL shipments.
                </p>
              </div>
            </div>

            {/* NEW: BL Number Auto-Display from Documentation Officer */}
            {selectedFile && (selectedFile.blType || selectedFile.blNumber) && (
              <div className="p-4 bg-indigo-50 rounded-lg border-2 border-indigo-300">
                <p className="text-sm font-semibold text-indigo-800 mb-2 flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  📋 Bill of Lading (from Documentation Officer)
                </p>
                <div className="space-y-1 text-sm text-indigo-700 ml-6">
                  {selectedFile.blType && (
                    <p><strong>Type:</strong> {selectedFile.blType}</p>
                  )}
                  {selectedFile.blNumber && (
                    <p><strong>Number:</strong> {selectedFile.blNumber}</p>
                  )}
                </div>
                <p className="text-xs text-indigo-600 mt-3 ml-6 p-2 bg-indigo-100 rounded">
                  {selectedFile.blType === 'HBL' 
                    ? '💡 This is HBL (House Bill of Lading) - You can fill MBL details below if available'
                    : selectedFile.blType === 'MBL'
                    ? '✅ MBL (Master Bill of Lading) already filled - No need to enter MBL again'
                    : 'BL information retrieved from documentation'}
                </p>
              </div>
            )}

            {/* Display auto-filled data from Documentation Officer */}
            {selectedFile && (selectedFile.seaFreightType || selectedFile.blType || selectedFile.fcl20ftQuantity || selectedFile.fcl40ftQuantity || selectedFile.cargoDescription) && (
              <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                <p className="text-sm font-medium text-green-700 mb-2">📋 Auto-filled from Documentation Officer:</p>
                <div className="space-y-1 text-sm text-green-600">
                  {selectedFile.seaFreightType && (
                    <p className="font-semibold">
                      Container Type: {selectedFile.seaFreightType === 'LCL' ? 'LCL (Less than Container Load)' : 'FCL (Full Container Load)'}
                    </p>
                  )}
                  {selectedFile.blType && selectedFile.blNumber && (
                    <p>{selectedFile.blType}: {selectedFile.blNumber}</p>
                  )}
                  {selectedFile.seaFreightType === 'FCL' && (
                    <>
                      {selectedFile.fcl20ftQuantity && (
                        <p>📦 20ft Containers: {selectedFile.fcl20ftQuantity}</p>
                      )}
                      {selectedFile.fcl40ftQuantity && (
                        <p>📦 40ft Containers: {selectedFile.fcl40ftQuantity}</p>
                      )}
                      {selectedFile.fclContainerOtherDescription && (
                        <p>📦 Other: {selectedFile.fclContainerOtherDescription}</p>
                      )}
                    </>
                  )}
                  {selectedFile.cargoDescription && (
                    <p>📦 Cargo: {selectedFile.cargoDescription}</p>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4">
              <div className="space-y-2">
                <Label>FCL Container Numbers *</Label>
                <Input
                  placeholder="e.g., CONT123, CONT456"
                  value={shippingDetailsForm.containerNumbers}
                  onChange={(e) => setShippingDetailsForm({ ...shippingDetailsForm, containerNumbers: e.target.value })}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShippingDetailsDialogOpen(false);
              setShippingDetailsForm({ containerNumbers: '' });
            }}>
              Cancel
            </Button>
            <Button onClick={handleShippingDetailsSubmit}>
              <FileText className="w-4 h-4 mr-2" />
              Save Details
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ETA/ETB Dialog */}
      <Dialog open={etaEtbDialogOpen} onOpenChange={setEtaEtbDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set ETA/ETB Information</DialogTitle>
            <DialogDescription>
              {selectedFile && `Enter estimated arrival times for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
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

      {/* Delivery Order Document Dialog - Only for DO submission after payment confirmed */}
      <Dialog open={deliveryOrderDialogOpen} onOpenChange={setDeliveryOrderDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Submit Delivery Order Document</DialogTitle>
            <DialogDescription>
              {selectedFile && `Upload the Delivery Order document for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-200">
              <CheckCircle className="w-6 h-6 text-green-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-green-700">
                  Payment confirmed! Upload the delivery order document to complete the submission.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Delivery Order document or Drop Off document</Label>
              <div className="grid gap-3 rounded-md border border-blue-100 bg-blue-50/60 p-3 sm:grid-cols-2">
                <div><Label htmlFor="delivery-order-expiry">Delivery Order expiry date *</Label><Input id="delivery-order-expiry" type="date" value={deliveryOrderForm.deliveryOrderExpiryDate} onChange={(e) => setDeliveryOrderForm({ ...deliveryOrderForm, deliveryOrderExpiryDate: e.target.value })} /></div>
                {selectedFile?.deliveryOrderExpiryDate && <p className="self-end text-xs text-slate-600">Current D.O expiry: {selectedFile.deliveryOrderExpiryDate}</p>}
              </div>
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
              <div className="grid gap-3 rounded-md border border-blue-100 bg-blue-50/60 p-3 sm:grid-cols-2">
                <div><Label htmlFor="drop-off-expiry">Drop Off expiry date {deliveryOrderForm.dropOffFile ? '*' : '(when uploading)'}</Label><Input id="drop-off-expiry" type="date" value={deliveryOrderForm.dropOffExpiryDate} onChange={(e) => setDeliveryOrderForm({ ...deliveryOrderForm, dropOffExpiryDate: e.target.value })} /></div>
                {selectedFile?.dropOffExpiryDate && <p className="self-end text-xs text-slate-600">Current Drop Off expiry: {selectedFile.dropOffExpiryDate}</p>}
              </div>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-blue-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  onChange={(e) => setDeliveryOrderForm({ ...deliveryOrderForm, dropOffFile: e.target.files?.[0] || null })}
                  className="hidden"
                  id="do-drop-off-document-upload"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                />
                <label htmlFor="do-drop-off-document-upload" className="cursor-pointer">
                  <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">{deliveryOrderForm.dropOffFile?.name || 'Click to upload Drop Off document'}</p>
                  <p className="text-xs text-gray-400 mt-1">Optional · PDF, DOC, or image</p>
                </label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setDeliveryOrderDialogOpen(false);
              setDeliveryOrderForm({ invoiceFile: null, documentFile: null, dropOffFile: null, deliveryOrderExpiryDate: '', dropOffExpiryDate: '' });
            }}>
              Cancel
            </Button>
            <Button 
              onClick={handleDeliveryOrderSubmit}
              disabled={(!deliveryOrderForm.documentFile && !deliveryOrderForm.dropOffFile) || (!!deliveryOrderForm.documentFile && !deliveryOrderForm.deliveryOrderExpiryDate) || (!!deliveryOrderForm.dropOffFile && !deliveryOrderForm.dropOffExpiryDate)}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              <CheckCircle className="w-4 h-4 mr-2" />
              Submit Delivery Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Petty Cash Request Dialog */}
      <Dialog open={pettyCashDialogOpen} onOpenChange={setPettyCashDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request Petty Cash</DialogTitle>
            <DialogDescription>
              Create a petty cash request for shipping line operations
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <DollarSign className="w-6 h-6 text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-blue-700">
                  Approval is with the assigned reviewer. Track its current step and comments in My Request Tracker.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>File (Optional)</Label>
              <Select
                disabled={cashRequestFileLocked}
                value={selectedFileForCash || 'none'}
                onValueChange={(value) => setSelectedFileForCash(value === 'none' ? '' : value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a file (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No file - General request</SelectItem>
                  {seaShipments.map((file) => (
                    <SelectItem key={file.id} value={file.id}>
                      {file.fileNumber} - {file.client?.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500">{cashRequestFileLocked ? 'This request is linked to the shipment selected in the file row.' : 'Select a file to link this request, or leave it as a general request.'}</p>
            </div>

            <div className="space-y-2">
              <Label>Amount *</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder="Enter amount"
                  value={pettyCashForm.amount}
                  onChange={(e) => setPettyCashForm({ ...pettyCashForm, amount: e.target.value })}
                  className="flex-1"
                />
                <Select
                  value={pettyCashForm.currency}
                  onValueChange={(value) => setPettyCashForm({ ...pettyCashForm, currency: value })}
                >
                  <SelectTrigger className="w-24">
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
                placeholder="Enter description of what the money will be used for..."
                value={pettyCashForm.description}
                onChange={(e) => setPettyCashForm({ ...pettyCashForm, description: e.target.value })}
                rows={4}
              />
            </div>

            <div className="p-3 bg-orange-50 rounded-lg border border-orange-200">
              <p className="text-sm text-orange-700">
                {selectedFileForCash && selectedFileForCash !== 'none'
                  ? `Request will be linked to file: ${seaShipments.find(f => f.id === selectedFileForCash)?.fileNumber}`
                  : 'This will be a general petty cash request (not linked to any file)'}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setPettyCashDialogOpen(false);
              setPettyCashForm({ amount: '', currency: 'TZS', description: '' });
              setSelectedFileForCash('none');
              setCashRequestFileLocked(false);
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

      {/* DO Payment Request Dialog - NEW */}
      <Dialog open={doPaymentRequestDialogOpen} onOpenChange={setDoPaymentRequestDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Delivery Order Payment</DialogTitle>
            <DialogDescription>
              {selectedFileForDoPayment && `Request funds for Delivery Order payment - File ${selectedFileForDoPayment.fileNumber}`}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3 p-3 bg-purple-50 rounded-lg border border-purple-200">
              <DollarSign className="w-6 h-6 text-purple-600 flex-shrink-0" />
              <div>
                <p className="text-sm text-purple-700">
                  Upload the Delivery Order invoice and amount. The file contact person selects client or office payment; office requests go through Operations Manager and COO before Finance pays.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Amount *</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder="Enter DO payment amount"
                  value={doPaymentForm.amount}
                  onChange={(e) => setDoPaymentForm({ ...doPaymentForm, amount: e.target.value })}
                  className="flex-1"
                />
                <Select
                  value={doPaymentForm.currency}
                  onValueChange={(value) => setDoPaymentForm({ ...doPaymentForm, currency: value })}
                >
                  <SelectTrigger className="w-24">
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
              <Label>Invoice Upload *</Label>
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center hover:border-purple-400 transition-colors cursor-pointer">
                <input
                  type="file"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setDoPaymentForm({ ...doPaymentForm, invoiceFile: e.target.files[0] });
                    }
                  }}
                  className="hidden"
                  id="do-payment-invoice-upload"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.xls"
                />
                <label htmlFor="do-payment-invoice-upload" className="cursor-pointer">
                  <Upload className="w-6 h-6 mx-auto mb-2 text-gray-400" />
                  <p className="text-sm text-gray-500">
                    {doPaymentForm.invoiceFile 
                      ? doPaymentForm.invoiceFile.name 
                      : 'Click to upload DO invoice'}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">
                    Supported: PDF, DOC, Images, Excel
                  </p>
                </label>
              </div>
            </div>

            <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
              <p className="text-sm text-amber-700">
                This request will be sent to Operations Manager and Finance Manager for approval and payment processing.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setDoPaymentRequestDialogOpen(false);
              setDoPaymentForm({ amount: '', currency: 'TZS', invoiceFile: null });
              setSelectedFileForDoPayment(null);
            }}>
              Cancel
            </Button>
            <Button 
              onClick={handleDoPaymentRequest}
              disabled={!doPaymentForm.amount || !doPaymentForm.invoiceFile}
              className="bg-purple-600 hover:bg-purple-700 text-white"
            >
              <Upload className="w-4 h-4 mr-2" />
              Submit DO Payment Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
