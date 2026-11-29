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
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import { hasPermitWorkflow, permitsAlreadyCompleted, permitsReadyToProceed } from '@/utils/permitWorkflow';
import type { ShipmentChargePaymentFlow, ShipmentFile, ShipmentPermitRequirement } from '@/types';
import { toast } from 'sonner';
import { PaymentSourceField } from '@/components/PaymentSourceField';
import { recordTreasuryEntry } from '@/store/treasuryStore';
import type { FundingSource } from '@/types';

interface PermitPaymentPanelProps {
  file: ShipmentFile;
}

export function PermitPaymentPanel({ file }: PermitPaymentPanelProps) {
  const { user } = useAuthStore();
  const { updateFileStatus, addDocument } = useFileStore();
  const { uploadDocument, getDocuments, updateDocument } = useDocumentStore();
  const { addNotification } = useNotificationStore();
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});
  const [paymentSources, setPaymentSources] = useState<Record<string, FundingSource | ''>>({});
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const [permitFiles, setPermitFiles] = useState<Record<string, File | null>>({});
  const canFinance = user?.role === 'finance_manager';
  const canCashier = user?.role === 'cashier';
  const permits = (file.requiredPermits || []).filter((permit) => !!permit.invoiceUrl);
  const hasLegacyInvoice = !!file.permitInvoiceUrl && !permits.length;
  const permitRequirements = file.requiredPermits || [];
  if (!permits.length && !hasLegacyInvoice && !permitRequirements.length) return null;
  const paymentConfirmed = (permit: ShipmentPermitRequirement) => !!permit.paidAt || permit.paymentFlow?.status === 'PAID';
  const permitUploadAllowed = (permit: ShipmentPermitRequirement) => permit.permitAvailable === true ||
    (permit.permitAvailable === false && !!permit.invoiceUrl && paymentConfirmed(permit));

  const notifyRole = (role: 'finance_manager' | 'cashier', title: string, message: string) => {
    getManagedUsersSnapshot().filter((candidate) => candidate.role === role && candidate.isActive).forEach((recipient) => addNotification({
      userId: recipient.id, title, message, type: 'info', fileId: file.id, link: `/files/${file.id}`,
    }));
  };

  const notifyPermitsClerk = (message: string) => {
    const assignedId = file.assignedPermitsClerkId;
    const recipients = assignedId
      ? getManagedUsersSnapshot().filter((candidate) => candidate.id === assignedId && candidate.isActive)
      : getManagedUsersSnapshot().filter((candidate) => candidate.role === 'permits_clerk' && candidate.isActive);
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

  const uploadIssuedPermit = async (permit: ShipmentPermitRequirement) => {
    if (!user || user.role !== 'permits_clerk') return;
    const permitFile = permitFiles[permit.id];
    if (!permitFile) return toast.error(`Select the ${permit.name} permit PDF first`);
    if (!permitUploadAllowed(permit)) return toast.error('Payment must be confirmed before uploading this permit');
    if (permitFile.type !== 'application/pdf' && !permitFile.name.toLowerCase().endsWith('.pdf')) return toast.error('Please upload the issued permit as a PDF file');
    try {
      const safeName = `${permit.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Permit'}.pdf`;
      const namedPdf = new File([permitFile], safeName, { type: 'application/pdf' });
      const document = await uploadDocument({
        file: namedPdf,
        category: 'shipment',
        subCategory: permit.name,
        description: `Issued ${permit.name} permit for file ${file.fileNumber}`,
        tags: [file.fileNumber, 'permit', permit.name],
        relatedFileId: file.id,
        visibility: 'public',
      }, user.id);
      addDocument(file.id, {
        id: document.id,
        fileId: file.id,
        documentType: 'other',
        documentName: document.originalName,
        fileUrl: document.fileUrl,
        uploadedBy: user.id,
        uploadedAt: new Date(),
      });
      const requiredPermits: ShipmentPermitRequirement[] = permitRequirements.map((item) => item.id === permit.id
        ? { ...item, permitAvailable: item.permitAvailable ?? true, permitUrl: document.fileUrl, permitDocumentId: document.id, permitApprovedAt: undefined, permitApprovedBy: undefined }
        : item);
      updateFileStatus(file.id, file.status, user.id, { requiredPermits });
      setPermitFiles((current) => ({ ...current, [permit.id]: null }));
      toast.success(paymentConfirmed(permit) ? `${permit.name} permit uploaded. Its upload is optional for Proceed.` : `${permit.name} permit uploaded. Approve it to enable Proceed.`);
    } catch {
      toast.error('Could not save the permit. Please try again.');
    }
  };

  const approveIssuedPermit = (permit: ShipmentPermitRequirement) => {
    if (!user || user.role !== 'permits_clerk') return;
    if (!permit.permitUrl) return toast.error('Upload the permit document before approving it');
    if (permit.permitAvailable === false && (!permit.invoiceUrl || !paymentConfirmed(permit))) return toast.error('Payment must be confirmed before approving this permit');
    const linkedDocument = (permit.permitDocumentId && getDocuments().find((document) => document.id === permit.permitDocumentId))
      || getDocuments().find((document) => document.relatedFileId === file.id && document.originalName === `${permit.name}.pdf`);
    if (linkedDocument) updateDocument(linkedDocument.id, { visibility: 'public', allowedRoles: ['administrator', 'documentation_officer', 'declaration_manager', 'declarant', 'permits_clerk', 'operations_manager', 'operation_clerk', 'finance_manager', 'cashier', 'coo', 'commercial_manager', 'managing_director'] });
    const requiredPermits: ShipmentPermitRequirement[] = permitRequirements.map((item) => item.id === permit.id
      ? { ...item, permitApprovedAt: new Date(), permitApprovedBy: user.id }
      : item);
    updateFileStatus(file.id, file.status, user.id, { requiredPermits, assignedPermitsClerkId: user.id });
    toast.success(`${permit.name} approved.`);
  };

  const proceedPermits = () => {
    if (!user || user.role !== 'permits_clerk' || !permitsReadyToProceed(file) || permitsAlreadyCompleted(file)) return;
    updateFileStatus(file.id, 'PERMITS_DONE', user.id, { permitsDoneAt: new Date(), assignedPermitsClerkId: user.id });
    const recipients = new Set([
      file.assignedOperationClerkId,
      ...getManagedUsersSnapshot().filter((candidate) => candidate.isActive && candidate.role === 'operations_manager').map((candidate) => candidate.id),
    ].filter((id): id is string => !!id));
    recipients.forEach((userId) => addNotification({ userId, title: 'Permits Complete · Operations can proceed', message: `Permits for file ${file.fileNumber} are complete. Continue the clearance procedures.`, type: 'success', fileId: file.id, link: `/files/${file.id}` }));
    toast.success('Permits Complete — file is ready for Operations');
  };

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
    const key = permitId || 'legacy';
    const source = paymentSources[key];
    const amount = Number(paymentAmounts[key]);
    if (action === 'paid' && !source) return toast.error('Select bank or cash before paying the permit');
    if (action === 'paid' && (!Number.isFinite(amount) || amount <= 0)) return toast.error('Enter the permit amount paid');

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
        ...(action === 'paid' ? { paymentSource: source as FundingSource, amount } : {}),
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
      if (action === 'paid') recordTreasuryEntry({ sourceKey: `permit:${file.id}:${key}`, source: source as FundingSource, direction: 'OUT', amount, description: `${permitName} permit · ${file.fileNumber}`, fileId: file.id, recordedBy: user.id });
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the permit payment');
    }
  };

  const renderInvoice = (permitId: string | undefined, name: string, invoiceUrl: string, flow?: ShipmentChargePaymentFlow, paidAt?: Date) => {
    const key = permitId || 'legacy';
    const permit = permitId ? permitRequirements.find((item) => item.id === permitId) : undefined;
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
        {permit && user?.role === 'permits_clerk' && (
          <div className="space-y-2 border-t pt-3">
            {permit.permitUrl && <a href={permit.permitUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">View uploaded {permit.name} permit</a>}
            {!permit.permitUrl && permitUploadAllowed(permit) && <><Label>Upload issued {permit.name} permit (PDF){paymentConfirmed(permit) ? ' — optional' : ''}</Label><input type="file" accept="application/pdf,.pdf" onChange={(event) => setPermitFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><Button size="sm" disabled={!permitFiles[key]} onClick={() => void uploadIssuedPermit(permit)}>Upload {permit.name} permit</Button></>}
            {permit.permitUrl && !permit.permitApprovedAt && <Button size="sm" onClick={() => approveIssuedPermit(permit)}>Approve {permit.name} for Operations</Button>}
            {permit.permitApprovedAt && <Badge className="bg-green-100 text-green-800">Approved for Operations</Badge>}
          </div>
        )}
        {financeCanDecide && <div className="space-y-2"><PaymentSourceField id={`${file.id}-${key}-finance-source`} value={paymentSources[key] || ''} onChange={(value) => setPaymentSources((current) => ({ ...current, [key]: value }))} /><Label>Amount paid (TZS) *</Label><input className="h-10 w-full rounded-md border border-slate-300 px-3" type="number" min="0" value={paymentAmounts[key] || ''} onChange={(event) => setPaymentAmounts((current) => ({ ...current, [key]: event.target.value }))} /><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void actOnPermit(permitId, 'queue')}>Queue for payments</Button><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => void actOnPermit(permitId, 'paid')}>Paid</Button><Button size="sm" onClick={() => void actOnPermit(permitId, 'cashier')}>Approved for cashier</Button></div></div>}
        {canCashier && status === 'OFFICE_ON_QUEUE' && <p className="text-sm text-amber-800">Visible to Cashier; payment is disabled until Finance Manager releases this request.</p>}
        {cashierCanPay && <div className="space-y-2"><PaymentSourceField id={`${file.id}-${key}-cashier-source`} value={paymentSources[key] || ''} onChange={(value) => setPaymentSources((current) => ({ ...current, [key]: value }))} /><Label>Amount paid (TZS) *</Label><input className="h-10 w-full rounded-md border border-slate-300 px-3" type="number" min="0" value={paymentAmounts[key] || ''} onChange={(event) => setPaymentAmounts((current) => ({ ...current, [key]: event.target.value }))} /><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => void actOnPermit(permitId, 'paid')}><CheckCircle className="mr-2 h-4 w-4" />Confirm payment done</Button></div>}
        {paid && paymentFlow.paymentSource && <p className="text-xs text-slate-600">TZS {(paymentFlow.amount || 0).toLocaleString()} paid from {paymentFlow.paymentSource.toLowerCase()}.</p>}
        {paid && !proofLinks.length && (canFinance || canCashier) && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><Button size="sm" variant="outline" disabled={!proofFiles[key]} onClick={() => void actOnPermit(permitId, 'proof')}>Attach proof of payment</Button></div>}
      </div>
    );
  };

  return (
    <Card className="border-blue-200">
      <CardHeader><CardTitle>Permit Payments &amp; Documents</CardTitle><CardDescription>Finance Manager can queue, pay, or release permit invoices to Cashier. The Permits Clerk can select Proceed after payment is confirmed for invoiced permits; uploading those permits is optional. Available permits still need upload and approval.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {permits.map((permit) => renderInvoice(permit.id, permit.name, permit.invoiceUrl!, permit.paymentFlow, permit.paidAt))}
        {hasLegacyInvoice && renderInvoice(undefined, 'Permit', file.permitInvoiceUrl!, file.permitPaymentFlow)}
        {user?.role === 'permits_clerk' && permitRequirements.filter((permit) => !permit.invoiceUrl).map((permit) => (
          <div key={permit.id} className="space-y-3 rounded-md border bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{permit.name} permit</span>{permit.permitApprovedAt ? <Badge className="bg-green-100 text-green-800">Approved for Operations</Badge> : permit.permitUrl ? <Badge className="bg-blue-100 text-blue-800">Uploaded · approval required</Badge> : <Badge variant="secondary">{permit.permitAvailable ? 'Available · upload required' : 'Awaiting payment or availability selection'}</Badge>}</div>
            {permit.permitUrl && <a href={permit.permitUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">View {permit.name} permit</a>}
            {!permit.permitUrl && permitUploadAllowed(permit) && <div className="space-y-2"><Label>Upload issued {permit.name} permit (PDF)</Label><input type="file" accept="application/pdf,.pdf" onChange={(event) => setPermitFiles((current) => ({ ...current, [permit.id]: event.target.files?.[0] || null }))} /><Button size="sm" disabled={!permitFiles[permit.id]} onClick={() => void uploadIssuedPermit(permit)}>Upload {permit.name} permit</Button></div>}
            {permit.permitUrl && !permit.permitApprovedAt && <Button size="sm" onClick={() => approveIssuedPermit(permit)}>Approve {permit.name} for Operations</Button>}
          </div>
        ))}
        {user?.role === 'permits_clerk' && hasPermitWorkflow(file) && !permitsAlreadyCompleted(file) && <Button onClick={proceedPermits} disabled={!permitsReadyToProceed(file)} className={permitsReadyToProceed(file) ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-slate-200 text-slate-500'}>Proceed</Button>}
      </CardContent>
    </Card>
  );
}
