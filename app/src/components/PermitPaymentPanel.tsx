import { CheckCircle, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { mockUsers } from '@/data/mockData';
import type { ShipmentFile, ShipmentPermitRequirement } from '@/types';
import { toast } from 'sonner';

interface PermitPaymentPanelProps {
  file: ShipmentFile;
}

export function PermitPaymentPanel({ file }: PermitPaymentPanelProps) {
  const { user } = useAuthStore();
  const { updateFileStatus } = useFileStore();
  const { addNotification } = useNotificationStore();
  const canConfirmPayment = user?.role === 'finance_manager' || user?.role === 'cashier';
  const unpaidPermitInvoices = (file.requiredPermits || []).filter((permit) => permit.invoiceUrl && !permit.paidAt);
  const hasLegacyInvoice = !!file.permitInvoiceUrl && file.status === 'WAITING_FOR_PERMIT_PAYMENTS'
    && !(file.requiredPermits || []).some((permit) => permit.invoiceUrl);

  if (!file.requiredPermits?.some((permit) => permit.invoiceUrl) && !file.permitInvoiceUrl) return null;

  const notifyPermitsClerk = (message: string) => {
    const assignedClerkId = file.assignedPermitsClerkId;
    const recipients = assignedClerkId
      ? mockUsers.filter((candidate) => candidate.id === assignedClerkId && candidate.isActive)
      : mockUsers.filter((candidate) => candidate.role === 'permits_clerk' && candidate.isActive);
    recipients.forEach((recipient) => addNotification({
      userId: recipient.id,
      title: 'Permit invoice payment update',
      message,
      type: 'info',
      fileId: file.id,
      link: `/files/${file.id}`,
    }));
  };

  const confirmPermitInvoicePaid = (permitId?: string) => {
    if (!user || !canConfirmPayment) return;
    if (permitId) {
      const requiredPermits: ShipmentPermitRequirement[] = (file.requiredPermits || []).map((permit) => permit.id === permitId
        ? { ...permit, paidAt: new Date(), paidBy: user.id }
        : permit);
      const invoicePermits = requiredPermits.filter((permit) => !!permit.invoiceUrl);
      const allInvoicePaymentsConfirmed = invoicePermits.length > 0 && invoicePermits.every((permit) => !!permit.paidAt);
      updateFileStatus(file.id, allInvoicePaymentsConfirmed && file.status === 'WAITING_FOR_PERMIT_PAYMENTS' ? 'PERMIT_PAYMENTS_DONE' : file.status, user.id, {
        requiredPermits,
        ...(allInvoicePaymentsConfirmed ? { permitPaymentsDoneAt: new Date() } : {}),
      });
      const permitName = requiredPermits.find((permit) => permit.id === permitId)?.name || 'Permit';
      notifyPermitsClerk(`${permitName} permit invoice for ${file.fileNumber} was marked paid. You can continue the permit workflow.`);
      toast.success(`Payment confirmed for ${permitName}`);
      return;
    }

    updateFileStatus(file.id, 'PERMIT_PAYMENTS_DONE', user.id, { permitPaymentsDoneAt: new Date() });
    notifyPermitsClerk(`Permit invoice for ${file.fileNumber} was marked paid. You can upload the issued permit.`);
    toast.success('Permit payment confirmed');
  };

  return (
    <Card className="border-blue-200">
      <CardHeader>
        <CardTitle>Permit Payment Queue</CardTitle>
        <CardDescription>Permit invoices awaiting payment acknowledgement.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {file.permitInvoiceUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-blue-700" />
              <a href={file.permitInvoiceUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-blue-700 underline">View permit invoice</a>
              {hasLegacyInvoice && file.status === 'WAITING_FOR_PERMIT_PAYMENTS' && <Badge className="bg-amber-100 text-amber-800">Payment pending</Badge>}
            </div>
            {hasLegacyInvoice && canConfirmPayment && <Button size="sm" onClick={() => confirmPermitInvoicePaid()}><CheckCircle className="mr-2 h-4 w-4" />Confirm paid</Button>}
          </div>
        )}
        {unpaidPermitInvoices.map((permit) => (
          <div key={permit.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-blue-700" />
              <span className="text-sm font-medium">{permit.name} invoice</span>
              {permit.invoiceUrl && <a href={permit.invoiceUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">View invoice</a>}
            </div>
            {canConfirmPayment ? (
              <Button size="sm" onClick={() => confirmPermitInvoicePaid(permit.id)}><CheckCircle className="mr-2 h-4 w-4" />Confirm paid</Button>
            ) : <Badge className="bg-amber-100 text-amber-800">Waiting for Finance or Cashier</Badge>}
          </div>
        ))}
        {(file.requiredPermits || []).filter((permit) => permit.invoiceUrl && permit.paidAt).map((permit) => (
          <div key={permit.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-green-200 bg-green-50 p-3">
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle className="h-4 w-4 shrink-0 text-green-700" />
              <span className="text-sm font-medium">{permit.name} invoice</span>
              <a href={permit.invoiceUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">View invoice</a>
            </div>
            <Badge className="bg-green-100 text-green-700">Payment confirmed</Badge>
          </div>
        ))}
        {!unpaidPermitInvoices.length && !hasLegacyInvoice && <p className="text-sm text-slate-600">All permit invoice payments have been acknowledged.</p>}
      </CardContent>
    </Card>
  );
}
