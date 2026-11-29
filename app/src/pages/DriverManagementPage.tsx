import { useState } from 'react';
import {
  Truck,
  UserCheck,
  Package,
  Users,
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
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { useDriverStore } from '@/store/driverStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useUserManagementStore } from '@/store/userManagementStore';
import type { User, DriverStatus, ShipmentFile } from '@/types';
import { formatShipmentStatus, getShipmentDisplayStatus } from '@/utils/shipmentStatus';
import type { AppRoute } from '@/App';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';

interface DriverCardProps {
  driver: User;
  workload: {
    totalAssigned: number;
    pending: number;
    accepted: number;
    collecting: number;
    collected: number;
  };
  status: DriverStatus;
  onAssign: () => void;
}

function DriverCard({ driver, workload, status, onAssign }: DriverCardProps) {
  const statusColors: Record<DriverStatus, string> = {
    AVAILABLE: 'bg-green-100 text-green-700',
    ON_JOB: 'bg-amber-100 text-amber-700',
    OFF_DUTY: 'bg-gray-100 text-gray-700',
  };

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardContent className="p-4">
        <div className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-100">
              <Truck className="w-7 h-7 text-blue-600" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words text-lg font-semibold">{driver.name}</p>
              <p className="break-words text-sm text-gray-500">{driver.phone}</p>
            </div>
          </div>
          <Badge className={cn('shrink-0', statusColors[status])}>
            {status.replace('_', ' ')}
          </Badge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center mb-4">
          <div className="bg-gray-50 rounded-lg p-2">
            <p className="text-lg font-bold">{workload.totalAssigned}</p>
            <p className="text-xs text-gray-500">Total</p>
          </div>
          <div className="bg-amber-50 rounded-lg p-2">
            <p className="text-lg font-bold text-amber-600">{workload.pending}</p>
            <p className="text-xs text-gray-500">Pending</p>
          </div>
          <div className="bg-blue-50 rounded-lg p-2">
            <p className="text-lg font-bold text-blue-600">{workload.collecting}</p>
            <p className="text-xs text-gray-500">Active</p>
          </div>
          <div className="bg-green-50 rounded-lg p-2">
            <p className="text-lg font-bold text-green-600">{workload.collected}</p>
            <p className="text-xs text-gray-500">Done</p>
          </div>
        </div>

        <Button 
          onClick={onAssign} 
          variant="outline" 
          className="w-full"
          disabled={status === 'ON_JOB'}
        >
          {status === 'ON_JOB' ? 'Currently on Job' : 'Assign to File'}
        </Button>
      </CardContent>
    </Card>
  );
}

interface DriverManagementPageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

