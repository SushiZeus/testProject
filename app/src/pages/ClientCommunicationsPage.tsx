import { useMemo, useState } from 'react';
import { MessageSquare, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { useClientCommunicationStore } from '@/store/clientCommunicationStore';
import { ShipmentFileLink } from '@/components/ShipmentFileLink';
import type { AppRoute } from '@/App';

export function ClientCommunicationsPage({ navigate }: { navigate: (route: AppRoute, params?: Record<string, string>) => void }) {
  const { user } = useAuthStore();
  const { files } = useFileStore();
  const { messages } = useClientCommunicationStore();
  const [search, setSearch] = useState('');
  const canReviewAll = !!user && (['coo', 'managing_director', 'commercial_manager'].includes(user.role) || (user.userType === 'manager' && user.department === 'Customer care'));
  const visibleMessages = useMemo(() => messages
    .filter((message) => {
      const file = files.find((candidate) => candidate.id === message.fileId);
      if (!file) return false;
      if (canReviewAll) return true;
      if (user?.role === 'customer') return !!user.clientId && file.clientId === user.clientId;
      if (user?.role === 'contact_person') return file.contactPersonId === user.id && file.clientId === user.clientId;
      return false;
    })
    .map((message) => ({ message, file: files.find((candidate) => candidate.id === message.fileId)! }))
    .filter(({ message, file }) => `${file.fileNumber} ${file.client?.name || ''} ${message.senderName} ${message.body}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => new Date(b.message.createdAt).getTime() - new Date(a.message.createdAt).getTime()), [messages, files, user, canReviewAll, search]);

  if (!user || !(canReviewAll || ['customer', 'contact_person'].includes(user.role))) {
    return <div role="alert" className="rounded-xl border border-amber-200 bg-white p-6 text-slate-700">Client communications access is restricted.</div>;
  }

  return <div className="mx-auto w-full max-w-6xl space-y-6">
    <header><h1 className="text-2xl font-bold text-slate-900">Client Communications</h1><p className="mt-1 text-sm text-slate-600">{canReviewAll ? 'Review client and contact-person messages across shipment files.' : 'Review messages on shipment files assigned to your client account.'}</p></header>
    <Card><CardHeader><CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5 text-blue-700" />Shipment conversations</CardTitle><CardDescription>{visibleMessages.length} message(s)</CardDescription><div className="relative pt-2"><Search className="absolute left-3 top-5 h-4 w-4 text-slate-400" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search file, client, sender, or message" /></div></CardHeader>
      <CardContent className="space-y-3">{visibleMessages.length ? visibleMessages.map(({ message, file }) => <article key={message.id} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><ShipmentFileLink fileId={file.id} fileNumber={file.fileNumber} navigate={navigate} className="font-mono font-semibold" /><p className="mt-1 text-sm text-slate-600">{file.client?.name || 'Client'} · {file.shipmentType} · {file.transportMode}</p></div><Badge variant="secondary">{message.senderRole.replaceAll('_', ' ')}</Badge></div><p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-800">{message.body}</p><p className="mt-2 text-xs text-slate-500">{message.senderName} · {new Date(message.createdAt).toLocaleString()}</p></article>) : <div className="rounded-lg border border-dashed p-10 text-center text-sm text-slate-500">No client messages are available for this account.</div>}</CardContent>
    </Card>
  </div>;
}
