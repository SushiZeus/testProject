import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { publishSharedPermitPayerRequest } from '@/store/fileStore';
import type { SharedPermitPayerRequest } from '@/store/fileStore';
import { accountRequest } from '@/utils/accountApi';
import { toast } from 'sonner';

interface PermitPayerApprovalInboxProps {
  user: { id: string; role: string } | null;
}

/** An actionable server-backed inbox so payer selection does not depend on a local copy of the shipment file. */
export function PermitPayerApprovalInbox({ user }: PermitPayerApprovalInboxProps) {
  const [requests, setRequests] = useState<SharedPermitPayerRequest[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const response = await accountRequest<{ requests: SharedPermitPayerRequest[] }>('permit-payer-requests');
      setRequests(response.requests.filter((request) => request.contact_person_id === user.id && request.status === 'PENDING_CONTACT_PERSON'));
    } catch (error) {
      console.error('Could not load permit payer approvals:', error);
    }
  }, [user?.id]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const choosePayer = async (request: SharedPermitPayerRequest, payer: 'CLIENT' | 'OFFICE') => {
    if (savingId) return;
    setSavingId(request.id);
    try {
      await publishSharedPermitPayerRequest({
        action: 'SELECT_PAYER',
        id: request.id,
        fileNumber: request.file_number,
        clientId: request.client_id,
        permitName: request.permit_name,
        payer,
      });
      setRequests((current) => current.filter((item) => item.id !== request.id));
      toast.success(payer === 'CLIENT' ? 'Client payment selected.' : 'Office payment selected and sent for approval.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the permit payer choice. Please retry.');
      void refresh();
    } finally {
      setSavingId(null);
    }
  };

  if (!user || requests.length === 0) return null;

  return (
    <Card className="border-amber-300 bg-amber-50/40">
      <CardHeader>
        <CardTitle>Permit payments · choose who pays</CardTitle>
        <CardDescription>Select the payer for each permit invoice. This decision is shared with the shipment and approval workflow.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {requests.map((request) => (
          <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                <FileText className="h-4 w-4 text-blue-700" />
                <span>{request.permit_name} permit · <span className="font-mono">{request.file_number}</span></span>
                <Badge variant="secondary">Payer selection required</Badge>
              </p>
              <p className="mt-1 text-sm text-slate-600">Choose whether the client or office will pay this permit invoice.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!!savingId} onClick={() => void choosePayer(request, 'CLIENT')}>Client pays</Button>
              <Button size="sm" className="bg-blue-700 text-white hover:bg-blue-800" disabled={!!savingId} onClick={() => void choosePayer(request, 'OFFICE')}>
                <CheckCircle className="mr-2 h-4 w-4" />Office pays
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
