import { useState } from 'react';
import { CheckCircle, FileText, Receipt, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuthStore } from '@/store/authStore';
import { useDocumentStore } from '@/store/documentStore';
import { applySharedDeclarationPayments, publishSharedDeclarationPayment, useFileStore } from '@/store/fileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import type { DeclarationPaymentFlow, ShipmentFile, UserRole } from '@/types';
import { getDeclarationPaymentContactIds, isDeclarationPaymentContact } from '@/utils/declarationPaymentAccess';
import { isDeclarationClientPaymentAwaitingConfirmation } from '@/utils/shipmentStatus';
import { toast } from 'sonner';
import { PaymentSourceField } from '@/components/PaymentSourceField';
import { recordTreasuryEntry } from '@/store/treasuryStore';
import type { FundingSource } from '@/types';

interface Props {
  file: ShipmentFile;
  kind: 'TAX' | 'WHARFAGE';
}

export function DeclarationPaymentPanel({ file, kind }: Props) {
  const { user } = useAuthStore();
  const { updateFileStatus } = useFileStore();
  const { uploadDocument } = useDocumentStore();
  const { addNotification } = useNotificationStore();
  const [comment, setComment] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [paymentSource, setPaymentSource] = useState<FundingSource | ''>('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [payerChoice, setPayerChoice] = useState<'CLIENT' | 'OFFICE' | ''>('');
  const isTax = kind === 'TAX';
  const title = isTax ? 'Tax' : 'Wharfage';
  const flowKey = isTax ? 'taxPaymentFlow' : 'wharfagePaymentFlow';
  const paidKey = isTax ? 'taxPaymentConfirmed' : 'wharfagePaymentConfirmed';
  const paidAtKey = isTax ? 'taxPaymentConfirmedAt' : 'wharfagePaymentConfirmedAt';
  const flow = (file[flowKey] || {}) as DeclarationPaymentFlow;
  const isWorkOwner = !!user && user.role === 'declarant' && (
    file.declarationWorkStartedBy
      ? file.declarationWorkStartedBy === user.id
      : !file.assignedDeclarantId || file.assignedDeclarantId === user.id
  );
  const canConfirmClientPayment = !!user && (
    user.role === 'declaration_manager' ||
    user.role === 'declarant' && (
      flow.requestedBy === user.id ||
      file.assignedDeclarantId === user.id ||
      file.declarationWorkStartedBy === user.id
    )
  );
  // Some older/imported files have the contact stored only as an embedded user,
  // while newly assigned files use contactPersonId. If no contact is assigned,
  // match the notification fallback and allow a signed-in contact to respond.
  const isContact = isDeclarationPaymentContact(user, file, flow.requestedBy);
  const status = isDeclarationClientPaymentAwaitingConfirmation(flow) ? 'CLIENT_PROOF_SUBMITTED' : flow.status;

  const notifyRole = (role: UserRole, message: string, type: 'info' | 'success' | 'warning' = 'info') => {
    const users = getManagedUsersSnapshot().filter((candidate) => candidate.role === role && candidate.isActive);
    users.forEach((candidate) => addNotification({
      userId: candidate.id,
      title: `${title} payment ${type === 'warning' ? 'needs action' : 'update'}`,
      message,
      type,
      fileId: file.id,
      link: `/files/${file.id}`,
    }));
  };

  const notifyContact = (message: string, type: 'info' | 'warning' = 'info', requestedBy = flow.requestedBy) => {
    const contactIds = getDeclarationPaymentContactIds(file, requestedBy);
    if (!contactIds.length) return notifyRole('contact_person', message, type);
    contactIds.forEach((userId) => addNotification({
      userId,
      title: `${title} payment update`,
      message,
      type,
      fileId: file.id,
      link: `/files/${file.id}`,
    }));
  };

  const notifyDeclarationConfirmers = (message: string) => {
    const users = getManagedUsersSnapshot();
    const declarantIds = new Set([flow.requestedBy, file.assignedDeclarantId, file.declarationWorkStartedBy].filter((id): id is string => !!id));
    users.filter((candidate) => candidate.isActive && candidate.role === 'declarant' && declarantIds.has(candidate.id)).forEach((candidate) => addNotification({
      userId: candidate.id,
      title: `${title} payment confirmation required`,
      message,
      type: 'warning',
      fileId: file.id,
      link: `/files/${file.id}`,
    }));
    notifyRole('declaration_manager', message, 'warning');
  };

  const saveFlow = (
    nextFlow: DeclarationPaymentFlow,
    nextStatus: ShipmentFile['status'] = file.status,
    extra: Partial<ShipmentFile> = {},
  ) => {
    if (!user) return;
    updateFileStatus(file.id, nextStatus, user.id, { [flowKey]: nextFlow, ...extra });
  };

  const submitRequest = () => {
    if (!user || !isWorkOwner) return;
    const requestedAt = new Date();
    const nextFlow: DeclarationPaymentFlow = { requestedBy: user.id, requestedAt, status: 'PENDING_CONTACT_PERSON' };
    saveFlow(nextFlow, isTax ? 'WAITING_FOR_TAX_PAYMENT' : 'WAITING_FOR_WHARFAGE_PAYMENT', {
      declarationWorkStartedBy: user.id,
      declarationWorkStartedAt: file.declarationWorkStartedAt || requestedAt,
    });
    notifyContact(`The Declaration Clerk has submitted the ${title.toLowerCase()} payment request for file ${file.fileNumber}. Select whether the client or office will pay.`, 'warning', user.id);
    toast.success(`${title} payment request sent to the contact person`);
  };

  const managerDecision = (approve: boolean) => {
    if (!user || user.role !== 'declaration_manager') return;
    const note = comment.trim();
    if (!note) return toast.error('Add a comment before deciding');
    const nextFlow: DeclarationPaymentFlow = {
      ...flow,
      status: approve ? (flow.payer === 'CLIENT' ? 'CLIENT_PAYMENT_PENDING' : 'OFFICE_PENDING_COO') : 'REJECTED',
      declarationManagerComment: note,
      declarationManagerReviewedBy: user.id,
      declarationManagerReviewedAt: new Date(),
      rejectedByRole: approve ? undefined : user.role,
    };
    saveFlow(nextFlow);
    if (approve && flow.payer === 'CLIENT') notifyContact(`The ${title.toLowerCase()} request was approved. Once the client pays, report ${title.toUpperCase()} PAID; proof is optional.`, 'info');
    else if (approve) notifyRole('coo', `Declaration Manager approved the office ${title.toLowerCase()} payment request for file ${file.fileNumber}. Please review it.`, 'warning');
    else if (flow.requestedBy) addNotification({ userId: flow.requestedBy, title: `${title} payment request rejected`, message: `Declaration Manager rejected file ${file.fileNumber}: ${note}`, type: 'warning', fileId: file.id, link: `/files/${file.id}` });
    setComment('');
    toast.success(approve ? flow.payer === 'CLIENT' ? 'Approved; returned to the contact person' : 'Approved; sent to the COO' : 'Payment request rejected');
  };

  const selectPayer = () => {
    if (!user || !isContact || !payerChoice) return;
    const nextFlow: DeclarationPaymentFlow = {
      ...flow,
      payer: payerChoice,
      status: payerChoice === 'CLIENT' ? 'CLIENT_PAYMENT_PENDING' : 'PENDING_DECLARATION_MANAGER',
    };
    saveFlow(nextFlow);
    if (payerChoice === 'OFFICE') {
      notifyRole('declaration_manager', `The contact person selected office payment for ${title.toLowerCase()} on file ${file.fileNumber}. Review and approve or reject the request.`, 'warning');
      toast.success('Office payer selection sent to the Declaration Manager');
    } else {
      if (flow.requestedBy) addNotification({ userId: flow.requestedBy, title: `${title} payer selected`, message: `The contact person selected client payment for ${file.fileNumber}. Once paid, the contact person can report ${title.toUpperCase()} PAID; proof is optional.`, type: 'info', fileId: file.id, link: '/declaration' });
      toast.success('Client selected as payer. Confirm paid when the client payment is received.');
    }
  };

  const reportClientPayment = async () => {
    if (!user || !isContact || status !== 'CLIENT_PAYMENT_PENDING') return;
    try {
      let clientPaymentProofUrl = flow.clientPaymentProofUrl;
      if (proofFile) {
        const document = await uploadDocument({
          file: proofFile,
          category: 'shipment',
          subCategory: `${kind.toLowerCase()}_payment_proof`,
          relatedFileId: file.id,
          description: `${title} payment proof for ${file.fileNumber}`,
          visibility: 'public',
        }, user.id);
        clientPaymentProofUrl = document.fileUrl;
      }
      // Keep the shipment's primary status in sync with the payment workflow.
      // Otherwise modules that read file.status continue to show WAITING_FOR_TAX_PAYMENT
      // even though the contact person has reported the payment.
      const clientPaidAt = new Date();
      if (isTax) {
        if (!file.clientId) throw new Error('This shipment has no linked client record, so the confirmation cannot be shared.');
        const { payment } = await publishSharedDeclarationPayment({
          action: 'REPORT_PAID',
          fileId: file.id,
          fileNumber: file.fileNumber,
          clientId: file.clientId,
          contactPersonId: user.id,
          chargeType: 'TAX',
          requestedBy: flow.requestedBy,
          assignedDeclarantId: file.assignedDeclarantId,
          declarationWorkStartedBy: file.declarationWorkStartedBy,
          ...(clientPaymentProofUrl?.startsWith('data:') ? { proofDataUrl: clientPaymentProofUrl, proofName: proofFile?.name } : {}),
        });
        applySharedDeclarationPayments([payment]);
      } else {
        saveFlow({ ...flow, status: 'CLIENT_PROOF_SUBMITTED', clientPaymentProofUrl, clientPaidAt }, 'WAITING_FOR_DECLARANT_CONFIRMATION');
      }
      notifyDeclarationConfirmers(`The contact person reported client ${title.toLowerCase()} payment for ${file.fileNumber}.${clientPaymentProofUrl ? ' Proof is attached.' : ''} Confirm whether the payment is reflected.`);
      setProofFile(null);
      toast.success(`${title} payment reported. It is waiting for declaration confirmation.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not share the tax payment confirmation. Try again.');
    }
  };

  const decision = (approve: boolean) => {
    if (!user) return;
    const note = comment.trim();
    if (!note) return toast.error('Add a comment before deciding');
    const nextFlow: DeclarationPaymentFlow = { ...flow, status: approve ? 'OFFICE_PENDING_FINANCE' : 'REJECTED', cooComment: note, cooReviewedBy: user.id, cooReviewedAt: new Date(), rejectedByRole: approve ? undefined : user.role };
    saveFlow(nextFlow);
    if (approve) notifyRole('finance_manager', `COO approved office payment for ${title.toLowerCase()} on file ${file.fileNumber}. Choose whether to queue, pay, or approve for Cashier.`, 'warning');
    else if (flow.requestedBy) addNotification({ userId: flow.requestedBy, title: `${title} payment request rejected`, message: `COO rejected file ${file.fileNumber}: ${note}`, type: 'warning', fileId: file.id, link: `/files/${file.id}` });
    setComment('');
    toast.success(approve ? 'Approved; sent to Finance Manager' : 'Payment request rejected');
  };

  const markPaid = async (method: 'client' | 'finance' | 'cashier', proofUrl?: string) => {
    if (!user) return;
    if (method === 'client' && isTax) {
      if (!file.clientId || !(file.contactPersonId || file.contactPerson?.id)) {
        toast.error('This shipment is missing its client or contact assignment, so tax confirmation cannot be shared.');
        return;
      }
      try {
        const { payment } = await publishSharedDeclarationPayment({
          action: 'CONFIRM_TAX',
          fileId: file.id,
          fileNumber: file.fileNumber,
          clientId: file.clientId,
          contactPersonId: file.contactPersonId || file.contactPerson!.id,
          chargeType: 'TAX',
        });
        applySharedDeclarationPayments([payment]);
        notifyContact('Tax payment has been reflected and confirmed in the declaration system.', 'info');
        toast.success('Tax payment confirmed and shared with all users');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not share the tax confirmation. Try again.');
      }
      return;
    }
    const at = new Date();
    const officePayment = method === 'finance' || method === 'cashier';
    const amount = Number(paymentAmount);
    if (officePayment) {
      if (!paymentSource) throw new Error('Select bank or cash before confirming payment');
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter the tax or wharfage amount paid');
      recordTreasuryEntry({ sourceKey: `declaration:${file.id}:${kind}`, source: paymentSource, direction: 'OUT', amount, description: `${title} · ${file.fileNumber}`, fileId: file.id, recordedBy: user.id });
    }
    const nextFlow: DeclarationPaymentFlow = {
      ...flow,
      status: 'PAID',
      ...(officePayment ? { paymentSource: paymentSource as FundingSource, amount } : {}),
      ...(method === 'finance' ? { financePaidBy: user.id, financePaidAt: at } : {}),
      ...(method === 'cashier' ? { cashierPaidBy: user.id, cashierPaidAt: at } : {}),
      ...(proofUrl ? method === 'finance' ? { financePaymentProofUrl: proofUrl } : method === 'cashier' ? { cashierPaymentProofUrl: proofUrl } : {} : {}),
    };
    const taxPaid = isTax || !!file.taxPaymentConfirmed || file.taxPaymentFlow?.status === 'PAID';
    const wharfagePaid = file.transportMode !== 'SEA' || !isTax || !!file.wharfagePaymentConfirmed || file.wharfagePaymentFlow?.status === 'PAID';
    const nextStatus = taxPaid && wharfagePaid
      ? 'TAXES_PAID'
      : isTax && file.transportMode === 'SEA' && !file.wharfageDocumentUrl
        ? 'WAITING_FOR_WHARFAGE_CHARGES'
        : isTax
          ? 'WAITING_FOR_WHARFAGE_PAYMENT'
          : 'WAITING_FOR_TAX_PAYMENT';
    saveFlow(nextFlow, nextStatus, {
      [paidKey]: true,
      [paidAtKey]: at,
      ...(isTax && taxPaid && wharfagePaid ? { taxesPaidAt: at } : {}),
    });
    if (method === 'finance') notifyRole('cashier', `Finance Manager marked ${title.toLowerCase()} paid for file ${file.fileNumber}.${proofUrl ? ' Proof of payment is attached.' : ''}`, 'warning');
    else if (method === 'cashier') notifyRole('finance_manager', `Cashier confirmed ${title.toLowerCase()} payment for file ${file.fileNumber}.${proofUrl ? ' Proof of payment is attached.' : ''}`, 'info');
    else notifyContact(`${title} payment for file ${file.fileNumber} has been acknowledged.`, 'info');
    toast.success(`${title} payment confirmed`);
  };

  const uploadOfficeProof = async (proof: File) => uploadDocument({
    file: proof,
    category: 'shipment',
    subCategory: `${kind.toLowerCase()}_office_payment_proof`,
    relatedFileId: file.id,
    description: `${title} office payment proof for ${file.fileNumber}`,
    visibility: 'public',
  }, user!.id);

  const financeAction = async (action: 'queue' | 'paid' | 'cashier') => {
    if (!user || user.role !== 'finance_manager') return;
    try {
      const proof = action === 'paid' && proofFile ? await uploadOfficeProof(proofFile) : undefined;
      if (action === 'paid') {
        await markPaid('finance', proof?.fileUrl);
      } else {
        const nextStatus = action === 'queue' ? 'OFFICE_ON_QUEUE' : 'OFFICE_READY_FOR_CASHIER';
        saveFlow({ ...flow, status: nextStatus, financePriorityBy: user.id, financePriorityAt: new Date() });
        notifyRole('cashier', action === 'queue' ? `Finance Manager queued ${title.toLowerCase()} payment for file ${file.fileNumber}. It is visible but not payable until Finance releases it.` : `Finance Manager approved ${title.toLowerCase()} payment for file ${file.fileNumber}. Cashier can now confirm payment.`, 'warning');
        toast.success(action === 'queue' ? `${title} queued for payments` : `${title} approved for Cashier`);
      }
      setProofFile(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save payment proof');
    }
  };

  const cashierPays = async () => {
    if (!user || user.role !== 'cashier' || status !== 'OFFICE_READY_FOR_CASHIER') return;
    try {
      const proof = proofFile ? await uploadOfficeProof(proofFile) : undefined;
      await markPaid('cashier', proof?.fileUrl);
      setProofFile(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save payment proof');
    }
  };

  const attachPaidProof = async () => {
    if (!user || !proofFile || status !== 'PAID' || !['finance_manager', 'cashier'].includes(user.role)) return;
    try {
      const proof = await uploadOfficeProof(proofFile);
      const nextFlow = { ...flow, ...(user.role === 'finance_manager' ? { financePaymentProofUrl: proof.fileUrl } : { cashierPaymentProofUrl: proof.fileUrl }) };
      saveFlow(nextFlow);
      notifyRole(user.role === 'finance_manager' ? 'cashier' : 'finance_manager', `Payment proof was added for ${title.toLowerCase()} on file ${file.fileNumber}.`, 'info');
      setProofFile(null);
      toast.success('Payment proof attached');
    } catch {
      toast.error('Could not save payment proof. Try a smaller file.');
    }
  };

  if (!file.taxDocumentUrl && isTax) return null;
  if (!file.wharfageDocumentUrl && !isTax) return null;

  const statusLabel: Record<string, string> = {
    PENDING_DECLARATION_MANAGER: 'Pending · Declaration Manager',
    PENDING_CONTACT_PERSON: file.transportMode === 'AIR' ? 'Pending · Documentation Officer' : 'Pending · Assigned Declarant',
    CLIENT_PAYMENT_PENDING: 'Awaiting Client Payment',
    CLIENT_PROOF_SUBMITTED: 'Awaiting Declarant Confirmation',
    OFFICE_PENDING_COO: 'Pending · COO',
    OFFICE_PENDING_FINANCE: 'Pending · Finance Manager',
    OFFICE_ON_QUEUE: 'Queued · Finance Manager',
    OFFICE_READY_FOR_CASHIER: 'Pending · Cashier',
    PAID: 'Paid',
    REJECTED: 'Rejected · Clerk May Resubmit',
  };
  const pendingActionLabel: Record<string, string> = {
    PENDING_DECLARATION_MANAGER: 'Next approver: Declaration Manager',
    PENDING_CONTACT_PERSON: file.transportMode === 'AIR' ? 'Next action: Documentation Officer selects payer' : 'Next action: Assigned Declarant selects payer',
    CLIENT_PAYMENT_PENDING: 'Next action: Client payment; report paid with optional proof',
    CLIENT_PROOF_SUBMITTED: 'Next action: Declarant or Declaration Manager confirms the payment',
    OFFICE_PENDING_COO: 'Next approver: COO',
    OFFICE_PENDING_FINANCE: 'Next approver: Finance Manager',
    OFFICE_ON_QUEUE: user?.role === 'cashier' ? 'Queued · Finance Manager must release this request before payment' : 'Next action: Finance Manager releases or pays this queued request',
    OFFICE_READY_FOR_CASHIER: 'Next approver: Cashier',
  };

  return (
    <section className="w-full rounded-md border bg-white p-3 space-y-3 text-sm" aria-label={`${title} payment approval`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{title} payment approval · {file.fileNumber}</div>
        {status && <Badge className={status === 'PAID' ? 'bg-green-100 text-green-800' : status === 'OFFICE_ON_QUEUE' ? 'bg-amber-100 text-amber-800' : status === 'OFFICE_READY_FOR_CASHIER' ? 'bg-blue-100 text-blue-800' : ''}>{statusLabel[status] || status}</Badge>}
      </div>
      <div className="flex flex-wrap gap-3 rounded-md border border-slate-200 bg-slate-50 p-3" aria-label="Payment documents">
        <a
          href={isTax ? (file.taxAssessmentUrl || file.taxDocumentUrl) : file.wharfageDocumentUrl}
          download={`${file.fileNumber}-${kind.toLowerCase()}-assessment`}
          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-blue-200 bg-white px-3 py-2 font-medium text-blue-800 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <FileText className="h-4 w-4 shrink-0" />
          View {title.toLowerCase()} assessment
        </a>
        {flow.clientPaymentProofUrl && (
          <a
            href={flow.clientPaymentProofUrl}
            download={`${file.fileNumber}-${kind.toLowerCase()}-payment-proof`}
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-emerald-200 bg-white px-3 py-2 font-medium text-emerald-800 shadow-sm transition-colors hover:border-emerald-300 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Receipt className="h-4 w-4 shrink-0" />
            View client payment proof
          </a>
        )}
        {flow.financePaymentProofUrl && <a href={flow.financePaymentProofUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-emerald-200 bg-white px-3 py-2 font-medium text-emerald-800 shadow-sm"><Receipt className="h-4 w-4" />Finance payment proof</a>}
        {flow.cashierPaymentProofUrl && <a href={flow.cashierPaymentProofUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-emerald-200 bg-white px-3 py-2 font-medium text-emerald-800 shadow-sm"><Receipt className="h-4 w-4" />Cashier payment proof</a>}
      </div>
      {status && pendingActionLabel[status] && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900" role="status">
          <span className="font-semibold">{pendingActionLabel[status]}</span>
        </div>
      )}

      {(!status || status === 'REJECTED') && isWorkOwner && (
        <Button size="sm" onClick={submitRequest}><Send className="mr-2 h-4 w-4" />Submit for approval</Button>
      )}
      {status === 'PENDING_DECLARATION_MANAGER' && user?.role === 'declaration_manager' && (
        <div className="space-y-2"><Label>Declaration Manager review</Label><p className="text-slate-600">Contact person selected: {flow.payer === 'CLIENT' ? 'Client pays' : flow.payer === 'OFFICE' ? 'Office pays' : 'Payer not selected'}</p><Textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Add a review comment" /><div className="flex gap-2"><Button size="sm" onClick={() => managerDecision(true)}>Proceed</Button><Button size="sm" variant="destructive" onClick={() => managerDecision(false)}>Reject</Button></div></div>
      )}
      {status === 'PENDING_CONTACT_PERSON' && isContact && (
        <div className="space-y-2"><p className="font-medium">Who will pay this charge?</p><label className="flex items-center gap-2"><input type="radio" name={`${file.id}-${kind}-payer`} checked={payerChoice === 'CLIENT'} onChange={() => setPayerChoice('CLIENT')} />Client pays</label><label className="flex items-center gap-2"><input type="radio" name={`${file.id}-${kind}-payer`} checked={payerChoice === 'OFFICE'} onChange={() => setPayerChoice('OFFICE')} />Office pays</label><Button size="sm" disabled={!payerChoice} onClick={selectPayer}>Continue</Button></div>
      )}
      {status === 'CLIENT_PAYMENT_PENDING' && isContact && (
        <div className="space-y-2"><Label>Client payment proof (optional)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><p className="text-xs text-slate-500">You can report the payment as paid without attaching proof.</p><Button size="sm" onClick={reportClientPayment}><CheckCircle className="mr-2 h-4 w-4" />{kind === 'TAX' ? 'TAX PAID' : 'WHARFAGE PAID'}</Button></div>
      )}
      {status === 'CLIENT_PROOF_SUBMITTED' && canConfirmClientPayment && <div className="space-y-2"><p className="text-slate-700">The contact person reported payment. Confirm it has reached the account to complete this declaration payment stage.</p><Button size="sm" onClick={() => { void markPaid('client'); }}><CheckCircle className="mr-2 h-4 w-4" />{kind === 'TAX' ? 'TAX REFLECTED' : 'Confirm WHARFAGE PAID'}</Button></div>}
      {status === 'OFFICE_PENDING_COO' && user?.role === 'coo' && (
        <div className="space-y-2"><Label>COO review</Label><Textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Add a review comment" /><div className="flex gap-2"><Button size="sm" onClick={() => decision(true)}>Proceed</Button><Button size="sm" variant="destructive" onClick={() => decision(false)}>Reject</Button></div></div>
      )}
      {(status === 'OFFICE_PENDING_FINANCE' || status === 'OFFICE_ON_QUEUE') && user?.role === 'finance_manager' && (
        <div className="space-y-2"><PaymentSourceField id={`${file.id}-${kind}-finance-source`} value={paymentSource} onChange={setPaymentSource} /><Label>Amount paid (TZS) *</Label><input className="h-10 w-full rounded-md border border-slate-300 px-3" type="number" min="0" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => financeAction('queue')}>Queue for payments</Button><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => financeAction('paid')}>Paid</Button><Button size="sm" onClick={() => financeAction('cashier')}>Approved for cashier</Button></div></div>
      )}
      {status === 'OFFICE_ON_QUEUE' && user?.role === 'cashier' && <p className="text-amber-800">This request is queued and visible to Cashier, but payment is disabled until Finance Manager approves it for cashier.</p>}
      {status === 'OFFICE_READY_FOR_CASHIER' && user?.role === 'cashier' && <div className="space-y-2"><PaymentSourceField id={`${file.id}-${kind}-cashier-source`} value={paymentSource} onChange={setPaymentSource} /><Label>Amount paid (TZS) *</Label><input className="h-10 w-full rounded-md border border-slate-300 px-3" type="number" min="0" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={cashierPays}><CheckCircle className="mr-2 h-4 w-4" />Confirm payment done</Button></div>}
      {status === 'PAID' && ((user?.role === 'finance_manager' && !flow.financePaymentProofUrl) || (user?.role === 'cashier' && !flow.cashierPaymentProofUrl)) && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} /><Button size="sm" variant="outline" disabled={!proofFile} onClick={attachPaidProof}>Attach proof of payment</Button></div>}
      {status === 'PAID' && <p className="text-green-700">{kind === 'TAX' ? 'TAX PAID' : 'WHARFAGE PAID'} confirmed.</p>}
      {status === 'PAID' && flow.paymentSource && <p className="text-xs text-slate-600">Office paid TZS {(flow.amount || 0).toLocaleString()} from {flow.paymentSource.toLowerCase()}.</p>}
    </section>
  );
}
