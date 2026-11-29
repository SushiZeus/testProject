import { useState } from 'react';
import { CheckCircle, FileText, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuthStore } from '@/store/authStore';
import { useDocumentStore } from '@/store/documentStore';
import { useFileStore } from '@/store/fileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import type { ShipmentChargePaymentFlow, ShipmentChargeType, ShipmentFile } from '@/types';
import { isDeclarationPaymentContact } from '@/utils/declarationPaymentAccess';
import { isDeliveryWorkflowFile } from '@/utils/delivery';
import { isSwissportChargesPaid } from '@/utils/shipmentStatus';
import { PaymentSourceField } from '@/components/PaymentSourceField';
import { recordTreasuryEntry } from '@/store/treasuryStore';
import { accountRequest } from '@/utils/accountApi';
import type { SharedClientPayment } from '@/store/fileStore';
import type { FundingSource } from '@/types';
import { toast } from 'sonner';

interface Props {
  file: ShipmentFile;
  chargeType: ShipmentChargeType;
  invoiceUrl?: string;
  amount?: number;
  currency?: string;
}

const metadata: Record<ShipmentChargeType, { title: string; flowKey: 'portChargesPayment' | 'swissportChargesPayment' | 'deliveryOrderChargesPayment' | 'deliveryOrderApplicationPayment'; paidKey: 'portChargesPaidAt' | 'swissportChargesPaidAt' | 'doChargesPaidAt' | 'doPaymentRequestPaidAt' }> = {
  PORT: { title: 'Port Charges', flowKey: 'portChargesPayment', paidKey: 'portChargesPaidAt' },
  SWISSPORT: { title: 'Swissport Charges', flowKey: 'swissportChargesPayment', paidKey: 'swissportChargesPaidAt' },
  DELIVERY_ORDER: { title: 'Delivery Order Charges', flowKey: 'deliveryOrderChargesPayment', paidKey: 'doChargesPaidAt' },
  DELIVERY_ORDER_APPLICATION: { title: 'Delivery Order Payment', flowKey: 'deliveryOrderApplicationPayment', paidKey: 'doPaymentRequestPaidAt' },
};

