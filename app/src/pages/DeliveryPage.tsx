import { useState } from 'react';
import {
  Truck,
  CheckCircle,
  Clock,
  FileText,
  Filter,
  Search,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { useDocumentStore } from '@/store/documentStore';
import { useNotificationStore } from '@/store/notificationStore';
import type { ShipmentFile, TruckSize } from '@/types';
import type { AppRoute } from '@/App';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { statusColors } from '@/utils/statusColors';
import { deliveryInProgressStatuses, deliveryReadyStatuses, getDeliveryDisplayStatus, isDeliveryWorkflowFile } from '@/utils/delivery';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';
import { mockUsers } from '@/data/mockData';

interface DeliveryPageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

export function DeliveryPage({ navigate }: DeliveryPageProps) {
  const { user } = useAuthStore();
  const { files, updateFileStatus } = useFileStore();
  const { uploadDocument } = useDocumentStore();
  const { addNotification } = useNotificationStore();

  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState<ShipmentFile | null>(null);
  const [truckSizeDialogOpen, setTruckSizeDialogOpen] = useState(false);
  const [deliveryDetailsDialogOpen, setDeliveryDetailsDialogOpen] = useState(false);
  const [deliveryNoteDialogOpen, setDeliveryNoteDialogOpen] = useState(false);
  const [deliveryDestination, setDeliveryDestination] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [deliveryScheduledAt, setDeliveryScheduledAt] = useState('');
  const [deliveryNoteFile, setDeliveryNoteFile] = useState<File | null>(null);
  const [savingDeliveryDetails, setSavingDeliveryDetails] = useState(false);

  // Keep every file from delivery handoff through final delivery in this queue.
  const deliveryFiles = files.filter((file: ShipmentFile) =>
    isDeliveryWorkflowFile(file)
  );

  const filteredFiles = deliveryFiles.filter((file: ShipmentFile) => {
    const matchesSearch =
      file.fileNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      file.client?.name.toLowerCase().includes(searchQuery.toLowerCase());

    if (activeTab === 'all') return matchesSearch;
    if (activeTab === 'pending') return matchesSearch && (deliveryReadyStatuses.includes(file.status) || file.status === 'DRIVER_REQUESTED');
    if (activeTab === 'assigned') return matchesSearch && deliveryInProgressStatuses.includes(file.status) && file.status !== 'DRIVER_REQUESTED';
    if (activeTab === 'completed') return matchesSearch && (file.status === 'DELIVERED_TO_CLIENT' || file.status === 'COMPLETED');
    return matchesSearch;
  });

  const handleRequestDriver = (file: ShipmentFile) => {
    setSelectedFile(file);
    setTruckSizeDialogOpen(true);
  };

  const openDeliveryDetails = (file: ShipmentFile) => {
    setSelectedFile(file);
    setDeliveryDestination(file.deliveryDestination || '');
    setDeliveryInstructions(file.deliveryInstructions || '');
    setDeliveryScheduledAt(file.deliveryScheduledAt ? new Date(file.deliveryScheduledAt).toISOString().slice(0, 16) : '');
    setDeliveryDetailsDialogOpen(true);
  };

  const openDeliveryNoteDialog = (file: ShipmentFile) => {
    setSelectedFile(file);
    setDeliveryNoteFile(null);
    setDeliveryNoteDialogOpen(true);
  };

  const saveDeliveryDetails = async () => {
    if (!selectedFile || !user || !deliveryDestination.trim()) {
      toast.error('Enter the cargo delivery destination');
      return;
    }
    setSavingDeliveryDetails(true);
    try {
      updateFileStatus(selectedFile.id, selectedFile.status, user.id, {
        deliveryDestination: deliveryDestination.trim(),
        deliveryInstructions: deliveryInstructions.trim() || undefined,
        deliveryScheduledAt: deliveryScheduledAt ? new Date(deliveryScheduledAt) : undefined,
        deliveryDetailsUpdatedAt: new Date(),
        deliveryDetailsUpdatedBy: user.id,
      });
      toast.success('Delivery arrangements saved to the shipment file');
      setDeliveryDetailsDialogOpen(false);
      setSelectedFile(null);
    } catch (error) {
      console.error('Could not save delivery arrangements:', error);
      toast.error('Could not save the delivery arrangements. Please try again.');
    } finally {
      setSavingDeliveryDetails(false);
    }
  };

  const saveDeliveryNote = async () => {
    if (!selectedFile || !user || !deliveryNoteFile) {
      toast.error('Select a delivery note file');
      return;
    }
    setSavingDeliveryDetails(true);
    try {
      const uploadedNote = await uploadDocument({
        file: deliveryNoteFile,
        category: 'shipment',
        subCategory: 'delivery_note',
        description: `Delivery note for ${selectedFile.fileNumber}`,
        relatedFileId: selectedFile.id,
        visibility: 'public',
      }, user.id);
      updateFileStatus(selectedFile.id, selectedFile.status, user.id, {
        deliveryNoteUrl: uploadedNote.fileUrl,
        deliveryNoteName: uploadedNote.originalName,
        deliveryNoteUploadedAt: uploadedNote.uploadedAt,
        deliveryNoteUploadedBy: user.id,
      });
      toast.success(`Delivery note uploaded for ${selectedFile.fileNumber}`);
      setDeliveryNoteDialogOpen(false);
      setSelectedFile(null);
      setDeliveryNoteFile(null);
    } catch (error) {
      console.error('Could not upload delivery note:', error);
      toast.error('Could not upload the delivery note. Please try again.');
    } finally {
      setSavingDeliveryDetails(false);
    }
  };

  const handleTruckSizeSelect = (size: TruckSize) => {
    if (!selectedFile || !user) return;
    if (!selectedFile.deliveryDestination?.trim()) {
      const file = selectedFile;
      setTruckSizeDialogOpen(false);
      toast.error('Save the cargo delivery address before requesting a truck');
      openDeliveryDetails(file);
      return;
    }

    setTruckSizeDialogOpen(false);

    // Small company trucks are managed by HR; large trucks by Transport.
    const recipientRole = size === 'SMALL' ? 'hr_manager' : 'transport_manager';
    const recipientLabel = size === 'SMALL' ? 'HR' : 'Transport Manager';
    const recipients = mockUsers.filter((candidate) => candidate.role === recipientRole && candidate.isActive);

    // Store the driver request with truck size info on the file
    updateFileStatus(
      selectedFile.id,
      'DRIVER_REQUESTED',
      user.id,
      {
        requestedTruckSize: size,
        requestedTruckSizeAt: new Date(),
        requestedTruckSizeBy: user.id,
        truckSizeForApproval: true,
      } as Partial<ShipmentFile>
    );

    // Send notification to appropriate manager
    recipients.forEach((recipient) => addNotification({
      userId: recipient.id,
      title: `Driver Request - ${size} Truck`,
      message: `File ${selectedFile.fileNumber} requires a ${size.toLowerCase()} truck. Please assign a driver.`,
      type: 'info',
      fileId: selectedFile.id,
      link: '/drivers-management',
    }));

    toast.success(`Driver request sent to ${recipientLabel} for ${size.toLowerCase()} truck assignment`);
    setTruckSizeDialogOpen(false);
    setSelectedFile(null);
  };

  const stats = {
    pending: deliveryFiles.filter((file) => deliveryReadyStatuses.includes(file.status) || file.status === 'DRIVER_REQUESTED').length,
    assigned: deliveryFiles.filter((file) => deliveryInProgressStatuses.includes(file.status) && file.status !== 'DRIVER_REQUESTED').length,
    completed: deliveryFiles.filter((file) => file.status === 'DELIVERED_TO_CLIENT' || file.status === 'COMPLETED').length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Delivery Clerk Module</h1>
          <p className="text-gray-500 mt-1">
            Manage shipment deliveries and request drivers
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.pending}</p>
                <p className="text-sm text-gray-500">Pending Drivers</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <Truck className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.assigned}</p>
                <p className="text-sm text-gray-500">Assigned/In Progress</p>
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
                <p className="text-sm text-gray-500">Delivered</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <CardTitle>Shipment Files</CardTitle>
              <CardDescription>Track delivery handoff, address, driver assignment, delivery note, and completion</CardDescription>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search files..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 w-64"
                />
              </div>
              <Button variant="outline" size="icon">
                <Filter className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="all">All Files</TabsTrigger>
              <TabsTrigger value="pending">Ready &amp; Driver Request</TabsTrigger>
              <TabsTrigger value="assigned">In Progress</TabsTrigger>
              <TabsTrigger value="completed">Delivered</TabsTrigger>
            </TabsList>

            <TabsContent value={activeTab}>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-medium text-gray-500">File Number</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Client</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Status</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Driver</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-500">
                          <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No files found</p>
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((file: ShipmentFile) => (
                        <tr key={file.id} className="border-b hover:bg-gray-50 transition-colors">
                          <td className="py-4 px-4">
                            <div>
                              <ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-mono font-medium" />
                              <p className="text-xs text-gray-500">{file.transportMode}</p>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <p className="font-medium">{file.client?.name}</p>
                            <p className="mt-1 max-w-xs truncate text-xs text-slate-500" title={file.deliveryDestination || 'Delivery address not recorded'}>{file.deliveryDestination || 'Address not recorded'}</p>
                            {file.deliveryScheduledAt && <p className="mt-1 text-xs text-slate-500">Scheduled {new Date(file.deliveryScheduledAt).toLocaleString()}</p>}
                            <p className={cn('mt-1 text-xs', file.deliveryNoteUrl ? 'text-emerald-700' : 'text-amber-700')}>
                              Delivery note {file.deliveryNoteUrl ? 'uploaded' : 'not uploaded'}
                            </p>
                          </td>
                          <td className="py-4 px-4">
                            <Badge variant="secondary" className={cn('text-xs', statusColors[getDeliveryDisplayStatus(file) as ShipmentFile['status']])}>
                              {getDeliveryDisplayStatus(file)}
                            </Badge>
                          </td>
                          <td className="py-4 px-4">
                            {file.assignedDriver ? (
                              <span className="text-sm">{file.assignedDriver.name}</span>
                            ) : (
                              <span className="text-sm text-gray-400">{file.status === 'DRIVER_REQUESTED' ? `Requested · ${file.requestedTruckSize || 'truck'}` : 'Not assigned'}</span>
                            )}
                          </td>
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-2 flex-wrap">
                              {user?.role === 'delivery_clerk' && (
                                <Button size="sm" variant="outline" onClick={() => openDeliveryDetails(file)}>
                                  {file.deliveryDestination ? 'Edit address' : 'Add address'}
                                </Button>
                              )}
                              {user?.role === 'delivery_clerk' && <Button size="sm" variant="outline" onClick={() => openDeliveryNoteDialog(file)}>
                                <FileText className="mr-1 h-3 w-3" /> {file.deliveryNoteUrl ? 'Replace note' : 'Upload note'}
                              </Button>}
                              {file.deliveryNoteUrl && <Button size="sm" variant="ghost" onClick={() => window.open(file.deliveryNoteUrl, '_blank')}>View note</Button>}
                              <Button variant="ghost" size="sm" onClick={() => navigate('files/:id', { id: file.id })}>
                                View
                              </Button>

                              {/* View Delivery Order Document (if available) */}
                              {user?.role !== 'delivery_clerk' && file.deliveryOrderDocumentUrl && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => window.open(file.deliveryOrderDocumentUrl, '_blank')}
                                  className="bg-green-50 border-green-300 text-green-700"
                                  title="View Delivery Order from Shipping Line"
                                >
                                  <FileText className="w-3 h-3 mr-1" />
                                  View DO
                                </Button>
                              )}

                              {/* REQUEST DRIVER button - only for delivery clerk and when status is DRIVER_REQUESTED */}
                              {user?.role === 'delivery_clerk' && (deliveryReadyStatuses.includes(file.status) || file.status === 'DRIVER_REQUESTED') && (
                                <Button
                                  size="sm"
                                  onClick={() => handleRequestDriver(file)}
                                  className="bg-purple-600 hover:bg-purple-700 text-white"
                                  title="Select truck size and request driver assignment"
                                >
                                  <Truck className="w-3 h-3 mr-1" />
                                  REQUEST DRIVER
                                </Button>
                              )}

                              {/* Display truck size if already requested */}
                              {file.requestedTruckSize && (
                                <Badge variant="outline" className={cn(
                                  file.requestedTruckSize === 'SMALL' ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-red-50 text-red-700 border-red-300'
                                )}>
                                  {file.requestedTruckSize} TRUCK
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
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Truck Size Selection Dialog */}
      <Dialog open={truckSizeDialogOpen} onOpenChange={setTruckSizeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Select Truck Size</DialogTitle>
            <DialogDescription>
              {selectedFile && `Choose the truck size needed for file ${selectedFile.fileNumber}`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Select the appropriate truck size for this shipment:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Small Truck Option */}
              <button
                onClick={() => handleTruckSizeSelect('SMALL')}
                className="p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all text-center"
              >
                <div className="text-2xl mb-2">🚙</div>
                <h3 className="font-semibold text-sm mb-1">Small Truck</h3>
                <p className="text-xs text-gray-500">Request via HR Manager</p>
              </button>

              {/* Big Truck Option */}
              <button
                onClick={() => handleTruckSizeSelect('BIG')}
                className="p-4 border-2 border-gray-200 rounded-lg hover:border-red-500 hover:bg-red-50 transition-all text-center"
              >
                <div className="text-2xl mb-2">🚛</div>
                <h3 className="font-semibold text-sm mb-1">Big Truck</h3>
                <p className="text-xs text-gray-500">Request via Transport Manager</p>
              </button>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTruckSizeDialogOpen(false);
                setSelectedFile(null);
              }}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deliveryDetailsDialogOpen} onOpenChange={setDeliveryDetailsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delivery Arrangement Details</DialogTitle>
            <DialogDescription>{selectedFile && `Record destination and arrangements for ${selectedFile.fileNumber}.`}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="delivery-destination">Cargo destination *</Label>
              <Input id="delivery-destination" value={deliveryDestination} onChange={(event) => setDeliveryDestination(event.target.value)} placeholder="Enter delivery address or destination" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="delivery-schedule">Scheduled delivery (optional)</Label>
              <Input id="delivery-schedule" type="datetime-local" value={deliveryScheduledAt} onChange={(event) => setDeliveryScheduledAt(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="delivery-instructions">Cargo and delivery instructions</Label>
              <Textarea id="delivery-instructions" value={deliveryInstructions} onChange={(event) => setDeliveryInstructions(event.target.value)} placeholder="Special handling, delivery contact, access instructions, or cargo requirements" rows={4} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeliveryDetailsDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveDeliveryDetails} disabled={savingDeliveryDetails}>{savingDeliveryDetails ? 'Saving…' : 'Save Delivery Details'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deliveryNoteDialogOpen} onOpenChange={setDeliveryNoteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedFile?.deliveryNoteUrl ? 'Replace delivery note' : 'Upload delivery note'}</DialogTitle>
            <DialogDescription>
              {selectedFile && `Attach a delivery note to ${selectedFile.fileNumber}. This can be uploaded before or after delivery.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {selectedFile?.deliveryNoteUrl && <a href={selectedFile.deliveryNoteUrl} target="_blank" rel="noreferrer" className="block text-sm text-blue-700 underline">View current note{selectedFile.deliveryNoteName ? ` · ${selectedFile.deliveryNoteName}` : ''}</a>}
            <Label htmlFor="standalone-delivery-note">Document or photo</Label>
            <Input id="standalone-delivery-note" type="file" accept=".pdf,.doc,.docx,image/*" onChange={(event) => setDeliveryNoteFile(event.target.files?.[0] || null)} />
            <p className="text-xs text-slate-500">Uploading a new file replaces the active delivery note. You can do this at any delivery stage.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeliveryNoteDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveDeliveryNote} disabled={savingDeliveryDetails || !deliveryNoteFile}>{savingDeliveryDetails ? 'Uploading…' : 'Upload delivery note'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
