import { useMemo, useState } from 'react';
import { Building2, Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import type { AppRoute } from '@/App';
import type { Client } from '@/types';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';
import { isCompleteClientKyc } from '@/utils/clientKyc';
import { formatShipmentStatus } from '@/utils/shipmentStatus';

interface ClientDatabasePageProps {
  navigate: (route: AppRoute, params?: Record<string, string>) => void;
}

const allowedRoles = ['commercial_manager', 'coo', 'managing_director'];

export function ClientDatabasePage({ navigate }: ClientDatabasePageProps) {
  const { user } = useAuthStore();
  const { clients, files } = useFileStore();
  const [query, setQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');

  const visibleClients = useMemo(() => clients
    .filter((client) => `${client.name} ${client.mobile} ${client.email || ''} ${client.tin}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name)), [clients, query]);
  const selectedClient = clients.find((client) => client.id === selectedClientId) || visibleClients[0];
  const clientFiles = selectedClient ? files.filter((file) => file.clientId === selectedClient.id) : [];

  if (!user || !allowedRoles.includes(user.role)) {
    return <div role="alert" className="rounded-xl border border-amber-200 bg-white p-6 text-slate-700">This client database is restricted to the Commercial Manager, COO, and Managing Director.</div>;
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Client Database</h1>
        <p className="mt-1 text-sm text-slate-500">Client business details, KYC records, and related shipment history.</p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(260px,0.75fr)_minmax(0,1.8fr)]">
        <Card className="min-w-0">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Clients ({clients.length})</CardTitle>
            <div className="relative pt-2">
              <Search className="absolute left-3 top-5 h-4 w-4 text-slate-400" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Search name, phone, email, or TIN" />
            </div>
          </CardHeader>
          <CardContent className="max-h-[70vh] space-y-2 overflow-y-auto">
            {visibleClients.map((client) => {
              const count = files.filter((file) => file.clientId === client.id).length;
              return (
                <button key={client.id} type="button" onClick={() => setSelectedClientId(client.id)} className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedClient?.id === client.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <span className="block font-medium text-slate-900">{client.name}</span>
                  <span className="block text-sm text-slate-500">{client.mobile || 'No mobile recorded'}</span>
                  <span className="mt-1 block text-xs text-slate-500">{count} shipment{count === 1 ? '' : 's'}</span>
                </button>
              );
            })}
            {visibleClients.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No matching client records.</p>}
          </CardContent>
        </Card>

        {selectedClient ? <ClientDetails client={selectedClient} files={clientFiles} navigate={navigate} /> : (
          <Card><CardContent className="flex min-h-64 flex-col items-center justify-center text-center text-slate-500"><Building2 className="mb-3 h-8 w-8" />Select a client to view their KYC and shipments.</CardContent></Card>
        )}
      </div>
    </div>
  );
}

function ClientDetails({ client, files, navigate }: { client: Client; files: ReturnType<typeof useFileStore>['files']; navigate: ClientDatabasePageProps['navigate'] }) {
  const kyc = client.kyc;
  const kycFields: [string, string | undefined][] = [
    ['Business registration number', kyc?.businessRegistrationNumber],
    ['Business type', kyc?.businessType],
    ['Country of registration', kyc?.countryOfRegistration],
    ['Registered address', kyc?.registeredAddress],
    ['Business activity', kyc?.businessActivity],
    ['Website', kyc?.website],
    ['Primary contact', kyc?.primaryContactName],
    ['Contact title', kyc?.primaryContactTitle],
    ['Contact mobile', kyc?.primaryContactMobile],
    ['Contact email', kyc?.primaryContactEmail],
    ['Beneficial owners/directors', kyc?.beneficialOwners],
    ['Source of funds', kyc?.sourceOfFunds],
    ['Additional notes', kyc?.additionalNotes],
  ];

  return (
    <div className="min-w-0 space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{client.name}</CardTitle>
            <p className="mt-1 text-sm text-slate-500">Client since {new Date(client.createdAt).toLocaleDateString()}</p>
          </div>
          <Badge variant={isCompleteClientKyc(kyc) ? 'secondary' : 'destructive'}>{isCompleteClientKyc(kyc) ? 'KYC complete' : 'KYC incomplete'}</Badge>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Info label="Business / client name" value={client.name} />
            <Info label="Mobile" value={client.mobile} />
            <Info label="Email" value={client.email} />
            <Info label="TIN" value={client.tin} />
            <div className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm">
              <span className="text-slate-500">TIN certificate</span>
              {client.tinCertificateUrl ? <a className="mt-1 block break-all font-medium text-blue-700 underline" href={client.tinCertificateUrl} download={client.tinCertificateName || 'tin-certificate'} target="_blank" rel="noreferrer">{client.tinCertificateName || 'Download certificate'}</a> : <p className="mt-1 font-medium">Not on record</p>}
            </div>
            <Info label="KYC completed" value={client.kycCompletedAt ? new Date(client.kycCompletedAt).toLocaleString() : undefined} />
          </div>

          <section>
            <h2 className="mb-3 font-semibold text-slate-900">Know Your Client (KYC)</h2>
            {isCompleteClientKyc(kyc) ? <div className="grid gap-3 sm:grid-cols-2">
              {kycFields.map(([label, value]) => <Info key={label} label={label} value={value} />)}
            </div> : <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">No KYC form has been completed for this client.</p>}
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Shipment History ({files.length})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[660px] text-sm">
              <thead className="bg-slate-50 text-left text-slate-600"><tr><th className="px-3 py-2">File number</th><th className="px-3 py-2">Shipment</th><th className="px-3 py-2">Mode</th><th className="px-3 py-2">Service</th><th className="px-3 py-2">Current status</th><th className="px-3 py-2">Opened</th></tr></thead>
              <tbody className="divide-y">
                {files.map((file) => <tr key={file.id}>
                  <td className="px-3 py-2"><ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} /></td>
                  <td className="px-3 py-2">{file.shipmentType}</td><td className="px-3 py-2">{file.transportMode}</td><td className="px-3 py-2">{file.serviceType.replace(/_/g, ' ')}</td><td className="px-3 py-2">{formatShipmentStatus(file.status)}</td><td className="px-3 py-2">{new Date(file.createdAt).toLocaleDateString()}</td>
                </tr>)}
                {files.length === 0 && <tr><td colSpan={6} className="px-3 py-7 text-center text-slate-500">No shipments are linked to this client yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex justify-end"><Button variant="outline" onClick={() => navigate('dashboard')}>Back to dashboard</Button></div>
        </CardContent>
      </Card>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string }) {
  return <div className="min-w-0 rounded-lg bg-slate-50 p-3 text-sm"><span className="text-slate-500">{label}</span><p className="mt-1 whitespace-pre-wrap break-words font-medium text-slate-900">{value || 'Not recorded'}</p></div>;
}
