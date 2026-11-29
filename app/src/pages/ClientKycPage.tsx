import { useMemo, useState } from 'react';
import { Building2, CheckCircle2, Pencil, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { useDocumentStore } from '@/store/documentStore';
import type { ClientKyc, ShipmentType } from '@/types';
import { emptyClientKyc, isCompleteClientKyc, requiredClientKycFields } from '@/utils/clientKyc';
import { ClientKycForm } from '@/components/ClientKycForm';
import { toast } from 'sonner';

export function ClientKycPage({ initialShipmentType }: { initialShipmentType?: ShipmentType }) {
  const { user } = useAuthStore();
  const { clients, addClient, updateClient } = useFileStore();
  const { uploadDocument, updateDocument } = useDocumentStore();
  const [query, setQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [kycDraftClientId, setKycDraftClientId] = useState('');
  const [kycDraft, setKycDraft] = useState<ClientKyc>({ ...emptyClientKyc });
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', mobile: '', email: '', tin: '' });
  const [newClientShipmentType, setNewClientShipmentType] = useState<ShipmentType>(initialShipmentType || 'IMPORT');
  const [editingClient, setEditingClient] = useState(false);
  const [clientDetailsDraft, setClientDetailsDraft] = useState({ name: '', mobile: '', email: '' });
  const [replacementTinCertificate, setReplacementTinCertificate] = useState<File | null>(null);
  const [tinDraftClientId, setTinDraftClientId] = useState('');
  const [tinDraft, setTinDraft] = useState('');
  const [tinCertificate, setTinCertificate] = useState<File | null>(null);
  const [newClientKyc, setNewClientKyc] = useState<ClientKyc>({ ...emptyClientKyc });
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  const visibleClients = useMemo(() => clients
    .filter((client) => `${client.name} ${client.mobile} ${client.email || ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)), [clients, query]);
  const selectedClient = clients.find((client) => client.id === selectedClientId) || visibleClients[0];
  const selectedKycDraft = selectedClient && kycDraftClientId === selectedClient.id
    ? kycDraft
    : { ...emptyClientKyc, ...(selectedClient?.kyc || {}) };
  const incompleteCount = clients.filter((client) => !isCompleteClientKyc(client.kyc)).length;

  if (user?.role !== 'documentation_officer') {
    return <div role="alert" className="rounded-xl border border-amber-200 bg-white p-6 text-slate-700">Client KYC management is available to Documentation Officers only.</div>;
  }

  const selectClient = (clientId: string) => {
    const client = clients.find((candidate) => candidate.id === clientId);
    setSelectedClientId(clientId);
    setTinDraftClientId(clientId);
    setTinDraft(client?.tin || '');
    setKycDraftClientId(clientId);
    setKycDraft({ ...emptyClientKyc, ...(client?.kyc || {}) });
    setClientDetailsDraft({ name: client?.name || '', mobile: client?.mobile || '', email: client?.email || '' });
    setReplacementTinCertificate(null);
    setEditingClient(false);
    setShowNewClient(false);
    setErrors({});
  };

  const saveKyc = async () => {
    if (!selectedClient) return;
    const kycComplete = isCompleteClientKyc(selectedKycDraft);
    if (editingClient && (!clientDetailsDraft.name.trim() || !clientDetailsDraft.mobile.trim())) {
      toast.error('Client name and mobile number are required');
      return;
    }
    setSaving(true);
    try {
      const certificate = replacementTinCertificate ? await uploadDocument({
        category: 'client', subCategory: 'tin_certificate',
        tags: ['TIN certificate', selectedClient.name],
        description: `TIN certificate for ${selectedClient.name}`,
        file: replacementTinCertificate, visibility: 'private',
      }, user.id) : undefined;
      if (certificate) updateDocument(certificate.id, { relatedClientId: selectedClient.id });
      updateClient(selectedClient.id, {
        ...(editingClient ? { name: clientDetailsDraft.name.trim(), mobile: clientDetailsDraft.mobile.trim(), email: clientDetailsDraft.email.trim() || undefined } : {}),
        tin: tinDraftClientId === selectedClient.id ? tinDraft.trim() : selectedClient.tin,
        ...(certificate ? { tinCertificateUrl: certificate.fileUrl, tinCertificateName: certificate.originalName, tinCertificateDocumentId: certificate.id } : {}),
        kyc: { ...selectedKycDraft },
        kycCompletedAt: kycComplete ? new Date() : undefined,
        kycCompletedBy: kycComplete ? user.id : undefined,
      });
      setKycDraftClientId(selectedClient.id);
      setKycDraft({ ...selectedKycDraft });
      setReplacementTinCertificate(null);
      setEditingClient(false);
      toast.success(kycComplete ? `Client information and KYC saved for ${selectedClient.name}` : `Client information saved for ${selectedClient.name}; KYC remains incomplete`);
    } catch (error) {
      console.error('Failed to update client KYC:', error);
      toast.error('Unable to save client information');
    } finally {
      setSaving(false);
    }
  };

  const registerClient = async () => {
    if (!user) return;
    const nextErrors: Record<string, boolean> = {};
    if (!newClient.name.trim()) nextErrors.clientName = true;
    if (!newClient.mobile.trim()) nextErrors.clientMobile = true;
    const tinRequired = newClientShipmentType !== 'TRANSIT';
    if (tinRequired && !newClient.tin.trim()) nextErrors.clientTin = true;
    if (tinRequired && !tinCertificate) nextErrors.tinCertificate = true;
    if (!isCompleteClientKyc(newClientKyc)) {
      requiredClientKycFields.forEach((field) => { if (!newClientKyc[field]?.trim()) nextErrors[`kyc_${field}`] = true; });
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      toast.error(tinRequired ? 'Complete the highlighted client details, TIN and KYC form' : 'Complete the highlighted client details and KYC form');
      return;
    }

    setSaving(true);
    try {
      const uploadedCertificate = tinCertificate ? await uploadDocument({
        category: 'client',
        subCategory: 'tin_certificate',
        tags: ['TIN certificate', newClient.name.trim()],
        description: `TIN certificate for ${newClient.name.trim()}`,
        file: tinCertificate,
        visibility: 'private',
      }, user.id) : undefined;
      const client = addClient({
        name: newClient.name.trim(),
        mobile: newClient.mobile.trim(),
        email: newClient.email.trim() || undefined,
        tin: newClient.tin.trim(),
        tinCertificateUrl: uploadedCertificate?.fileUrl,
        tinCertificateName: uploadedCertificate?.originalName,
        tinCertificateDocumentId: uploadedCertificate?.id,
        kyc: { ...newClientKyc },
        kycCompletedAt: new Date(),
        kycCompletedBy: user.id,
      });
      if (uploadedCertificate) updateDocument(uploadedCertificate.id, { relatedClientId: client.id });
      setSelectedClientId(client.id);
      setKycDraftClientId(client.id);
      setKycDraft({ ...newClientKyc });
      setNewClient({ name: '', mobile: '', email: '', tin: '' });
      setTinCertificate(null);
      setNewClientKyc({ ...emptyClientKyc });
      setErrors({});
      setShowNewClient(false);
      toast.success(`${client.name} registered with completed KYC`);
    } catch (error) {
      console.error('Failed to register client KYC:', error);
      toast.error('Unable to save client KYC. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Client KYC</h1>
          <p className="mt-1 text-sm text-slate-500">Complete and maintain client due diligence before opening shipment files.</p>
        </div>
        <Button onClick={() => { setShowNewClient(true); setSelectedClientId(''); setErrors({}); }}>
          <Plus className="mr-2 h-4 w-4" /> Register New Client
        </Button>
      </header>

      {showNewClient ? (
        <Card>
          <CardHeader>
            <CardTitle>Register Client and Complete KYC</CardTitle>
            <CardDescription>A client becomes available for File Opening after the required details and KYC form are saved.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <section className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/60 p-4">
              <h2 className="font-semibold text-slate-900">Client Details</h2>
              <div className="max-w-sm space-y-2"><Label>Shipment type for this new client *</Label><Select value={newClientShipmentType} onValueChange={(value) => { setNewClientShipmentType(value as ShipmentType); setErrors({}); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="IMPORT">Import</SelectItem><SelectItem value="EXPORT">Export</SelectItem><SelectItem value="TRANSSHIPMENT">Transshipment</SelectItem><SelectItem value="TRANSIT">Transit</SelectItem><SelectItem value="RE-EXPORT">Re-export</SelectItem><SelectItem value="POST ENTRY">Post Entry</SelectItem></SelectContent></Select><p className="text-xs text-slate-600">Transit clients can complete KYC without a TIN or TIN certificate. These are needed before opening other shipment types.</p></div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-2"><Label htmlFor="newClientName">Business / Client Name *</Label><Input id="newClientName" value={newClient.name} onChange={(event) => { setNewClient({ ...newClient, name: event.target.value }); setErrors({}); }} className={errors.clientName ? 'border-red-500' : ''} />{errors.clientName && <p className="text-xs text-red-600">Client name is required.</p>}</div>
                <div className="space-y-2"><Label htmlFor="newClientMobile">Mobile Number *</Label><Input id="newClientMobile" value={newClient.mobile} onChange={(event) => { setNewClient({ ...newClient, mobile: event.target.value }); setErrors({}); }} className={errors.clientMobile ? 'border-red-500' : ''} />{errors.clientMobile && <p className="text-xs text-red-600">Mobile number is required.</p>}</div>
                <div className="space-y-2"><Label htmlFor="newClientEmail">Email</Label><Input id="newClientEmail" type="email" value={newClient.email} onChange={(event) => setNewClient({ ...newClient, email: event.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor="newClientTin">TIN Number {newClientShipmentType !== 'TRANSIT' ? '*' : '(optional)'}</Label><Input id="newClientTin" value={newClient.tin} onChange={(event) => { setNewClient({ ...newClient, tin: event.target.value }); setErrors({}); }} className={errors.clientTin ? 'border-red-500' : ''} placeholder="Required for non-transit shipments" />{errors.clientTin && <p className="text-xs text-red-600">TIN number is required for this shipment type.</p>}</div>
                <div className="space-y-2 sm:col-span-2 lg:col-span-1"><Label htmlFor="newClientTinCertificate">TIN Certificate {newClientShipmentType !== 'TRANSIT' ? '*' : '(optional)'}</Label><Input id="newClientTinCertificate" type="file" accept=".pdf,image/*" onChange={(event) => { setTinCertificate(event.target.files?.[0] || null); setErrors({}); }} className={errors.tinCertificate ? 'border-red-500' : ''} />{tinCertificate && <p className="text-xs text-green-700">Selected: {tinCertificate.name}</p>}{errors.tinCertificate && <p className="text-xs text-red-600">Upload the client’s TIN certificate.</p>}</div>
              </div>
            </section>
            <section className="space-y-4 rounded-lg border-2 border-amber-300 bg-amber-50/60 p-4">
              <div><h2 className="font-semibold text-amber-950">Know Your Client Form *</h2><p className="mt-1 text-sm text-amber-900">Complete the required business, contact, ownership, and source-of-funds details.</p></div>
              <ClientKycForm value={newClientKyc} onChange={(next) => { setNewClientKyc(next); setErrors({}); }} errors={errors} />
            </section>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => { setShowNewClient(false); setErrors({}); }}>Cancel</Button>
              <Button onClick={registerClient} disabled={saving}>{saving ? 'Saving…' : 'Save Client and KYC'}</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(260px,0.75fr)_minmax(0,1.8fr)]">
          <Card className="min-w-0">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between text-base">Client Records <Badge variant={incompleteCount ? 'destructive' : 'secondary'}>{incompleteCount} incomplete</Badge></CardTitle>
              <div className="relative pt-2"><Search className="absolute left-3 top-5 h-4 w-4 text-slate-400" /><Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Search clients" /></div>
            </CardHeader>
            <CardContent className="max-h-[70vh] space-y-2 overflow-y-auto">
              {visibleClients.map((client) => {
                const complete = isCompleteClientKyc(client.kyc);
                return <button key={client.id} type="button" onClick={() => selectClient(client.id)} className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedClient?.id === client.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <span className="flex items-center justify-between gap-2"><span className="font-medium text-slate-900">{client.name}</span><Badge variant={complete ? 'secondary' : 'destructive'}>{complete ? 'Complete' : 'Incomplete'}</Badge></span>
                  <span className="mt-1 block text-sm text-slate-500">{client.mobile}</span>
                </button>;
              })}
              {!visibleClients.length && <p className="py-6 text-center text-sm text-slate-500">No matching client records.</p>}
            </CardContent>
          </Card>

          {selectedClient ? <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2"><span>{selectedClient.name}</span>{!editingClient && <Button variant="outline" size="sm" onClick={() => { setClientDetailsDraft({ name: selectedClient.name, mobile: selectedClient.mobile, email: selectedClient.email || '' }); setEditingClient(true); }}><Pencil className="mr-2 h-4 w-4" />Edit client information</Button>}</CardTitle>
              <CardDescription>{isCompleteClientKyc(selectedClient.kyc) ? `KYC completed ${selectedClient.kycCompletedAt ? `on ${new Date(selectedClient.kycCompletedAt).toLocaleDateString()}` : ''}` : 'KYC is incomplete. Complete the required fields to clear the sidebar reminder.'}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {editingClient && <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm"><Label htmlFor="editClientName">Client name *</Label><Input id="editClientName" value={clientDetailsDraft.name} onChange={(event) => setClientDetailsDraft({ ...clientDetailsDraft, name: event.target.value })} /></div>}
                <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm"><Label htmlFor="editClientMobile">Mobile *</Label>{editingClient ? <Input id="editClientMobile" value={clientDetailsDraft.mobile} onChange={(event) => setClientDetailsDraft({ ...clientDetailsDraft, mobile: event.target.value })} /> : <p className="mt-1 font-medium">{selectedClient.mobile}</p>}</div>
                <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm"><Label htmlFor="editClientEmail">Email</Label>{editingClient ? <Input id="editClientEmail" type="email" value={clientDetailsDraft.email} onChange={(event) => setClientDetailsDraft({ ...clientDetailsDraft, email: event.target.value })} /> : <p className="mt-1 break-all font-medium">{selectedClient.email || 'Not recorded'}</p>}</div>
                <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm"><Label htmlFor="clientTin">TIN Number</Label><Input id="clientTin" value={tinDraftClientId === selectedClient.id ? tinDraft : selectedClient.tin} onChange={(event) => { setTinDraftClientId(selectedClient.id); setTinDraft(event.target.value); }} placeholder="Required for Import, Export, and Transshipment" /><p className="text-xs text-slate-500">Required to open Import, Export, and Transshipment files.</p></div>
                <div className="rounded-lg bg-slate-50 p-3 text-sm"><span className="text-slate-500">TIN Certificate</span>{selectedClient.tinCertificateUrl ? <a className="mt-1 block break-all font-medium text-blue-700 underline" href={selectedClient.tinCertificateUrl} download={selectedClient.tinCertificateName || 'tin-certificate'} target="_blank" rel="noreferrer">{selectedClient.tinCertificateName || 'View certificate'}</a> : <p className="mt-1 font-medium">Not on record</p>}</div>
                {editingClient && <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm"><Label htmlFor="replaceTinCertificate">Add or replace TIN certificate (optional)</Label><Input id="replaceTinCertificate" type="file" accept=".pdf,image/*" onChange={(event) => setReplacementTinCertificate(event.target.files?.[0] || null)} /></div>}
              </div>
              <ClientKycForm value={selectedKycDraft} onChange={(next) => { setKycDraftClientId(selectedClient.id); setKycDraft(next); }} />
              <div className="flex justify-end gap-2">{editingClient && <Button variant="outline" onClick={() => { selectClient(selectedClient.id); setEditingClient(false); }}>Cancel</Button>}<Button onClick={saveKyc} disabled={saving}><CheckCircle2 className="mr-2 h-4 w-4" />{saving ? 'Saving…' : editingClient ? 'Save Client and KYC' : 'Save KYC'}</Button></div>
            </CardContent>
          </Card> : <Card><CardContent className="flex min-h-64 flex-col items-center justify-center text-center text-slate-500"><Building2 className="mb-3 h-8 w-8" />Select a client to review or complete their KYC form.</CardContent></Card>}
        </div>
      )}
    </div>
  );
}
