import { useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { ShipmentFile } from '@/types';
import { useAuthStore } from '@/store/authStore';
import { useClientCommunicationStore } from '@/store/clientCommunicationStore';
import { useNotificationStore } from '@/store/notificationStore';
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

export function FileCommunicationPanel({ file }: { file: ShipmentFile }) {
  const { user } = useAuthStore();
  const { getMessagesForFile, addMessage } = useClientCommunicationStore();
  const { addNotification } = useNotificationStore();
  const [draft, setDraft] = useState('');
  if (!user) return null;

  const isCustomer = user.role === 'customer' && !!user.clientId && user.clientId === file.clientId;
  const isContactPerson = user.role === 'contact_person' && user.id === file.contactPersonId && user.clientId === file.clientId;
  const canReview = ['coo', 'managing_director', 'commercial_manager'].includes(user.role) ||
    (user.userType === 'manager' && user.department === 'Customer care');
  if (!isCustomer && !isContactPerson && !canReview) return null;

  const messages = getMessagesForFile(file.id);
  const canSend = isCustomer || isContactPerson;
  const submit = () => {
    const body = draft.trim();
    if (!user || !canSend || !body) return;
    addMessage({ fileId: file.id, clientId: file.clientId, senderId: user.id, senderName: user.name, senderRole: user.role, body });
    const recipients = isCustomer
      ? (file.contactPersonId ? [file.contactPersonId] : [])
      : getManagedUsersSnapshot().filter((candidate) => candidate.isActive && candidate.role === 'customer' && candidate.clientId === file.clientId).map((candidate) => candidate.id);
    recipients.forEach((userId) => addNotification({ userId, title: 'New client file message', message: `${user.name} sent a message on file ${file.fileNumber}`, type: 'info', fileId: file.id, link: `/files/${file.id}` }));
    setDraft('');
    toast.success('Message sent');
  };

  return <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Client file messages">
    <div className="mb-4 flex items-center gap-2"><MessageSquare className="h-5 w-5 text-blue-700" /><div><h2 className="font-semibold text-slate-900">File Messages</h2><p className="text-sm text-slate-500">Customer and contact-person communication for this shipment.</p></div></div>
    <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg bg-slate-50 p-3">
      {messages.length ? messages.map((message) => <article key={message.id} className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="font-medium text-slate-900">{message.senderName}</p><time className="text-xs text-slate-500">{new Date(message.createdAt).toLocaleString()}</time></div>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{message.body}</p>
      </article>) : <p className="py-6 text-center text-sm text-slate-500">No messages on this shipment yet.</p>}
    </div>
    {canSend ? <div className="mt-3 space-y-2"><Textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={isCustomer ? 'Message the contact person about this shipment…' : 'Reply to the customer about this shipment…'} rows={3} maxLength={3000} /><div className="flex justify-end"><Button type="button" onClick={submit} disabled={!draft.trim()}><Send className="mr-2 h-4 w-4" />Send message</Button></div></div> : <p className="mt-3 text-xs text-slate-500">Read-only view for management.</p>}
  </section>;
}