export function ShipmentChargePaymentPanel({ file, chargeType, invoiceUrl, amount, currency = 'TZS' }: Props) {
  const { user } = useAuthStore();
  const { updateFileStatus } = useFileStore();
  const { uploadDocument } = useDocumentStore();
  const { addNotification } = useNotificationStore();
  const [operationsComment, setOperationsComment] = useState('');
  const [cooComment, setCooComment] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [paymentSource, setPaymentSource] = useState<FundingSource | ''>('');
  const config = metadata[chargeType];
  const flow = (file[config.flowKey] || {}) as ShipmentChargePaymentFlow;
  const isPaid = chargeType === 'SWISSPORT' ? isSwissportChargesPaid(file) :
    flow.status === 'PAID' || !!file[config.paidKey] || !!flow.clientPaidAt || !!flow.financePaidAt || !!flow.cashierPaidAt;
  const isContactPerson = isDeclarationPaymentContact(user, file, flow.requestedBy);
  const canOperations = user?.role === 'operations_manager';
  const canCoo = user?.role === 'coo';
  const canFinance = user?.role === 'finance_manager';
  const canCashier = user?.role === 'cashier';
  const label = isPaid
    ? 'PAID'
    : flow.status === 'PENDING_CONTACT_PERSON'
      ? 'PENDING · CONTACT PERSON'
    : flow.status === 'OFFICE_PENDING_OPERATIONS'
      ? 'PENDING · OPERATIONS MANAGER'
      : flow.status === 'OFFICE_PENDING_COO'
        ? 'PENDING · COO'
        : flow.status === 'OFFICE_PENDING_FINANCE'
          ? 'PENDING · FINANCE MANAGER'
          : flow.status === 'OFFICE_ON_QUEUE'
            ? 'ON FINANCE QUEUE · FINANCE MANAGER'
            : flow.status === 'OFFICE_READY_FOR_CASHIER'
              ? 'PENDING · CASHIER'
              : flow.status === 'CLIENT_PAYMENT_PENDING'
                ? 'PENDING · CLIENT PAYMENT'
                : flow.status === 'REJECTED'
                  ? 'REQUEST REJECTED'
                  : 'PAYER NOT SELECTED';
  const pendingAction = isPaid ? '' : flow.status === 'PENDING_CONTACT_PERSON'
    ? 'Next action: Contact Person selects the payer'
    : flow.status === 'OFFICE_PENDING_OPERATIONS'
    ? 'Next approver: Operations Manager'
    : flow.status === 'OFFICE_PENDING_COO'
      ? 'Next approver: COO'
      : flow.status === 'OFFICE_PENDING_FINANCE'
        ? 'Next approver: Finance Manager'
        : flow.status === 'OFFICE_ON_QUEUE'
          ? (canCashier ? 'Queued for payments · Finance Manager must release or pay this request' : 'Pending action: Finance Manager payment decision')
          : flow.status === 'OFFICE_READY_FOR_CASHIER'
            ? 'Next approver: Cashier'
            : flow.status === 'CLIENT_PAYMENT_PENDING'
              ? 'Next action: Contact Person confirms payment with proof'
              : !flow.payer
                ? 'Next action: File Contact Person selects who will pay'
                : '';

  const save = (nextFlow: ShipmentChargePaymentFlow, paid = false) => {
    if (!user) return;
    const paidStatus = chargeType === 'PORT' ? 'PORT_CHARGES_PAID'
      : chargeType === 'SWISSPORT' ? 'SWISSPORT_CHARGES_PAID'
        : chargeType === 'DELIVERY_ORDER_APPLICATION' ? 'DELIVERY_ORDER_PAYMENTS_DONE'
          : file.status;
    const keepDeliveryStatus = !!file.operationsDoneAt || isDeliveryWorkflowFile(file);
    updateFileStatus(file.id, paid && !keepDeliveryStatus ? paidStatus as ShipmentFile['status'] : file.status, user.id, {
      [config.flowKey]: nextFlow,
      ...(paid ? { [config.paidKey]: new Date(), ...(chargeType === 'DELIVERY_ORDER' ? { doChargesPaid: true, doChargesPaidBy: user.id } : {}) } : {}),
      ...(paid && chargeType === 'DELIVERY_ORDER_APPLICATION' ? { doPaymentRequestStatus: 'PAID', doPaymentRequestPaidAt: new Date(), deliveryOrderPaymentsDoneAt: new Date() } : {}),
    });
  };

  const notifyRole = (role: 'finance_manager' | 'cashier' | 'operations_manager' | 'coo', title: string, message: string) => {
    getManagedUsersSnapshot().filter((candidate) => candidate.role === role && candidate.isActive).forEach((recipient) => addNotification({
      userId: recipient.id, title, message, type: 'info', fileId: file.id, link: `/files/${file.id}`,
    }));
  };

  const uploadPaymentProof = async (proof: File) => uploadDocument({
    file: proof,
    category: 'shipment',
    subCategory: `${chargeType.toLowerCase()}_office_payment_proof`,
    relatedFileId: file.id,
    description: `${config.title} office payment proof for ${file.fileNumber}`,
    visibility: 'public',
  }, user!.id);

  const confirmClientPayment = async () => {
    if (!user || !isContactPerson || isPaid) return;
    if (!proofFile) {
      toast.error('Attach a payment proof document or photo before marking this charge paid');
      return;
    }
    if (proofFile.size > 10_000_000) return toast.error('Payment proof must be under 10 MB');
    try {
      const proofDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read payment proof'));
        reader.readAsDataURL(proofFile);
      });
      const { payment } = await accountRequest<{ payment: SharedClientPayment }>('client-charge-payments', {
        fileId: file.id, fileNumber: file.fileNumber, clientId: file.clientId,
        contactPersonId: file.contactPersonId || user.id,
        chargeType, amount, proofName: proofFile.name, proofDataUrl,
      });
      const nextFlow = { ...flow, payer: 'CLIENT' as const, status: 'PAID' as const, clientPaymentProofUrl: payment.proofUrl, clientPaidAt: new Date(payment.paid_at) };
      save(nextFlow, true);
      setProofFile(null);
      toast.success(`${config.title} marked paid; proof is available on the file`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the payment proof.');
    }
  };

  const managerDecision = (approve: boolean, stage: 'operations' | 'coo') => {
    if (!user) return;
    const comment = stage === 'operations' ? operationsComment.trim() : cooComment.trim();
    if (!comment) {
      toast.error('Add a description before approving or rejecting');
      return;
    }
    if (stage === 'operations') {
      save({ ...flow, operationsComment: comment, operationsReviewedBy: user.id, operationsReviewedAt: new Date(), status: approve ? 'OFFICE_PENDING_COO' : 'REJECTED' });
      if (approve) notifyRole('coo', `${config.title} COO Review Required`, `Operations approved office payment for ${config.title} on file ${file.fileNumber}.`);
      else if (file.contactPersonId) addNotification({ userId: file.contactPersonId, title: `${config.title} Request Rejected`, message: `Operations Manager rejected the office payment request for file ${file.fileNumber}: ${comment}`, type: 'warning', fileId: file.id, link: `/files/${file.id}` });
      setOperationsComment('');
    } else {
      save({ ...flow, cooComment: comment, cooReviewedBy: user.id, cooReviewedAt: new Date(), status: approve ? 'OFFICE_PENDING_FINANCE' : 'REJECTED' });
      if (approve) notifyRole('finance_manager', `${config.title} Payment Required`, `COO approved office payment for ${config.title} on file ${file.fileNumber}. Finance should process payment.`);
      else if (file.contactPersonId) addNotification({ userId: file.contactPersonId, title: `${config.title} Request Rejected`, message: `COO rejected the office payment request for file ${file.fileNumber}: ${comment}`, type: 'warning', fileId: file.id, link: `/files/${file.id}` });
      setCooComment('');
    }
    toast.success(approve ? 'Charge request approved' : 'Charge request rejected');
  };

  const financeSetsPriority = async (action: 'queue' | 'paid' | 'cashier') => {
    if (!user) return;
    if (action === 'paid' && !paymentSource) return toast.error('Select bank or cash before marking the charge paid');
    try {
      const paidAt = action === 'paid' ? new Date() : undefined;
      const proof = action === 'paid' && proofFile ? await uploadPaymentProof(proofFile) : undefined;
      const nextFlow: ShipmentChargePaymentFlow = {
        ...flow,
        ...(action === 'paid' ? { paymentSource: paymentSource as FundingSource } : {}),
        status: action === 'queue' ? 'OFFICE_ON_QUEUE' : action === 'cashier' ? 'OFFICE_READY_FOR_CASHIER' : 'PAID',
        financePriorityBy: user.id,
        financePriorityAt: new Date(),
        ...(action === 'paid' ? { financePaidBy: user.id, financePaidAt: paidAt, ...(proof ? { financePaymentProofUrl: proof.fileUrl } : {}) } : {}),
      };
      if (action === 'paid') recordTreasuryEntry({ sourceKey: `charge:${file.id}:${chargeType}`, source: paymentSource as FundingSource, direction: 'OUT', amount: amount || 0, description: `${config.title} · ${file.fileNumber}`, fileId: file.id, recordedBy: user.id });
      save(nextFlow, action === 'paid');
      setProofFile(null);
      const message = action === 'queue'
        ? `${config.title} for file ${file.fileNumber} is queued. Finance Manager approval is required before Cashier can pay.`
        : action === 'cashier'
          ? `${config.title} for file ${file.fileNumber} is approved for Cashier payment.`
          : `${config.title} for file ${file.fileNumber} was marked paid by Finance Manager.${proof ? ' Payment proof is attached.' : ''}`;
      notifyRole('cashier', action === 'queue' ? 'Payment queued for review' : action === 'cashier' ? 'Payment approved for Cashier' : 'Payment marked paid by Finance', message);
      toast.success(action === 'queue' ? `${config.title} queued for payments` : action === 'cashier' ? `${config.title} approved for Cashier` : `${config.title} marked paid`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the payment');
    }
  };

  const cashierPays = async () => {
    if (!user || !canCashier || flow.status !== 'OFFICE_READY_FOR_CASHIER') return;
    if (!paymentSource) return toast.error('Select bank or cash before confirming payment');
    try {
      const now = new Date();
      const proof = proofFile ? await uploadPaymentProof(proofFile) : undefined;
      recordTreasuryEntry({ sourceKey: `charge:${file.id}:${chargeType}`, source: paymentSource, direction: 'OUT', amount: amount || 0, description: `${config.title} · ${file.fileNumber}`, fileId: file.id, recordedBy: user.id });
      save({ ...flow, status: 'PAID', paymentSource, cashierPaidBy: user.id, cashierPaidAt: now, ...(proof ? { cashierPaymentProofUrl: proof.fileUrl } : {}) }, true);
      setProofFile(null);
      notifyRole('finance_manager', 'Cashier confirmed payment', `${config.title} for file ${file.fileNumber} has been paid by Cashier.${proof ? ' Payment proof is attached.' : ''}`);
      toast.success(`${config.title} payment confirmed by Cashier`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the payment');
    }
  };

  const attachPaymentProof = async () => {
    if (!user || !proofFile || !isPaid || (!canFinance && !canCashier)) return;
    try {
      const proof = await uploadPaymentProof(proofFile);
      const nextFlow = { ...flow, status: 'PAID' as const, ...(canFinance ? { financePaymentProofUrl: proof.fileUrl } : { cashierPaymentProofUrl: proof.fileUrl }) };
      save(nextFlow);
      setProofFile(null);
      notifyRole(canFinance ? 'cashier' : 'finance_manager', 'Payment proof added', `${config.title} proof of payment for file ${file.fileNumber} was attached.`);
      toast.success('Payment proof attached');
    } catch {
      toast.error('Could not save payment proof. Try a smaller file.');
    }
  };

  return (
    <div className="mt-3 rounded-md border bg-slate-50 p-3 space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{config.title}{amount != null ? ` · ${currency} ${amount.toLocaleString()}` : ''}</div>
        <Badge className={isPaid ? 'bg-green-100 text-green-800' : flow.status === 'OFFICE_ON_QUEUE' ? 'bg-amber-100 text-amber-800' : flow.status === 'OFFICE_READY_FOR_CASHIER' ? 'bg-blue-100 text-blue-800' : ''}>{label}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white p-3" aria-label="Charge documents">
        {invoiceUrl ? (
          <a
            href={invoiceUrl}
            download={`${file.fileNumber}-${chargeType.toLowerCase()}-invoice`}
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 font-medium text-blue-800 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <FileText className="h-4 w-4 shrink-0" />
            View charge attachment
          </a>
        ) : (
          <span className="text-slate-500">No charge attachment provided.</span>
        )}
        {flow.clientPaymentProofUrl && (
          <a
            href={flow.clientPaymentProofUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 font-medium text-emerald-800 shadow-sm transition-colors hover:border-emerald-300 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Receipt className="h-4 w-4 shrink-0" />
            View client payment proof
          </a>
        )}
        {flow.financePaymentProofUrl && <a href={flow.financePaymentProofUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 font-medium text-emerald-800 shadow-sm"><Receipt className="h-4 w-4" />Finance payment proof</a>}
        {flow.cashierPaymentProofUrl && <a href={flow.cashierPaymentProofUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 font-medium text-emerald-800 shadow-sm"><Receipt className="h-4 w-4" />Cashier payment proof</a>}
      </div>
      {pendingAction && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900" role="status">
          <span className="font-semibold">{pendingAction}</span>
        </div>
      )}

      {!isPaid && (!flow.payer || flow.status === 'REJECTED') && isContactPerson && (
        <fieldset className="space-y-2">
          <legend className="font-medium">Who will pay this charge?</legend>
          <label className="flex items-center gap-2"><input type="radio" name={`${file.id}-${chargeType}`} checked={flow.payer === 'CLIENT'} onChange={() => save({ ...flow, payer: 'CLIENT', status: 'CLIENT_PAYMENT_PENDING' })} /> Client pays</label>
          <label className="flex items-center gap-2"><input type="radio" name={`${file.id}-${chargeType}`} checked={flow.payer === 'OFFICE'} onChange={() => {
            save({ ...flow, payer: 'OFFICE', status: 'OFFICE_PENDING_OPERATIONS' });
            notifyRole('operations_manager', `${config.title} Approval Required`, `Office payment requested for ${config.title} on file ${file.fileNumber}. Review the file and record a decision.`);
          }} /> Office pays</label>
        </fieldset>
      )}
      {!isPaid && flow.status === 'PENDING_CONTACT_PERSON' && !isContactPerson && <p className="text-slate-600">Waiting for the file contact person to select who pays.</p>}

      {flow.payer === 'CLIENT' && !isPaid && isContactPerson && (
        <div className="space-y-2">
          <Label>Payment proof (required: PDF, document, or photo)</Label>
          <input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" onChange={(event) => setProofFile(event.target.files?.[0] || null)} />
          <p className="text-xs text-slate-600">Selecting a proof file does not confirm payment. Select Mark Paid after the proof is attached.</p>
          <Button size="sm" disabled={!proofFile} onClick={confirmClientPayment}><CheckCircle className="mr-2 h-4 w-4" />Mark {config.title} PAID</Button>
        </div>
      )}

      {!isPaid && flow.payer === 'OFFICE' && flow.status === 'OFFICE_PENDING_OPERATIONS' && canOperations && (
        <div className="space-y-2"><Label>Operations Manager description</Label><Textarea value={operationsComment} onChange={(event) => setOperationsComment(event.target.value)} placeholder="Describe the approval or rejection" /><div className="flex gap-2"><Button size="sm" onClick={() => managerDecision(true, 'operations')}>Approve</Button><Button size="sm" variant="destructive" onClick={() => managerDecision(false, 'operations')}>Reject</Button></div></div>
      )}
      {flow.operationsComment && <p className="text-slate-600">Operations Manager: {flow.operationsComment}</p>}
      {!isPaid && flow.payer === 'OFFICE' && flow.status === 'OFFICE_PENDING_COO' && canCoo && (
        <div className="space-y-2"><Label>COO description</Label><Textarea value={cooComment} onChange={(event) => setCooComment(event.target.value)} placeholder="Describe the approval or rejection" /><div className="flex gap-2"><Button size="sm" onClick={() => managerDecision(true, 'coo')}>Approve</Button><Button size="sm" variant="destructive" onClick={() => managerDecision(false, 'coo')}>Reject</Button></div></div>
      )}
      {flow.cooComment && <p className="text-slate-600">COO: {flow.cooComment}</p>}
      {!isPaid && flow.payer === 'OFFICE' && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(flow.status || '') && canFinance && <div className="space-y-2"><PaymentSourceField id={`${file.id}-${chargeType}-finance-source`} value={paymentSource} onChange={setPaymentSource} /><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => financeSetsPriority('queue')}>Queue for payments</Button><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => financeSetsPriority('paid')}>Paid</Button><Button size="sm" onClick={() => financeSetsPriority('cashier')}>Approved for cashier</Button></div></div>}
      {!isPaid && flow.payer === 'OFFICE' && flow.status === 'OFFICE_ON_QUEUE' && canCashier && <p className="text-amber-800">Queued for payments. Only Finance Manager can release this request or mark it paid.</p>}
      {!isPaid && flow.payer === 'OFFICE' && flow.status === 'OFFICE_READY_FOR_CASHIER' && canCashier && <div className="space-y-2"><PaymentSourceField id={`${file.id}-${chargeType}-cashier-source`} value={paymentSource} onChange={setPaymentSource} /><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={cashierPays}><CheckCircle className="mr-2 h-4 w-4" />Confirm payment done</Button></div>}
      {isPaid && ((canFinance && !flow.financePaymentProofUrl) || (canCashier && !flow.cashierPaymentProofUrl)) && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><Button size="sm" variant="outline" disabled={!proofFile} onClick={attachPaymentProof}>Attach proof of payment</Button></div>}
      {flow.status === 'REJECTED' && <p className="text-red-700">Rejected{flow.operationsComment ? ` by Operations Manager: ${flow.operationsComment}` : flow.cooComment ? ` by COO: ${flow.cooComment}` : ''}</p>}
      {isPaid && <p className="text-green-700">Payment confirmed{flow.financePaidAt ? ' by Finance' : flow.clientPaidAt ? ' by client contact' : ''}.</p>}
      {isPaid && flow.paymentSource && <p className="text-xs text-slate-600">Paid from {flow.paymentSource.toLowerCase()}.</p>}
      {flow.status === 'OFFICE_PENDING_OPERATIONS' && !canOperations && <p className="text-slate-600">Waiting for Operations Manager review.</p>}
      {flow.status === 'OFFICE_PENDING_COO' && !canCoo && <p className="text-slate-600">Waiting for COO review.</p>}
      {flow.status === 'OFFICE_PENDING_FINANCE' && !canFinance && <p className="text-slate-600">Waiting for Finance Manager to prioritize payment.</p>}
      {flow.status === 'OFFICE_ON_QUEUE' && !canCashier && <p className="text-slate-600">Queued by Finance Manager{flow.financePriorityAt ? ` on ${new Date(flow.financePriorityAt).toLocaleString()}` : ''}. Awaiting Finance Manager release.</p>}
      {flow.status === 'OFFICE_READY_FOR_CASHIER' && !canCashier && <p className="text-slate-600">Finance Manager prioritized this request. Waiting for Cashier payment confirmation.</p>}
    </div>
  );
}
