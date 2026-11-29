import { useState } from 'react';
import { Users, Plus, Edit, CheckCircle, XCircle, Shield } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuthStore } from '@/store/authStore';
import { useUserManagementStore } from '@/store/userManagementStore';
import { useFileStore } from '@/store/fileStore';
import type { TruckSize, User, UserCategory, UserRole } from '@/types';
import { getRoleCategory, getUserCategory } from '@/utils/userCategory';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export function UserManagementPage() {
  const { user } = useAuthStore();
  const { registerUser, updateUser, deactivateUser, activateUser, getAllUsers } = useUserManagementStore();
  const { clients } = useFileStore();

  const [registerDialogOpen, setRegisterDialogOpen] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [registerForm, setRegisterForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'documentation_officer' as UserRole,
    userType: 'clerk' as UserCategory,
    department: 'Operations',
    truckSize: '' as TruckSize | '',
    password: '',
    clientId: '',
  });

  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'documentation_officer' as UserRole,
    userType: 'clerk' as UserCategory,
    department: 'Operations',
    truckSize: '' as TruckSize | '',
    clientId: '',
  });

  const allUsers = getAllUsers();
  const filteredUsers = allUsers.filter(u =>
    u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const stats = {
    total: allUsers.length,
    active: allUsers.filter(u => u.isActive).length,
    inactive: allUsers.filter(u => !u.isActive).length,
  };

  const roleOptions: { value: UserRole; label: string; department: string }[] = [
    { value: 'documentation_officer', label: 'Documentation Officer', department: 'Operations' },
    { value: 'declaration_manager', label: 'Declaration Manager', department: 'Declaration' },
    { value: 'declarant', label: 'Declarant', department: 'Declaration' },
    { value: 'operations_manager', label: 'Operations Manager', department: 'Operations' },
    { value: 'operation_clerk', label: 'Operations Clerk', department: 'Operations' },
    { value: 'permits_clerk', label: 'Permits Clerk', department: 'Operations' },
    { value: 'shipping_line_clerk', label: 'Shipping Line Clerk', department: 'Operations' },
    { value: 'delivery_clerk', label: 'Delivery Clerk', department: 'Operations' },
    { value: 'transport_manager', label: 'Transportation Manager', department: 'Transportation' },
    { value: 'driver', label: 'Driver', department: 'Human Resources' },
    { value: 'finance_manager', label: 'Finance Manager', department: 'Finance' },
    { value: 'cashier', label: 'Cashier', department: 'Finance' },
    { value: 'accounts_clerk', label: 'Accounts Clerk', department: 'Finance' },
    { value: 'hr_manager', label: 'HR Manager', department: 'Human Resources' },
    { value: 'commercial_manager', label: 'Commercial Manager', department: 'Commercial' },
    { value: 'coo', label: 'COO', department: 'Operations' },
    { value: 'managing_director', label: 'Managing Director', department: 'Commercial' },
    { value: 'customer', label: 'Customer', department: 'Customer care' },
    { value: 'contact_person', label: 'Contact Person', department: 'Customer care' },
    { value: 'administrator', label: 'Administrator', department: 'Human Resources' },
  ];
  const departmentOptions = ['Declaration', 'Operations', 'Transportation', 'Commercial', 'Finance', 'Human Resources', 'Customer care'];

  const handleRegister = async () => {
    if (!user || !['hr_manager', 'administrator'].includes(user.role)) return;

    if (!registerForm.name.trim()) {
      toast.error('Please enter user name');
      return;
    }

    if (!registerForm.email.trim()) {
      toast.error('Please enter email address');
      return;
    }

    if (!registerForm.email.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }

    if (!registerForm.password.trim()) {
      toast.error('Please enter a password');
      return;
    }

    if (registerForm.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    if (registerForm.role === 'driver' && !registerForm.truckSize) {
      toast.error('Choose whether this driver operates a small truck or big truck');
      return;
    }

    const clientAccount = ['contact_person', 'customer'].includes(registerForm.role)
      ? clients.find((client) => client.email?.trim().toLowerCase() === registerForm.email.trim().toLowerCase())
      : undefined;
    if (['contact_person', 'customer'].includes(registerForm.role) && !clientAccount) {
      toast.error('Create or update the client record so its email matches this account username');
      return;
    }

    if (registering) return;
    setRegistering(true);
    try {
      const newUser = await registerUser({
        ...registerForm,
        truckSize: registerForm.role === 'driver' ? registerForm.truckSize as TruckSize : undefined,
        department: registerForm.role === 'driver' ? (registerForm.truckSize === 'SMALL' ? 'Human Resources' : 'Transportation') : registerForm.department,
        clientId: clientAccount?.id,
        createdBy: user.id,
      });

      toast.success(`User ${newUser.name} registered successfully`);
      setRegisterDialogOpen(false);
      setRegisterForm({
        name: '',
        email: '',
        phone: '',
        role: 'documentation_officer',
        userType: 'clerk',
        department: 'Operations',
        truckSize: '',
        password: '',
        clientId: '',
      });
    } catch (error: any) {
      toast.error(error.message || 'Failed to register user');
    } finally {
      setRegistering(false);
    }
  };

  const handleEdit = async () => {
    if (!selectedUser || !user || !['hr_manager', 'administrator'].includes(user.role)) return;

    if (!editForm.name.trim()) {
      toast.error('Please enter user name');
      return;
    }

    if (['contact_person', 'customer'].includes(editForm.role) && !editForm.clientId) {
      toast.error('Assign this account to a client');
      return;
    }

    if (editForm.role === 'driver' && !editForm.truckSize) {
      toast.error('Classify this driver as a small truck or big truck driver');
      return;
    }

    try {
    await updateUser(selectedUser.id, {
      name: editForm.name,
      phone: editForm.phone,
      role: editForm.role,
      userType: editForm.userType,
      department: editForm.role === 'driver' ? (editForm.truckSize === 'SMALL' ? 'Human Resources' : 'Transportation') : editForm.department,
      truckSize: editForm.role === 'driver' ? editForm.truckSize as TruckSize : undefined,
      clientId: ['contact_person', 'customer'].includes(editForm.role) ? editForm.clientId : undefined,
    });

    toast.success('User updated successfully');
    setEditDialogOpen(false);
    setSelectedUser(null);
    } catch (error: any) { toast.error(error.message || 'Could not update user'); }
  };

  const handleDeactivate = async (userId: string) => {
    try { await deactivateUser(userId); toast.success('User deactivated'); }
    catch (error: any) { toast.error(error.message || 'Could not deactivate user'); }
  };

  const handleActivate = async (userId: string) => {
    try { await activateUser(userId); toast.success('User activated'); }
    catch (error: any) { toast.error(error.message || 'Could not activate user'); }
  };

  const openEditDialog = (userToEdit: User) => {
    setSelectedUser(userToEdit);
    setEditForm({
      name: userToEdit.name,
      email: userToEdit.email,
      phone: userToEdit.phone || '',
      role: userToEdit.role,
      userType: getUserCategory(userToEdit),
      department: departmentOptions.includes(userToEdit.department || '') ? userToEdit.department! : roleOptions.find((option) => option.value === userToEdit.role)?.department || 'Operations',
      truckSize: userToEdit.truckSize || '',
      clientId: userToEdit.clientId || '',
    });
    setEditDialogOpen(true);
  };

  const handleRoleChange = (role: UserRole, isEdit: boolean = false) => {
    const configuredDepartment = roleOptions.find((option) => option.value === role)?.department || 'Operations';
    if (isEdit) {
      const truckSize = role === 'driver' ? editForm.truckSize : '';
      setEditForm({ ...editForm, role, truckSize, department: role === 'driver' && truckSize ? (truckSize === 'SMALL' ? 'Human Resources' : 'Transportation') : role === 'driver' ? 'Human Resources' : configuredDepartment, clientId: ['contact_person', 'customer'].includes(role) ? editForm.clientId : '' });
    } else {
      const truckSize = role === 'driver' ? registerForm.truckSize : '';
      setRegisterForm({ ...registerForm, role, truckSize, department: role === 'driver' && truckSize ? (truckSize === 'SMALL' ? 'Human Resources' : 'Transportation') : role === 'driver' ? 'Human Resources' : configuredDepartment, clientId: '' });
    }
  };

  const handleCategoryChange = (userType: UserCategory, isEdit = false) => {
    const firstRole = roleOptions.find((option) => getRoleCategory(option.value) === userType);
    if (!firstRole) return;
    if (isEdit) {
      setEditForm({ ...editForm, userType, role: firstRole.value, department: firstRole.department, clientId: '' });
    } else {
      setRegisterForm({ ...registerForm, userType, role: firstRole.value, department: firstRole.department, clientId: '' });
    }
  };

  if (!user || !['hr_manager', 'administrator'].includes(user.role)) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">User Management</h1>
          <p className="text-gray-500 mt-1">Register and manage system users</p>
        </div>
        <Button onClick={() => setRegisterDialogOpen(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Register User
        </Button>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <Users className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.total}</p>
                <p className="text-sm text-gray-500">Total Users</p>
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
                <p className="text-2xl font-bold">{stats.active}</p>
                <p className="text-sm text-gray-500">Active Users</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center">
                <XCircle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.inactive}</p>
                <p className="text-sm text-gray-500">Inactive Users</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Users Table */}
      <Card>
        <CardHeader>
          <CardTitle>All Users</CardTitle>
          <CardDescription>Manage system users and their access</CardDescription>
          <div className="mt-4">
            <Input
              placeholder="Search by name, email, or role..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="max-w-md"
            />
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Name</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Email</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Role</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Department</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Status</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-gray-500">
                      <Users className="w-12 h-12 mx-auto mb-3 opacity-50" />
                      <p>No users found</p>
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.id} className="border-b hover:bg-gray-50">
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                            <span className="text-sm font-medium text-blue-600">
                              {u.name.charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div><p className="font-medium">{u.name}</p><p className="text-xs text-slate-500">Created {new Date(u.createdAt).toLocaleDateString()}{u.createdBy ? ` by ${allUsers.find((creator) => creator.id === u.createdBy)?.name || 'a former user'}` : ''}</p></div>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <p className="text-sm">{u.email}</p>
                      </td>
                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          <Badge variant="secondary" className="bg-purple-100 text-purple-700">
                            {u.role === 'transport_manager' ? 'Transportation Manager' : u.role.replace(/_/g, ' ')}
                          </Badge>
                          {u.role === 'driver' && <Badge variant="outline" className="ml-1">{u.truckSize ? `${u.truckSize} truck` : 'Class required'}</Badge>}
                          {u.role === 'contact_person' && u.clientId && <p className="text-xs text-gray-500">{clients.find((client) => client.id === u.clientId)?.name || 'Client unavailable'}</p>}
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <p className="text-sm">{u.department}</p>
                      </td>
                      <td className="py-4 px-4">
                        <Badge
                          variant="secondary"
                          className={cn(
                            u.isActive
                              ? 'bg-green-100 text-green-700'
                              : 'bg-red-100 text-red-700'
                          )}
                        >
                          {u.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditDialog(u)}
                          >
                            <Edit className="w-3 h-3 mr-1" />
                            Edit
                          </Button>
                          {u.isActive ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeactivate(u.id)}
                              className="text-red-600 hover:text-red-700"
                            >
                              Deactivate
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleActivate(u.id)}
                              className="text-green-600 hover:text-green-700"
                            >
                              Activate
                            </Button>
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

      {/* Register User Dialog */}
      <Dialog open={registerDialogOpen} onOpenChange={setRegisterDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Register New User</DialogTitle>
              <DialogDescription>
              Create an individual account and assign its access category, system role, and department.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name *</Label>
                <Input
                  placeholder="John Doe"
                  value={registerForm.name}
                  onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Username / Email *</Label>
                <Input
                  type="email"
                  placeholder="john.doe@company.com"
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Phone Number</Label>
                <Input
                  placeholder="+255 712 345 678"
                  value={registerForm.phone}
                  onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Password *</Label>
                <Input
                  type="password"
                  placeholder="Minimum 6 characters"
                  value={registerForm.password}
                  onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>User Type *</Label>
                <Select value={registerForm.userType} onValueChange={(value) => handleCategoryChange(value as UserCategory)}>
                  <SelectTrigger><SelectValue placeholder="Select user type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="clerk">Clerk</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="customer">Customer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Role *</Label>
                <Select
                  value={registerForm.role}
                  onValueChange={(value) => handleRoleChange(value as UserRole)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {roleOptions.filter((option) => getRoleCategory(option.value) === registerForm.userType).map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Department *</Label>
                <Select value={registerForm.department} onValueChange={(department) => setRegisterForm({ ...registerForm, department })} disabled={registerForm.role === 'driver' || registerForm.role === 'transport_manager'}>
                  <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>{departmentOptions.map((department) => <SelectItem key={department} value={department}>{department}</SelectItem>)}</SelectContent>
                </Select>
                {registerForm.role === 'driver' && <p className="text-xs text-slate-500">Driver department is assigned from truck class: Small → Human Resources; Big → Transportation.</p>}
                {registerForm.role === 'transport_manager' && <p className="text-xs text-slate-500">Transportation Manager owns the Transportation department.</p>}
              </div>
              {registerForm.role === 'driver' && <div className="space-y-2">
                <Label>Driver truck class *</Label>
                <Select value={registerForm.truckSize} onValueChange={(truckSize) => setRegisterForm({ ...registerForm, truckSize: truckSize as TruckSize, department: truckSize === 'SMALL' ? 'Human Resources' : 'Transportation' })}>
                  <SelectTrigger><SelectValue placeholder="Select truck class" /></SelectTrigger>
                  <SelectContent><SelectItem value="SMALL">Small truck driver · HR</SelectItem><SelectItem value="BIG">Big truck driver · Transportation</SelectItem></SelectContent>
                </Select>
              </div>}
            </div>

            <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
              <div className="flex items-start gap-2">
                <Shield className="w-5 h-5 text-blue-600 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-blue-700">Module Access</p>
                  <p className="text-xs text-blue-600 mt-1">
                    System will automatically grant appropriate module access based on the selected role
                  </p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRegisterDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRegister} disabled={registering}>
              <Plus className="w-4 h-4 mr-2" />
              Register User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>
              Update user information and role assignment
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name *</Label>
                <Input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Email Address</Label>
                <Input
                  type="email"
                  value={editForm.email}
                  disabled
                  className="bg-gray-50"
                />
                <p className="text-xs text-gray-500">Email cannot be changed</p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Phone Number</Label>
              <Input
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>User Type *</Label>
                <Select value={editForm.userType} onValueChange={(value) => handleCategoryChange(value as UserCategory, true)}>
                  <SelectTrigger><SelectValue placeholder="Select user type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="clerk">Clerk</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="customer">Customer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Role *</Label>
                <Select
                  value={editForm.role}
                  onValueChange={(value) => handleRoleChange(value as UserRole, true)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {roleOptions.filter((option) => getRoleCategory(option.value) === editForm.userType).map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Department *</Label>
                <Select value={editForm.department} onValueChange={(department) => setEditForm({ ...editForm, department })} disabled={editForm.role === 'driver' || editForm.role === 'transport_manager'}>
                  <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                  <SelectContent>{departmentOptions.map((department) => <SelectItem key={department} value={department}>{department}</SelectItem>)}</SelectContent>
                </Select>
                {editForm.role === 'driver' && <p className="text-xs text-slate-500">Department follows truck class: Small → Human Resources; Big → Transportation.</p>}
                {editForm.role === 'transport_manager' && <p className="text-xs text-slate-500">Transportation Manager owns the Transportation department.</p>}
              </div>
              {editForm.role === 'driver' && <div className="space-y-2">
                <Label>Driver truck class *</Label>
                <Select value={editForm.truckSize} onValueChange={(truckSize) => setEditForm({ ...editForm, truckSize: truckSize as TruckSize, department: truckSize === 'SMALL' ? 'Human Resources' : 'Transportation' })}>
                  <SelectTrigger><SelectValue placeholder="Classify driver" /></SelectTrigger>
                  <SelectContent><SelectItem value="SMALL">Small truck driver · HR</SelectItem><SelectItem value="BIG">Big truck driver · Transportation</SelectItem></SelectContent>
                </Select>
              </div>}
            </div>

            {['contact_person', 'customer'].includes(editForm.role) && (
              <div className="space-y-2">
                <Label>Client access assignment *</Label>
                <Select value={editForm.clientId} onValueChange={(clientId) => setEditForm({ ...editForm, clientId })}>
                  <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                  <SelectContent>
                    {clients.filter((client) => client.isActive).map((client) => <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-gray-500">This account can access only shipment files for the assigned client; contact persons must also be explicitly selected on each shipment.</p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleEdit}>
              <CheckCircle className="w-4 h-4 mr-2" />
              Update User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
