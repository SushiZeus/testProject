import { useState } from 'react';
import { CheckCircle, FileText, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuthStore } from '@/store/authStore';
import { useDocumentStore } from '@/store/documentStore';
import { attachSharedPermitPaymentProof, publishSharedPermitPayerRequest, useFileStore } from '@/store/fileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { getManagedUsersSnapshot } from '@/store/userManagementStore';
import { hasPermitWorkflow, permitsAlreadyCompleted, permitsReadyToProceed } from '@/utils/permitWorkflow';
import type { ShipmentChargePaymentFlow, ShipmentFile, ShipmentPermitRequirement } from '@/types';
import { isDeclarationPaymentContact } from '@/utils/declarationPaymentAccess';
import { toast } from 'sonner';
import { PaymentSourceField } from '@/components/PaymentSourceField';
import { recordTreasuryEntry } from '@/store/treasuryStore';
import type { FundingSource } from '@/types';
import { accountRequest } from '@/utils/accountApi';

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
  const [paymentComments, setPaymentComments] = useState<Record<string, string>>({});
  const [permitFiles, setPermitFiles] = useState<Record<string, File | null>>({});
  const canFinance = user?.role === 'finance_manager';
  const canCashier = user?.role === 'cashier';
  const permits = (file.requiredPermits || []).filter((permit) => !!permit.invoiceUrl);
  const hasLegacyInvoice = !!file.permitInvoiceUrl && !permits.length;
  const permitRequirements = file.requiredPermits || [];
  if (!permits.length && !hasLegacyInvoice && !permitRequirements.length) return null;
  const paymentConfirmed = (permit: ShipmentPermitRequirement) => ['PAYMENT_REFLECTED', 'PAID'].includes(permit.paymentFlow?.status || '') ||
    (!!permit.paidAt && !permit.paymentFlow?.status);
  const permitUploadAllowed = (permit: ShipmentPermitRequirement) => permit.permitAvailable === true ||
    (permit.permitAvailable === false && !!permit.invoiceUrl && paymentConfirmed(permit));

  const notifyRole = (role: 'operations_manager' | 'coo' | 'finance_manager' | 'cashier' | 'permits_clerk', title: string, message: string) => {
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

  const savePermitFlow = (permitId: string | undefined, nextFlow: ShipmentChargePaymentFlow, nextStatus: ShipmentFile['status'] = file.status, paidAt?: Date) => {
    if (!user) return;
    if (permitId) {
      const requiredPermits = permitRequirements.map((permit) => permit.id === permitId
        ? { ...permit, paymentFlow: nextFlow, ...(paidAt ? { paidAt, paidBy: user.id } : {}) }
        : permit);
      updateFileStatus(file.id, nextStatus, user.id, { requiredPermits, ...(nextStatus === 'PERMIT_PAYMENTS_DONE' ? { permitPaymentsDoneAt: paidAt || new Date() } : {}) });
    } else {
      updateFileStatus(file.id, nextStatus, user.id, {
        permitPaymentFlow: nextFlow,
        ...(paidAt ? { permitPaymentsDoneAt: paidAt } : {}),
      });
    }
  };

  const persistSharedPermitFlow = async (permitId: string | undefined, nextFlow: ShipmentChargePaymentFlow) => {
    if (!file.clientId) return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    await publishSharedPermitPayerRequest({
      action: 'UPDATE_FLOW',
      ...(nextFlow.sharedRequestId ? { id: nextFlow.sharedRequestId } : {}),
      fileNumber: file.fileNumber,
      clientId: file.clientId,
      permitName: permit?.name || 'Permit',
      status: nextFlow.status || 'PENDING_CONTACT_PERSON',
      flow: nextFlow,
    });
  };

  const selectPayer = async (permitId: string | undefined, payer: 'CLIENT' | 'OFFICE') => {
    if (!user || !isDeclarationPaymentContact(user, file, (permitId ? permits.find((item) => item.id === permitId)?.paymentFlow : file.permitPaymentFlow)?.requestedBy)) return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    const flow = (permitId ? permit?.paymentFlow : file.permitPaymentFlow) || {};
    if (flow.sharedRequestId || file.clientId) {
      try {
        await publishSharedPermitPayerRequest({
          action: 'SELECT_PAYER',
          ...(flow.sharedRequestId ? { id: flow.sharedRequestId } : {}),
          fileNumber: file.fileNumber,
          clientId: file.clientId,
          permitName: permit?.name || 'Permit',
          payer,
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not update the shared permit request. Try again.');
        return;
      }
    }
    const nextFlow: ShipmentChargePaymentFlow = { ...flow, payer, status: payer === 'CLIENT' ? 'CLIENT_PAYMENT_PENDING' : 'OFFICE_PENDING_OPERATIONS' };
    savePermitFlow(permitId, nextFlow);
    if (payer === 'OFFICE') notifyRole('operations_manager', 'Permit payment request · Operations review', `The Contact Person selected office payment for ${permit?.name || 'Permit'} on file ${file.fileNumber}. Review the request.`);
    toast.success(payer === 'CLIENT' ? 'Client selected. Confirm payment when it is made.' : 'Office selected. Request sent to Operations Manager.');
  };

  const reportClientPaid = async (permitId: string | undefined) => {
    if (!user) return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    const name = permit?.name || 'Permit';
    const flow = (permitId ? permit?.paymentFlow : file.permitPaymentFlow) || {};
    if (!isDeclarationPaymentContact(user, file, flow.requestedBy) || flow.status !== 'CLIENT_PAYMENT_PENDING') return;
    const key = permitId || 'legacy';
    try {
      const localProof = proofFiles[key] && !flow.sharedRequestId ? await uploadProof(proofFiles[key]!, name) : undefined;
      const proofUrl = proofFiles[key]
        ? flow.sharedRequestId
          ? await attachSharedPermitPaymentProof(flow.sharedRequestId, proofFiles[key]!)
          : localProof?.fileUrl
        : undefined;
      const nextFlow: ShipmentChargePaymentFlow = { ...flow, payer: 'CLIENT', status: 'CLIENT_PROOF_SUBMITTED', clientPaidAt: new Date(), ...(proofUrl ? { clientPaymentProofUrl: proofUrl } : {}) };
      await persistSharedPermitFlow(permitId, nextFlow);
      savePermitFlow(permitId, nextFlow);
      notifyPermitsClerk(`${name} client payment for ${file.fileNumber} was reported. Confirm the payment is reflected.`);
      setProofFiles((current) => ({ ...current, [key]: null }));
      toast.success('Client payment reported; waiting for Permits Clerk confirmation.');
    } catch {
      toast.error('Could not save the client payment proof. Try a smaller file or report again without proof.');
    }
  };

  const confirmClientPaid = async (permitId: string | undefined) => {
    if (!user || user.role !== 'permits_clerk') return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    const flow = (permitId ? permit?.paymentFlow : file.permitPaymentFlow) || {};
    if (!['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION', 'PAID'].includes(flow.status || '')) return;
    const now = new Date();
    const nextFlow: ShipmentChargePaymentFlow = { ...flow, status: 'PAYMENT_REFLECTED', paymentReflectedAt: now, paymentReflectedBy: user.id };
    try {
      await persistSharedPermitFlow(permitId, nextFlow);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sync the permit payment confirmation');
      return;
    }
    const paidPermits = permitRequirements.map((item) => item.id === permitId ? { ...item, paymentFlow: nextFlow, paidAt: now, paidBy: user.id } : item);
    const allInvoicePermitsPaid = paidPermits.filter((item) => !!item.invoiceUrl).every((item) => item.paymentFlow?.status === 'PAYMENT_REFLECTED' || item.paymentFlow?.status === 'PAID' || item.id === permitId);
    const nextFileStatus = !permitId || allInvoicePermitsPaid ? 'PERMIT_PAYMENTS_DONE' : file.status;
    if (permitId) updateFileStatus(file.id, nextFileStatus, user.id, { requiredPermits: paidPermits, ...(nextFileStatus === 'PERMIT_PAYMENTS_DONE' ? { permitPaymentsDoneAt: now } : {}) });
    else updateFileStatus(file.id, nextFileStatus, user.id, { permitPaymentFlow: nextFlow, permitPaymentsDoneAt: now });
    notifyRole('operations_manager', 'Permit client payment reflected', `Client payment for ${permit?.name || 'Permit'} on ${file.fileNumber} has been confirmed by the Permits Clerk.`);
    toast.success('Payment reflected. Permits can proceed once all required permits are ready.');
  };

  const reviewOfficeRequest = async (permitId: string | undefined, stage: 'operations' | 'coo', approve: boolean) => {
    if (!user) return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    const flow = (permitId ? permit?.paymentFlow : file.permitPaymentFlow) || {};
    const expectedRole = stage === 'operations' ? 'operations_manager' : 'coo';
    if (user.role !== expectedRole) return;
    const comment = paymentComments[permitId || 'legacy']?.trim();
    if (!comment) return toast.error('Add a review comment before deciding.');
    const nextFlow: ShipmentChargePaymentFlow = {
      ...flow,
      status: approve ? stage === 'operations' ? 'OFFICE_PENDING_COO' : 'OFFICE_PENDING_FINANCE' : 'REJECTED',
      ...(stage === 'operations' ? { operationsComment: comment, operationsReviewedBy: user.id, operationsReviewedAt: new Date() } : { cooComment: comment, cooReviewedBy: user.id, cooReviewedAt: new Date() }),
    };
    try {
      await persistSharedPermitFlow(permitId, nextFlow);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sync the permit approval');
      return;
    }
    savePermitFlow(permitId, nextFlow);
    if (approve && stage === 'operations') notifyRole('coo', 'Permit payment request · COO review', `Operations Manager approved office payment for ${permit?.name || 'Permit'} on ${file.fileNumber}.`);
    else if (approve) notifyRole('finance_manager', 'Permit payment request · Finance review', `COO approved office payment for ${permit?.name || 'Permit'} on ${file.fileNumber}.`);
    else {
      const recipient = flow.requestedBy || file.contactPersonId;
      if (recipient) addNotification({ userId: recipient, title: 'Permit payment request rejected', message: `${stage === 'operations' ? 'Operations Manager' : 'COO'} rejected payment for ${permit?.name || 'Permit'} on ${file.fileNumber}: ${comment}`, type: 'warning', fileId: file.id, link: `/files/${file.id}` });
    }
    setPaymentComments((current) => ({ ...current, [permitId || 'legacy']: '' }));
    toast.success(approve ? stage === 'operations' ? 'Approved; sent to COO.' : 'Approved; sent to Finance Manager.' : 'Permit payment request rejected.');
  };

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

  const proceedPermits = async () => {
    if (!user || user.role !== 'permits_clerk' || !permitsReadyToProceed(file) || permitsAlreadyCompleted(file)) return;
    try {
      await accountRequest('permit-completions', { fileId: file.id, fileNumber: file.fileNumber, clientId: file.clientId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sync permit completion to other sessions');
      return;
    }
    updateFileStatus(file.id, 'PERMITS_DONE', user.id, { permitsDoneAt: new Date(), assignedPermitsClerkId: user.id });
    const recipients = new Set([
      file.assignedOperationClerkId,
      ...getManagedUsersSnapshot().filter((candidate) => candidate.isActive && candidate.role === 'operations_manager').map((candidate) => candidate.id),
    ].filter((id): id is string => !!id));
    recipients.forEach((userId) => addNotification({ userId, title: 'Permits Complete · Operations can proceed', message: `Permits for file ${file.fileNumber} are complete. Continue the clearance procedures.`, type: 'success', fileId: file.id, link: `/files/${file.id}` }));
    toast.success('Permits Completed — file is ready for Operations');
  };

  const actOnPermit = async (permitId: string | undefined, action: 'queue' | 'paid' | 'cashier' | 'proof') => {
    if (!user || (!canFinance && !canCashier)) return;
    const permit = permitId ? permits.find((item) => item.id === permitId) : undefined;
    const permitName = permit?.name || 'Permit';
    const currentFlow = (permitId ? permit?.paymentFlow : file.permitPaymentFlow) || {} as ShipmentChargePaymentFlow;
    const currentStatus = currentFlow.status || (permit?.paidAt || (!permitId && file.status === 'PERMIT_PAYMENTS_DONE') ? 'PAID' : 'PENDING_CONTACT_PERSON');
    const canFinanceAct = canFinance && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(currentStatus);
    const canCashierPay = canCashier && currentStatus === 'OFFICE_READY_FOR_CASHIER';
    if ((action === 'queue' || action === 'cashier' || (action === 'paid' && canFinance)) && !canFinanceAct) return;
    if (action === 'paid' && canCashier && !canCashierPay) return;
    if (action === 'proof' && (!['OFFICE_PAYMENT_AWAITING_REFLECTION', 'PAYMENT_REFLECTED', 'PAID'].includes(currentStatus) || !proofFiles[permitId || 'legacy'])) return;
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
          : action === 'paid' ? 'OFFICE_PAYMENT_AWAITING_REFLECTION' : currentStatus;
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
        ? { ...item, paymentFlow: nextFlow, ...(action === 'paid' ? { paidAt: now, paidBy: user.id, ...(proof ? { paymentProofUrl: proof.fileUrl } : {}) } : {}) }
        : item);
      const nextInvoicePermits = nextPermits.filter((item) => !!item.invoiceUrl);
      const allPaid = nextInvoicePermits.length > 0 && nextInvoicePermits.every((item) => item.paymentFlow?.status === 'PAYMENT_REFLECTED' || item.paymentFlow?.status === 'PAID');
      const legacyFlow = permitId ? file.permitPaymentFlow : nextFlow;
      const nextFileStatus = !permitId && nextStatus === 'PAID'
        ? 'PERMIT_PAYMENTS_DONE'
        : permitId && allPaid && file.status === 'WAITING_FOR_PERMIT_PAYMENTS'
          ? 'PERMIT_PAYMENTS_DONE'
          : file.status;
      await persistSharedPermitFlow(permitId, nextFlow);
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
    const status = paymentFlow.status || (paidAt || (!permitId && file.status === 'PERMIT_PAYMENTS_DONE') ? 'PAID' : 'PENDING_CONTACT_PERSON');
    const paid = status === 'PAYMENT_REFLECTED' || status === 'PAID';
    const isAssignedPermitClerk = user?.role === 'permits_clerk' && (file.assignedPermitsClerkId === user.id || paymentFlow.requestedBy === user.id);
    const isContact = isDeclarationPaymentContact(user, file, paymentFlow.requestedBy);
    const financeCanDecide = canFinance && ['OFFICE_PENDING_FINANCE', 'OFFICE_ON_QUEUE'].includes(status);
    const cashierCanPay = canCashier && status === 'OFFICE_READY_FOR_CASHIER';
    const commentKey = permitId || 'legacy';
    const badgeText: Record<string, string> = {
      PENDING_CONTACT_PERSON: 'PENDING · CONTACT PERSON',
      CLIENT_PAYMENT_PENDING: 'WAITING FOR CLIENT PAYMENT',
      CLIENT_PROOF_SUBMITTED: 'CLIENT PAID · PERMITS CLERK CONFIRMATION',
      OFFICE_PENDING_OPERATIONS: 'PENDING · OPERATIONS MANAGER',
      OFFICE_PENDING_COO: 'PENDING · COO',
      OFFICE_PENDING_FINANCE: 'PENDING · FINANCE MANAGER',
      OFFICE_ON_QUEUE: 'QUEUED · FINANCE MANAGER',
      OFFICE_READY_FOR_CASHIER: 'APPROVED FOR CASHIER',
      OFFICE_PAYMENT_AWAITING_REFLECTION: 'PAYMENT MADE · AWAITING PERMITS CLERK REFLECTION',
      PAYMENT_REFLECTED: 'PAYMENT REFLECTED',
      REJECTED: 'REQUEST REJECTED',
    };
    const proofLinks = [
      paymentFlow.financePaymentProofUrl || (permitId ? file.requiredPermits?.find((item) => item.id === permitId)?.paymentProofUrl : file.permitPaymentProofUrl),
      paymentFlow.cashierPaymentProofUrl,
    ].filter((url): url is string => !!url);
    return (
      <div key={key} className={`space-y-3 rounded-md border p-3 ${paid ? 'border-green-200 bg-green-50' : status === 'OFFICE_ON_QUEUE' ? 'border-amber-200 bg-amber-50' : 'bg-white'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-blue-700" /><span className="text-sm font-medium">{name} invoice</span><a href={invoiceUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">View invoice</a></div>
          <Badge className={paid ? 'bg-green-100 text-green-800' : status === 'OFFICE_ON_QUEUE' ? 'bg-amber-100 text-amber-800' : status === 'OFFICE_READY_FOR_CASHIER' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}>{paid ? 'PAID' : badgeText[status] || status.replaceAll('_', ' ')}</Badge>
        </div>
        {!!proofLinks.length && <div className="flex flex-wrap gap-2">{proofLinks.map((url, index) => <a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded border border-emerald-200 bg-white px-3 py-2 text-sm font-medium text-emerald-800"><Receipt className="h-4 w-4" />View {index === 0 ? 'payment proof' : 'additional proof'}</a>)}</div>}
        {status === 'PENDING_CONTACT_PERSON' && isContact && <div className="space-y-2 border-t pt-3"><p className="text-sm">Choose who will pay this permit invoice.</p><div className="flex flex-wrap gap-2"><Button size="sm" variant={paymentFlow.payer === 'CLIENT' ? 'default' : 'outline'} onClick={() => selectPayer(permitId, 'CLIENT')}>Client pays</Button><Button size="sm" variant={paymentFlow.payer === 'OFFICE' ? 'default' : 'outline'} onClick={() => selectPayer(permitId, 'OFFICE')}>Office pays</Button></div></div>}
        {status === 'PENDING_CONTACT_PERSON' && !isContact && <p className="text-sm text-slate-600">Waiting for the Contact Person to choose who pays.</p>}
        {status === 'CLIENT_PAYMENT_PENDING' && isContact && <div className="space-y-2 border-t pt-3"><Label>Optional client payment proof (document or photo)</Label><input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" onChange={(event) => setProofFiles((current) => ({ ...current, [commentKey]: event.target.files?.[0] || null }))} /><Button size="sm" onClick={() => void reportClientPaid(permitId)}>Report client payment paid</Button></div>}
        {status === 'CLIENT_PAYMENT_PENDING' && !isContact && <p className="text-sm text-slate-600">Client payment is pending. The Contact Person will report when payment is made.</p>}
        {['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(status) && isAssignedPermitClerk && <div className="space-y-2 border-t pt-3"><p className="text-sm text-slate-700">Payment has been reported or paid. Confirm it is reflected before continuing the permit workflow.</p><Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => void confirmClientPaid(permitId)}><CheckCircle className="mr-2 h-4 w-4" />PAYMENT REFLECTED</Button></div>}
        {status === 'OFFICE_PENDING_OPERATIONS' && user?.role === 'operations_manager' && <div className="space-y-2 border-t pt-3"><Label>Operations Manager review comment</Label><Textarea value={paymentComments[commentKey] || ''} onChange={(event) => setPaymentComments((current) => ({ ...current, [commentKey]: event.target.value }))} placeholder="Add review comment" /><div className="flex gap-2"><Button size="sm" onClick={() => reviewOfficeRequest(permitId, 'operations', true)}>Proceed</Button><Button size="sm" variant="destructive" onClick={() => reviewOfficeRequest(permitId, 'operations', false)}>Reject</Button></div></div>}
        {status === 'OFFICE_PENDING_COO' && user?.role === 'coo' && <div className="space-y-2 border-t pt-3"><Label>COO review comment</Label><Textarea value={paymentComments[commentKey] || ''} onChange={(event) => setPaymentComments((current) => ({ ...current, [commentKey]: event.target.value }))} placeholder="Add review comment" /><div className="flex gap-2"><Button size="sm" onClick={() => reviewOfficeRequest(permitId, 'coo', true)}>Proceed</Button><Button size="sm" variant="destructive" onClick={() => reviewOfficeRequest(permitId, 'coo', false)}>Reject</Button></div></div>}
        {status === 'OFFICE_PENDING_OPERATIONS' && user?.role !== 'operations_manager' && <p className="text-sm text-slate-600">Office payment request is waiting for Operations Manager approval.</p>}
        {status === 'OFFICE_PENDING_COO' && user?.role !== 'coo' && <p className="text-sm text-slate-600">Office payment request is waiting for COO approval.</p>}
        {status === 'OFFICE_PENDING_FINANCE' && !canFinance && !canCashier && <p className="text-sm text-slate-600">Office payment request is waiting for Finance Manager payment processing.</p>}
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
        {['OFFICE_PAYMENT_AWAITING_REFLECTION', 'PAYMENT_REFLECTED', 'PAID'].includes(status) && !proofLinks.length && (canFinance || canCashier) && <div className="space-y-2"><Label>Optional proof of payment (PDF or photo)</Label><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFiles((current) => ({ ...current, [key]: event.target.files?.[0] || null }))} /><Button size="sm" variant="outline" disabled={!proofFiles[key]} onClick={() => void actOnPermit(permitId, 'proof')}>Attach proof of payment</Button></div>}
      </div>
    );
  };

  return (
    <Card className="border-blue-200">
      <CardHeader><CardTitle>Permit Payments &amp; Documents</CardTitle><CardDescription>Permit requests go to the Contact Person first. Office-paid requests require Operations Manager and COO approval before Finance Manager or Cashier payment. Client payments are reported by the Contact Person and reflected by the Permits Clerk. Permit upload remains optional after payment is confirmed.</CardDescription></CardHeader>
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
