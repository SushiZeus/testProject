import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/authStore';
import { syncManagedUsers } from '@/store/userManagementStore';
import { accountRequest } from '@/utils/accountApi';

type AccountRow = { id: string; email: string; role: string; active: boolean; password_changed_at: string; created_at: string };
type AuditRow = { id: number; at: string; actor_email: string | null; target_email: string | null; target_id: string; action: string; detail: string };

export function AccountSecurityPage() {
  const { user } = useAuthStore();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [history, setHistory] = useState<AuditRow[]>([]);
  const [resetId, setResetId] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [working, setWorking] = useState(false);
  const isAdmin = user?.role === 'administrator';
  const refresh = async () => {
    if (!isAdmin) return;
    const data = await accountRequest<{ accounts: AccountRow[]; history: AuditRow[] }>('admin');
    setAccounts(data.accounts);
    setHistory(data.history);
  };
  useEffect(() => { refresh().catch((error) => toast.error(error.message)); }, [isAdmin]);

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) return toast.error('New passwords do not match');
    setWorking(true);
    try {
      await accountRequest('change-password', { currentPassword, newPassword });
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      toast.success('Password changed');
      await refresh();
    } catch (error: any) { toast.error(error.message); }
    finally { setWorking(false); }
  };
  const reset = async (event: React.FormEvent) => {
    event.preventDefault();
    setWorking(true);
    try {
      await accountRequest('reset-password', { id: resetId, newPassword: resetPassword });
      setResetPassword(''); setResetId('');
      toast.success('Password reset. Existing sessions for that account were signed out.');
      await refresh();
    } catch (error: any) { toast.error(error.message); }
    finally { setWorking(false); }
  };
  const importBrowserAccounts = async () => {
    setWorking(true);
    try {
      const users = JSON.parse(localStorage.getItem('legacyUserManagementStore') || localStorage.getItem('userManagementStore') || '{}').users || [];
      const credentials = JSON.parse(localStorage.getItem('userCredentials') || '{}');
      const items = users.filter((item: any) => credentials[item.email?.toLowerCase()]).map((item: any) => ({
        user: item, credential: credentials[item.email.toLowerCase()],
      }));
      const result = await accountRequest<{ imported: number }>('import', { users: items });
      await syncManagedUsers();
      localStorage.removeItem('userCredentials');
      localStorage.removeItem('legacyUserManagementStore');
      toast.success(`${result.imported} browser accounts imported into the local database`);
      await refresh();
    } catch (error: any) { toast.error(error.message); }
    finally { setWorking(false); }
  };
  return <div className="mx-auto max-w-5xl space-y-6">
    <div><h1 className="text-2xl font-bold text-slate-900">Account Security</h1>
      <p className="mt-1 text-sm text-slate-600">Change your password. The system records credential changes without showing passwords.</p></div>
    <form onSubmit={changePassword} className="rounded-xl border bg-white p-5 shadow-sm space-y-4 max-w-xl">
      <h2 className="text-lg font-semibold">Change my password</h2>
      <label className="block text-sm">Current password<input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="mt-1 w-full rounded-md border p-2" /></label>
      <label className="block text-sm">New password<input type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-1 w-full rounded-md border p-2" /></label>
      <label className="block text-sm">Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-1 w-full rounded-md border p-2" /></label>
      <button disabled={working} className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">Save password</button>
    </form>
    {isAdmin && <>
      <section className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
        <h2 className="text-lg font-semibold">Account directory</h2>
        <p className="text-sm text-slate-600">Usernames, roles and last password changes are visible to the Administrator. Existing passwords cannot be viewed.</p>
        <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Username</th><th className="p-2">Role</th><th className="p-2">Status</th><th className="p-2">Password changed</th></tr></thead>
          <tbody>{accounts.map((account) => <tr key={account.id} className="border-b"><td className="p-2">{account.email}</td><td className="p-2">{account.role.replaceAll('_', ' ')}</td><td className="p-2">{account.active ? 'Active' : 'Inactive'}</td><td className="p-2">{new Date(account.password_changed_at).toLocaleString()}</td></tr>)}</tbody></table></div>
      </section>
      <form onSubmit={reset} className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
        <h2 className="text-lg font-semibold">Reset a user password</h2>
        <select required value={resetId} onChange={(event) => setResetId(event.target.value)} className="w-full rounded-md border p-2 text-sm"><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.email}</option>)}</select>
        <input type="password" autoComplete="new-password" minLength={8} required placeholder="New temporary password" value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} className="w-full rounded-md border p-2 text-sm" />
        <button disabled={working} className="rounded-md bg-orange-600 px-4 py-2 text-sm text-white disabled:opacity-50">Reset password</button>
      </form>
      <section className="rounded-xl border bg-white p-5 shadow-sm space-y-3">
        <h2 className="text-lg font-semibold">Credential change history</h2>
        <div className="max-h-96 overflow-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">When</th><th className="p-2">User</th><th className="p-2">Changed by</th><th className="p-2">Action</th></tr></thead>
          <tbody>{history.map((entry) => <tr key={entry.id} className="border-b"><td className="p-2 whitespace-nowrap">{new Date(entry.at).toLocaleString()}</td><td className="p-2">{entry.target_email || entry.target_id}</td><td className="p-2">{entry.actor_email || 'System'}</td><td className="p-2">{entry.action.replaceAll('_', ' ')}</td></tr>)}</tbody></table></div>
      </section>
      <section className="rounded-xl border bg-white p-5 shadow-sm space-y-2"><h2 className="text-lg font-semibold">Previous browser accounts</h2>
        <p className="text-sm text-slate-600">If accounts were created before the database was added, import accounts saved in this browser once.</p>
        <button type="button" disabled={working} onClick={importBrowserAccounts} className="rounded-md border px-4 py-2 text-sm disabled:opacity-50">Import accounts from this browser</button>
      </section>
    </>}
  </div>;
}
