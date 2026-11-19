import { useState } from 'react';
import { CheckCircle, FileText, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/store/authStore';
import { useDocumentStore } from '@/store/documentStore';
import { useFileStore } from '@/store/fileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { mockUsers } from '@/data/mockData';
import type { ShipmentChargePaymentFlow, ShipmentFile, ShipmentPermitRequirement } from '@/types';
import { toast } from 'sonner';

interface PermitPaymentPanelProps {
  file: ShipmentFile;
}

export function PermitPaymentPanel({ file }: PermitPaymentPanelProps) {
  const { user } = useAuthStore();
  const { updateFileStatus } = useFileStore();
  const { uploadDocument } = useDocumentStore();
  const { addNotification } = useNotificationStore();
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});
  const canFinance = user?.role === 'finance_manager';
  const canCashier = user?.role === 'cashier';
  const permits = (file.requiredPermits || []).filter((permit) => !!permit.invoiceUrl);
  const hasLegacyInvoice = !!file.permitInvoiceUrl && !permits.length;
  if (!permits.length && !hasLegacyInvoice) return null;

  const notifyRole = (role: 'finance_manager' | 'cashier', title: string, message: string) => {
    mockUsers.filter((candidate) => candidate.role === role && candidate.isActive).forEach((recipient) => addNotification({
      userId: recipient.id, title, message, type: 'info', fileId: file.id, link: `/files/${file.id}`,
    }));
  };

  const notifyPermitsClerk = (message: string) => {
    const assignedId = file.assignedPermitsClerkId;
    const recipients = assignedId
      ? mockUsers.filter((candidate) => candidate.id === assignedId && candidate.isActive)
      : mockUsers.filter((candidate) => candidate.role === 'permits_clerk' && candidate.isActive);
    recipients.forEach((recipient) => addNotification({
      userId: recipient.id, title: 'Permit payment update', message, type: 'success', fileId: file.id, link: `/files/${file.id}`,
    }));
  };

  const uploadProof = async (proof: File, permitName: string) => uploadDocument({
    file: proof,
    category: 'shipment',
    subCategory: 'permit_payment_proof',
    relatedFileId: file.id,
    description: `${permitName} permit payment proof for ${file.fileNumber}`,
    visibility: 'public',
  }, user!.id);

  const actOnPermit = async (permitId: string | undefined, action: 'queue' | 'paid' | 'cashier' | 'proof') => {
    if (!user || (!canFinance && !canCashier)) return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    const permitName = permit?.name || 'Permit';
    const currentFlow = (permitId ? permit?.paymentFlow : file.permitPaymentFlow) || {} as ShipmentChargePaymentFlow;
    const currentStatus = currentFlow.status || (permit?.paidAt || (!permitId && file.status === 'PERMIT_PAYMENTS_DONE') ? 'PAID' : 'OFFICE_PENDING_FINANCE');
    const canFinanceAct = canFinance && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(currentStatus);
    const canCashierPay = canCashier && currentStatus === 'OFFICE_READY_FOR_CASHIER';
    if ((action === 'queue' || action === 'cashier' || (action === 'paid' && canFinance)) && !canFinanceAct) return;
    if (action === 'paid' && canCashier && !canCashierPay) return;
    if (action === 'proof' && (currentStatus !== 'PAID' || !proofFiles[permitId || 'legacy'])) return;

    try {
      const proof = (action === 'paid' || action === 'proof') && proofFiles[permitId || 'legacy']
        ? await uploadProof(proofFiles[permitId || 'legacy']!, permitName)
        : undefined;
      const now = new Date();
      const nextStatus = action === 'queue' ? 'OFFICE_ON_QUEUE'
        : action === 'cashier' ? 'OFFICE_READY_FOR_CASHIER'
          : action === 'paid' ? 'PAID' : currentStatus;
      const nextFlow: ShipmentChargePaymentFlow = {
        ...currentFlow,
        status: nextStatus,
        ...(canFinance && (action === 'queue' || action === 'cashier' || action === 'paid') ? { financePriorityBy: user.id, financePriorityAt: now } : {}),
        ...(action === 'paid' && canFinance ? { financePaidBy: user.id, financePaidAt: now, ...(proof ? { financePaymentProofUrl: proof.fileUrl } : {}) } : {}),
        ...(action === 'paid' && canCashier ? { cashierPaidBy: user.id, cashierPaidAt: now, ...(proof ? { cashierPaymentProofUrl: proof.fileUrl } : {}) } : {}),
        ...(action === 'proof' ? canFinance ? { financePaymentProofUrl: proof!.fileUrl } : { cashierPaymentProofUrl: proof!.fileUrl } : {}),
      };
      const nextPermits: ShipmentPermitRequirement[] = (file.requiredPermits || []).map((item) => item.id === permitId
        ? { ...item, paymentFlow: nextFlow, ...(nextStatus === 'PAID' ? { paidAt: now, paidBy: user.id, ...(proof ? { paymentProofUrl: proof.fileUrl } : {}) } : {}) }
        : item);
      const nextInvoicePermits = nextPermits.filter((item) => !!item.invoiceUrl);
      const allPaid = nextInvoicePermits.length > 0 && nextInvoicePermits.every((item) => !!item.paidAt);
      const legacyFlow = permitId ? file.permitPaymentFlow : nextFlow;
      const nextFileStatus = !permitId && nextStatus === 'PAID'
        ? 'PERMIT_PAYMENTS_DONE'
        : permitId && allPaid && file.status === 'WAITING_FOR_PERMIT_PAYMENTS'
          ? 'PERMIT_PAYMENTS_DONE'
          : file.status;
      updateFileStatus(file.id, nextFileStatus, user.id, {
        ...(permitId ? { requiredPermits: nextPermits } : { permitPaymentFlow: legacyFlow }),
        ...(nextFileStatus === 'PERMIT_PAYMENTS_DONE' ? { permitPaymentsDoneAt: now } : {}),
        ...(!permitId && proof ? { permitPaymentProofUrl: proof.fileUrl } : {}),
      });

      if (action === 'paid' && canFinance) {
        notifyRole('cashier', 'Permit payment marked paid by Finance', `${permitName} permit invoice for ${file.fileNumber} was marked paid by Finance Manager.${proof ? ' Payment proof is attached.' : ''}`);
        notifyPermitsClerk(`${permitName} permit payment for ${file.fileNumber} was confirmed. You can continue the permit workflow.`);
      } else if (action === 'paid' && canCashier) {
        notifyRole('finance_manager', 'Cashier confirmed permit payment', `${permitName} permit invoice for ${file.fileNumber} was paid by Cashier.${proof ? ' Payment proof is attached.' : ''}`);
        notifyPermitsClerk(`${permitName} permit payment for ${file.fileNumber} was confirmed. You can continue the permit workflow.`);
      } else if (action === 'queue') {
        notifyRole('cashier', 'Permit payment queued', `${permitName} permit invoice for ${file.fileNumber} is queued. Finance Manager approval is required before Cashier can pay.`);
      } else if (action === 'cashier') {
        notifyRole('cashier', 'Permit payment approved for Cashier', `${permitName} permit invoice for ${file.fileNumber} is approved for Cashier payment.`);
      } else if (action === 'proof') {
        notifyRole(canFinance ? 'cashier' : 'finance_manager', 'Permit payment proof added', `${permitName} permit payment proof for ${file.fileNumber} was attached.`);
      }
      setProofFiles((current) => ({ ...current, [permitId || 'legacy']: null }));
      toast.success(action === 'queue' ? 'Permit payment queued' : action === 'cashier' ? 'Permit payment approved for Cashier' : action === 'proof' ? 'Payment proof attached' : 'Permit payment confirmed');
    } catch {
      toast.error('Could not save payment proof. Try a smaller file.');
    }
  };

  const renderInvoice = (permitId: string | undefined, name: string, invoiceUrl: string, flow?: ShipmentChargePaymentFlow, paidAt?: Date) => {
    const key = permitId || 'legacy';
    const paymentFlow = (flow || (permitId ? undefined : file.permitPaymentFlow) || {}) as ShipmentChargePaymentFlow;
    const status = paymentFlow.status || (paidAt || (!permitId && file.status === 'PERMIT_PAYMENTS_DONE') ? 'PAID' : 'OFFICE_PENDING_FINANCE');
    const paid = status === 'PAID' || !!paidAt;
    const financeCanDecide = canFinance && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(status);
    const cashierCanPay = canCashier && status === 'OFFICE_READY_FOR_CASHIER';
    const proofLinks = [
      paymentFlow.financePaymentProofUrl || (permitId ? file.requiredPermits?.find((item) => item.id === permitId)?.paymentProofUrl : file.permitPaymentProofUrl),
      paymentFlow.cashierPaymentProofUrl,
    ].filter((url): url is string => !!url);
    return (
      <div key={key} className={`space-y-3 rounded-md border p-3 ${paid ? 'border-green-200 bg-green-50' : status === 'OFFICE_ON_QUEUE' ? 'border-amber-200 bg-amber-50' : 'bg-white'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-blue-700" /><span className="text-sm font-medium">{name} invoice</span><a href={invoiceUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">View invoice</a></div>
          <Badge className={paid ? 'bg-green-100 text-green-800' : status === 'OFFICE_ON_QUEUE' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}>{paid ? 'PAID' : status === 'OFFICE_ON_QUEUE' ? 'QUEUED · FINANCE MANAGER ACTION REQUIRED' : status === 'OFFICE_READY_FOR_CASHIER' ? 'APPROVED FOR CASHIER' : 'PENDING FINANCE MANAGER'}</Badge>
        </div>
        {!!proofLinks.length && <div className="flex flex-wrap gap-2">{proofLinks.map((url, index) => <a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded border border-emerald-200 bg-white px-3 py-2 text-sm font-medium text-emerald-800"><Receipt className="h-4 w-4" />View {index === 0 ? 'payment proof' : 'additional proof'}</a>)}</div>}
        {financeCanDecide && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void actOnPermit(permitId, 'queue')}>Queue for payments</Button><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => void actOnPermit(permitId, 'paid')}>Paid</Button><Button size="sm" onClick={() => void actOnPermit(permitId, 'cashier')}>Approved for cashier</Button></div></div>}
        {canCashier && status === 'OFFICE_ON_QUEUE' && <p className="text-sm text-amber-800">Visible to Cashier; payment is disabled until Finance Manager releases this request.</p>}
        {cashierCanPay && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => void actOnPermit(permitId, 'paid')}><CheckCircle className="mr-2 h-4 w-4" />Confirm payment done</Button></div>}
        {paid && !proofLinks.length && (canFinance || canCashier) && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><Button size="sm" variant="outline" disabled={!proofFiles[key]} onClick={() => void actOnPermit(permitId, 'proof')}>Attach proof of payment</Button></div>}
      </div>
    );
  };

  return (
    <Card className="border-blue-200">
      <CardHeader><CardTitle>Permit Payment Queue</CardTitle><CardDescription>Finance Manager can queue, pay, or release each permit invoice to Cashier. Cashier can pay only after release.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {permits.map((permit) => renderInvoice(permit.id, permit.name, permit.invoiceUrl!, permit.paymentFlow, permit.paidAt))}
        {hasLegacyInvoice && renderInvoice(undefined, 'Permit', file.permitInvoiceUrl!, file.permitPaymentFlow)}
      </CardContent>
    </Card>
  );
}