export function DriverManagementPage({ navigate }: DriverManagementPageProps) {
  const { user } = useAuthStore();
  const { files, updateFileStatus } = useFileStore();
  const { createAssignment, getDriverWorkload, getDriverStatus } = useDriverStore();
  const { addNotification } = useNotificationStore();
  const { users, updateUser } = useUserManagementStore();

  const [activeTab, setActiveTab] = useState('drivers');
  const [selectedFile, setSelectedFile] = useState<ShipmentFile | null>(null);
  const [selectedDriver, setSelectedDriver] = useState<string>('');
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [fleetEdits, setFleetEdits] = useState<Record<string, Partial<User>>>({});

  const drivers = users.filter((u: User) => u.role === 'driver');
  const truckScope = user?.role === 'hr_manager' ? 'SMALL' : user?.role === 'transport_manager' ? 'BIG' : undefined;
  const fleetDrivers = drivers.filter((driver) => !truckScope || !driver.truckSize || driver.truckSize === truckScope);

  const readyForDelivery: ShipmentFile[] = files.filter((f: ShipmentFile) => 
    (f.status === 'DRIVER_REQUESTED' || f.status === 'DRIVER_ASSIGNED' || f.status === 'DRIVER_COLLECTING_CARGO') &&
    (user?.role === 'administrator' || f.requestedTruckSize === truckScope)
  );

  const handleAssignDriver = () => {
    if (!selectedFile || !selectedDriver || !user) return;
    const driver = drivers.find((candidate) => candidate.id === selectedDriver);
    if (selectedFile.requestedTruckSize && driver?.truckSize !== selectedFile.requestedTruckSize) {
      toast.error(`Select a driver assigned to a ${selectedFile.requestedTruckSize.toLowerCase()} truck`);
      return;
    }

    createAssignment({
      fileId: selectedFile.id,
      driverId: selectedDriver,
      requestedBy: user.id,
      assignedBy: user.id,
      truckSize: selectedFile.requestedTruckSize,
      approvedBy: user.id,
    });

    updateFileStatus(
      selectedFile.id,
      'DRIVER_ASSIGNED',
      user.id,
      { assignedDriverId: selectedDriver, truckSizeForApproval: false }
    );

    addNotification({
      userId: selectedDriver,
      title: 'New Delivery Assignment',
      message: `You have been assigned to collect cargo for file ${selectedFile.fileNumber}`,
      type: 'info',
      fileId: selectedFile.id,
    });

    drivers
      .filter((d: User) => d.id !== selectedDriver)
      .forEach((driver: User) => {
        addNotification({
          userId: driver.id,
          title: 'Driver Assignment Update',
          message: `File ${selectedFile.fileNumber} has been assigned to another driver`,
          type: 'info',
        });
      });

    toast.success('Driver assigned successfully');
    setAssignDialogOpen(false);
    setSelectedFile(null);
    setSelectedDriver('');
  };

  const stats = {
    totalDrivers: fleetDrivers.length,
    available: fleetDrivers.filter((d: User) => getDriverStatus(d.id) === 'AVAILABLE').length,
    onJob: fleetDrivers.filter((d: User) => getDriverStatus(d.id) === 'ON_JOB').length,
    pendingAssignments: readyForDelivery.filter((f: ShipmentFile) => !f.assignedDriverId).length,
  };

  if (!user || !['hr_manager', 'transport_manager', 'administrator'].includes(user.role)) {
    return <Card><CardContent className="p-8 text-center">Driver and fleet management is available to HR, Transport Manager, and Administrator.</CardContent></Card>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Driver Management</h1>
          <p className="text-gray-500 mt-1">
            {truckScope ? `Manage ${truckScope.toLowerCase()} truck drivers, fleet details, and pending assignments` : 'Manage company drivers, fleet details, and delivery assignments'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <Users className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.totalDrivers}</p>
                <p className="text-sm text-gray-500">Total Drivers</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                <UserCheck className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.available}</p>
                <p className="text-sm text-gray-500">Available</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
                <Truck className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.onJob}</p>
                <p className="text-sm text-gray-500">On Job</p>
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
                <p className="text-2xl font-bold">{stats.pendingAssignments}</p>
                <p className="text-sm text-gray-500">Pending</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="drivers">Drivers</TabsTrigger>
          {(user?.role === 'hr_manager' || user?.role === 'transport_manager' || user?.role === 'administrator') && <TabsTrigger value="fleet">Fleet & Driver Accounts</TabsTrigger>}
          <TabsTrigger value="assignments">Assignments</TabsTrigger>
        </TabsList>

        <TabsContent value="drivers">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {fleetDrivers.map((driver: User) => (
              <DriverCard
                key={driver.id}
                driver={driver}
                workload={getDriverWorkload(driver.id)}
                status={getDriverStatus(driver.id)}
                onAssign={() => {
                  setSelectedDriver(driver.id);
                  setAssignDialogOpen(true);
                }}
              />
            ))}
          </div>
        </TabsContent>

        {(user?.role === 'hr_manager' || user?.role === 'transport_manager' || user?.role === 'administrator') && <TabsContent value="fleet">
          <Card>
            <CardHeader>
              <CardTitle>{truckScope ? `${truckScope === 'SMALL' ? 'HR' : 'Transportation Manager'} Managed Fleet` : 'Company Fleet & Driver Accounts'}</CardTitle>
              <CardDescription>Maintain a driver account and the truck assigned to that account. Changes are saved on this device.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {fleetDrivers.map((driver) => {
                const edit = { truckSize: driver.truckSize || truckScope || 'SMALL', truckRegistration: driver.truckRegistration || '', truckMakeModel: driver.truckMakeModel || '', truckCapacity: driver.truckCapacity || '', ...fleetEdits[driver.id] };
                return <div key={driver.id} className="grid grid-cols-1 gap-3 rounded-xl border bg-white p-4 md:grid-cols-2 xl:grid-cols-6 xl:items-end">
                  <div className="min-w-0 xl:col-span-1"><p className="font-semibold">{driver.name}</p><p className="break-all text-xs text-slate-500">{driver.email}</p></div>
                  <div className="space-y-1"><Label>Truck class</Label><Select value={edit.truckSize as string} onValueChange={(value: string) => setFleetEdits((previous) => ({ ...previous, [driver.id]: { ...previous[driver.id], truckSize: value as User['truckSize'] } }))} disabled={!!truckScope}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="SMALL">Small</SelectItem><SelectItem value="BIG">Big</SelectItem></SelectContent></Select></div>
                  <div className="space-y-1"><Label>Registration</Label><Input value={edit.truckRegistration as string} onChange={(event) => setFleetEdits((previous) => ({ ...previous, [driver.id]: { ...previous[driver.id], truckRegistration: event.target.value } }))} placeholder="e.g. T 123 ABC" /></div>
                  <div className="space-y-1"><Label>Make / model</Label><Input value={edit.truckMakeModel as string} onChange={(event) => setFleetEdits((previous) => ({ ...previous, [driver.id]: { ...previous[driver.id], truckMakeModel: event.target.value } }))} placeholder="Vehicle details" /></div>
                  <div className="space-y-1"><Label>Capacity</Label><Input value={edit.truckCapacity as string} onChange={(event) => setFleetEdits((previous) => ({ ...previous, [driver.id]: { ...previous[driver.id], truckCapacity: event.target.value } }))} placeholder="Capacity / tonnage" /></div>
                  <Button onClick={() => { const size = edit.truckSize as User['truckSize']; updateUser(driver.id, { ...edit, department: size === 'SMALL' ? 'Human Resources' : 'Transportation' }); setFleetEdits((previous) => { const next = { ...previous }; delete next[driver.id]; return next; }); toast.success(`Truck details saved for ${driver.name}`); }}>Save truck</Button>
                </div>;
              })}
              {!fleetDrivers.length && <p className="py-8 text-center text-sm text-slate-500">No driver accounts are available for this truck group.</p>}
            </CardContent>
          </Card>
        </TabsContent>}

        <TabsContent value="assignments">
          <Card>
            <CardHeader>
              <CardTitle>Delivery Assignments</CardTitle>
              <CardDescription>Files ready for driver assignment</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-medium text-gray-500">File Number</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Client</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Status</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Assigned Driver</th>
                      <th className="text-left py-3 px-4 font-medium text-gray-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readyForDelivery.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-gray-500">
                          <Package className="w-12 h-12 mx-auto mb-3 opacity-50" />
                          <p>No files ready for delivery</p>
                        </td>
                      </tr>
                    ) : (
                      readyForDelivery.map((file: ShipmentFile) => (
                        <tr key={file.id} className="border-b hover:bg-gray-50 transition-colors">
                          <td className="py-4 px-4">
                            <div>
                              <ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-mono font-medium" />
                              <p className="text-sm text-gray-500">{file.shipmentType}</p>
                            </div>
                          </td>
                          <td className="py-4 px-4">
                            <p className="font-medium">{file.client?.name}</p>
                          </td>
                          <td className="py-4 px-4">
                            <Badge variant="secondary" className="bg-green-100 text-green-700">
                              {formatShipmentStatus(getShipmentDisplayStatus(file))}
                            </Badge>
                          </td>
                          <td className="py-4 px-4">
                            {file.assignedDriver ? (
                              <span className="text-sm">{file.assignedDriver.name}</span>
                            ) : (
                              <span className="text-sm text-gray-400">Not assigned</span>
                            )}
                          </td>
                          <td className="py-4 px-4">
                            <Button size="sm" onClick={() => { setSelectedFile(file); setAssignDialogOpen(true); }}>
                              {file.assignedDriver ? 'Reassign' : 'Assign Driver'}
                            </Button>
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

      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Driver</DialogTitle>
            <DialogDescription>
              {selectedFile 
                ? `Assign a driver to file ${selectedFile.fileNumber}`
                : 'Select a file and driver to assign'
              }
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            {!selectedFile && (
              <div className="space-y-2">
                <Label>Select File</Label>
                <Select 
                  value={''} 
                  onValueChange={(id: string) => {
                    const foundFile = readyForDelivery.find((f) => f.id === id);
                    setSelectedFile(foundFile || null);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a file" />
                  </SelectTrigger>
                  <SelectContent>
                    {readyForDelivery.map((file: ShipmentFile) => (
                      <SelectItem key={file.id} value={file.id}>
                        {file.fileNumber} - {file.client?.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>Select Driver</Label>
              <Select 
                value={selectedDriver} 
                onValueChange={setSelectedDriver}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose a driver" />
                </SelectTrigger>
                <SelectContent>
                  {drivers.filter((driver) => !selectedFile?.requestedTruckSize || driver.truckSize === selectedFile.requestedTruckSize).map((driver: User) => {
                    const status = getDriverStatus(driver.id);
                    const workload = getDriverWorkload(driver.id);
                    return (
                      <SelectItem 
                        key={driver.id} 
                        value={driver.id}
                        disabled={status === 'ON_JOB'}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span>{driver.name}{driver.truckRegistration ? ` · ${driver.truckRegistration}` : ''}</span>
                          <span className={cn(
                            'text-xs ml-4',
                            status === 'AVAILABLE' ? 'text-green-600' : 'text-amber-600'
                          )}>
                            {status.replace('_', ' ')} ({workload.totalAssigned} jobs)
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
            <Button variant="outline" onClick={() => {
              setAssignDialogOpen(false);
              setSelectedFile(null);
              setSelectedDriver('');
            }}>
              Cancel
            </Button>
            <Button 
              onClick={handleAssignDriver}
              disabled={!selectedFile || !selectedDriver}
            >
              <Truck className="w-4 h-4 mr-2" />
              Assign Driver
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
