import { useState, useEffect } from 'react';
import type { 
  ShipmentFile, FileStatus, Client, ShippingDocument, 
  DocumentType, ShipmentType, ServiceType, TransportMode, ActivityLog, ShipmentChargePaymentFlow 
} from '@/types';
import { 
  mockShipmentFiles, mockClients, mockActivityLogs, 
  getUserById, 
} from '@/data/mockData';
import { accountRequest } from '@/utils/accountApi';

export interface SharedClientPayment {
  id: string;
  file_id: string;
  file_number: string;
  client_id: string;
  contact_person_id: string;
  charge_type: 'PORT' | 'SWISSPORT' | 'DELIVERY_ORDER' | 'DELIVERY_ORDER_APPLICATION' | 'CUSTOMS_WAREHOUSE_RENT' | 'DEMURRAGE';
  amount: number;
  paid_at: string;
  proofUrl: string;
}

export interface SharedDeclarationPayment {
  id: string;
  file_id: string;
  file_number: string;
  client_id: string;
  contact_person_id: string;
  requested_by?: string;
  assigned_declarant_id?: string;
  declaration_work_started_by?: string;
  charge_type: 'TAX';
  client_paid_at: string;
  tax_reflected_at?: string;
  tax_reflected_by?: string;
  proofUrl?: string;
}

export interface SharedPermitPayerRequest {
  id: string;
  file_id: string;
  file_number: string;
  client_id: string;
  contact_person_id: string;
  permit_name: string;
  requested_by: string;
  status: string;
  payer?: 'CLIENT' | 'OFFICE';
  created_at: string;
  updated_at: string;
  flow?: ShipmentChargePaymentFlow;
}

interface SharedPermitCompletion {
  file_id: string;
  file_number: string;
  client_id: string;
  completed_by: string;
  completed_at: string;
}

const sharedChargeFields = {
  PORT: { flow: 'portChargesPayment', paidAt: 'portChargesPaidAt', amount: 'portChargesAmount', label: 'Port Charges' },
  SWISSPORT: { flow: 'swissportChargesPayment', paidAt: 'swissportChargesPaidAt', amount: 'swissportChargesAmount', label: 'Swissport Charges' },
  DELIVERY_ORDER: { flow: 'deliveryOrderChargesPayment', paidAt: 'doChargesPaidAt', amount: 'doChargesAmount', label: 'Delivery Order Charges' },
  DELIVERY_ORDER_APPLICATION: { flow: 'deliveryOrderApplicationPayment', paidAt: 'doPaymentRequestPaidAt', amount: 'doPaymentRequestAmount', label: 'Delivery Order Payment' },
} as const;
const proofExtension = (dataUrl: string) => dataUrl.startsWith('data:application/pdf') ? 'pdf'
  : dataUrl.startsWith('data:image/png') ? 'png'
    : dataUrl.startsWith('data:image/webp') ? 'webp'
      : dataUrl.startsWith('data:application/vnd.openxmlformats-officedocument.wordprocessingml.document') ? 'docx'
        : dataUrl.startsWith('data:application/msword') ? 'doc' : 'jpg';

interface FileState {
  files: ShipmentFile[];
  clients: Client[];
  activityLogs: ActivityLog[];
  createFile: (data: {
    clientId?: string;
    client?: Client;
    shipmentType: ShipmentType;
    serviceType: ServiceType;
    transportMode: TransportMode;
    documents: { type: DocumentType; name: string; url: string }[];
    createdBy: string;
    contactPersonId?: string;
    // Document numbers
    commercialInvoiceNumber?: string;
    blType?: 'HBL' | 'MBL';
    blNumber?: string;
    awbType?: 'HAWB' | 'MAWB';
    awbNumber?: string;
    roadConsignmentNumber?: string;
    // SEA freight details
    seaFreightType?: 'LCL' | 'FCL';
    fcl20ftQuantity?: number;
    fcl40ftQuantity?: number;
    fclContainerOtherDescription?: string;
    // Cargo description
    cargoDescription?: string;
  }) => ShipmentFile;
  updateFileStatus: (
    fileId: string, 
    newStatus: FileStatus, 
    userId: string,
    additionalData?: Partial<ShipmentFile>
  ) => void;
  assignDeclarant: (fileId: string, declarantId: string, userId: string) => void;
  assignOperationClerk: (fileId: string, clerkId: string, userId: string) => void;
  assignDriver: (fileId: string, driverId: string, userId: string) => void;
  addDocument: (fileId: string, document: ShippingDocument) => void;
  addComment: (fileId: string, userId: string, comment: string) => void;
  getFileById: (id: string) => ShipmentFile | undefined;
  getFilesByStatus: (status: FileStatus) => ShipmentFile[];
  getFilesByClient: (clientId: string) => ShipmentFile[];
  getFilesByDeclarant: (declarantId: string) => ShipmentFile[];
  getFilesByOperationClerk: (clerkId: string) => ShipmentFile[];
  addClient: (client: Omit<Client, 'id' | 'createdAt' | 'updatedAt' | 'isActive'>) => Client;
  updateClient: (id: string, updates: Partial<Client>) => Client | undefined;
  getClientById: (id: string) => Client | undefined;
  getActivityLogs: (fileId: string) => ActivityLog[];
}

const generateFileNumber = (shipmentType: ShipmentType, transportMode: TransportMode, existingFiles: ShipmentFile[]): string => {
  // Get abbreviations
  const shipmentAbbr = shipmentType === 'RE-EXPORT' ? 'REX' : shipmentType === 'POST ENTRY' ? 'PEN' : shipmentType.substring(0, 3).toUpperCase();
  const transportAbbr = transportMode.substring(0, 3).toUpperCase(); // AIR, SEA, ROA, RAI
  const year = new Date().getFullYear();
  
  // Calculate sequential number based on existing files
  const currentYearFiles = existingFiles.filter(f => {
    const fileYear = f.fileNumber.split('-')[2];
    return fileYear === year.toString();
  });
  const sequential = (currentYearFiles.length + 1).toString().padStart(4, '0');
  
  return `${shipmentAbbr}-${transportAbbr}-${year}-${sequential}`;
};

// Load state from localStorage or use defaults
const loadState = () => {
  if (typeof window === 'undefined') {
    return {
      files: mockShipmentFiles,
      clients: mockClients,
      activityLogs: mockActivityLogs,
    };
  }

  try {
    const savedState = localStorage.getItem('fileStore');
    if (savedState) {
      const parsed = JSON.parse(savedState);
      // Convert date strings back to Date objects
      let migratedTaxConfirmationStatus = false;
      const files = parsed.files.map((f: any) => {
        const clientTaxPaymentAwaitingConfirmation =
          !f.taxPaymentConfirmed &&
          (f.taxPaymentFlow?.status === 'CLIENT_PROOF_SUBMITTED' ||
            (f.taxPaymentFlow?.status === 'CLIENT_PAYMENT_PENDING' &&
              (!!f.taxPaymentFlow.clientPaymentProofUrl || !!f.taxPaymentFlow.clientPaidAt)));
        const hasLegacyTaxPaymentStatus = ['WAITING_FOR_TAX_PAYMENT', 'WAITING_FOR_TAX_CHARGES'].includes(f.status);
        if (clientTaxPaymentAwaitingConfirmation && hasLegacyTaxPaymentStatus) {
          migratedTaxConfirmationStatus = true;
        }
        return {
          ...f,
          status: clientTaxPaymentAwaitingConfirmation && hasLegacyTaxPaymentStatus
            ? 'WAITING_FOR_DECLARANT_CONFIRMATION'
            : f.status,
          createdAt: new Date(f.createdAt),
          updatedAt: new Date(f.updatedAt),
          declarationDoneAt: f.declarationDoneAt ? new Date(f.declarationDoneAt) : undefined,
          declarationWorkStartedAt: f.declarationWorkStartedAt ? new Date(f.declarationWorkStartedAt) : undefined,
          taxesPaidAt: f.taxesPaidAt ? new Date(f.taxesPaidAt) : undefined,
          swissportPaidAt: f.swissportPaidAt ? new Date(f.swissportPaidAt) : undefined,
          driverAcceptedAt: f.driverAcceptedAt ? new Date(f.driverAcceptedAt) : undefined,
          cargoCollectedAt: f.cargoCollectedAt ? new Date(f.cargoCollectedAt) : undefined,
          documents: (f.documents || []).map((d: any) => ({
            ...d,
            uploadedAt: new Date(d.uploadedAt),
          })),
        };
      });
      if (migratedTaxConfirmationStatus) {
        localStorage.setItem('fileStore', JSON.stringify({ ...parsed, files }));
      }
      return {
        files,
        clients: parsed.clients.map((c: any) => ({
          ...c,
          createdAt: new Date(c.createdAt),
          updatedAt: new Date(c.updatedAt),
        })),
        activityLogs: parsed.activityLogs.map((a: any) => ({
          ...a,
          createdAt: new Date(a.createdAt),
        })),
      };
    }
  } catch (error) {
    console.error('Error loading state from localStorage:', error);
  }

  return {
    files: mockShipmentFiles,
    clients: mockClients,
    activityLogs: mockActivityLogs,
  };
};

// Save state to localStorage
const saveState = (state: any) => {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('fileStore', JSON.stringify(state));
    } catch (error) {
      console.error('Error saving state to localStorage:', error);
    }
  }
};

let state: {
  files: ShipmentFile[];
  clients: Client[];
  activityLogs: ActivityLog[];
} = loadState();

let permitPayerRequestSyncRunning = false;

export async function publishSharedPermitPayerRequest(input:
  | { action: 'CREATE'; id: string; fileId: string; fileNumber: string; clientId: string; contactPersonId: string; permitName: string }
  | { action: 'SELECT_PAYER'; id?: string; fileNumber: string; clientId: string; permitName: string; payer: 'CLIENT' | 'OFFICE' }
  | { action: 'UPDATE_FLOW'; id?: string; fileNumber: string; clientId: string; permitName: string; status: string; flow: ShipmentChargePaymentFlow }
) {
  return accountRequest<{ request?: SharedPermitPayerRequest; ok?: boolean; status?: string; payer?: 'CLIENT' | 'OFFICE' }>('permit-payer-requests', input);
}

export async function attachSharedPermitPaymentProof(requestId: string, file: File) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the payment proof'));
    reader.onerror = () => reject(new Error('Could not read the payment proof'));
    reader.readAsDataURL(file);
  });
  const response = await accountRequest<{ proofUrl: string }>('permit-payer-proofs', {
    requestId, fileName: file.name, mimeType: file.type || 'application/octet-stream', dataUrl,
  });
  return response.proofUrl;
}

const savePermitRequestId = (fileId: string, permitId: string | undefined, requestId: string) => {
  const files = state.files.map((file) => {
    if (file.id !== fileId) return file;
    if (permitId) return {
      ...file,
      requiredPermits: (file.requiredPermits || []).map((permit) => permit.id === permitId
        ? { ...permit, paymentFlow: { ...permit.paymentFlow, sharedRequestId: requestId } }
        : permit),
    };
    return { ...file, permitPaymentFlow: { ...file.permitPaymentFlow, sharedRequestId: requestId } };
  });
  state = { ...state, files };
  notify();
};

/**
 * Persist pending permit payer requests on the local account server and pull
 * requests for the signed-in Contact Person into their notification inbox.
 * This bridges the per-browser shipment store across separate user sessions.
 */
export async function syncSharedPermitPayerRequests(user: { id: string; role: string }) {
  if (permitPayerRequestSyncRunning) return;
  permitPayerRequestSyncRunning = true;
  try {
    if (user.role === 'permits_clerk') {
      for (const file of state.files) {
        if (!file.clientId) continue;
        const pendingPermits = (file.requiredPermits || []).filter((permit) =>
          !!permit.invoiceUrl && !permit.paidAt &&
          (!permit.paymentFlow?.status || ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(permit.paymentFlow.status))
        );
        for (const permit of pendingPermits) {
          const contactPersonId = file.contactPersonId || file.contactPerson?.id ||
            (file.transportMode === 'AIR' ? file.createdBy : file.assignedDeclarantId);
          if (!contactPersonId) continue;
          const requestId = permit.paymentFlow?.sharedRequestId ||
            `permit-${file.id}-${permit.id}-${new Date(permit.invoiceUploadedAt || file.updatedAt).getTime()}`;
          await publishSharedPermitPayerRequest({
            action: 'CREATE', id: requestId, fileId: file.id, fileNumber: file.fileNumber,
            clientId: file.clientId, contactPersonId, permitName: permit.name,
          });
          if (permit.paymentFlow?.sharedRequestId !== requestId) savePermitRequestId(file.id, permit.id, requestId);
        }
        if (file.permitInvoiceUrl && file.status === 'WAITING_FOR_PERMIT_PAYMENTS' &&
            (!file.permitPaymentFlow?.status || ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(file.permitPaymentFlow.status))) {
          const contactPersonId = file.contactPersonId || file.contactPerson?.id ||
            (file.transportMode === 'AIR' ? file.createdBy : file.assignedDeclarantId);
          if (!contactPersonId) continue;
          const requestId = file.permitPaymentFlow?.sharedRequestId ||
            `permit-${file.id}-legacy-${new Date(file.updatedAt).getTime()}`;
          await publishSharedPermitPayerRequest({
            action: 'CREATE', id: requestId, fileId: file.id, fileNumber: file.fileNumber,
            clientId: file.clientId, contactPersonId, permitName: 'Permit',
          });
          if (file.permitPaymentFlow?.sharedRequestId !== requestId) savePermitRequestId(file.id, undefined, requestId);
        }
      }
    }

    const [response, completionResponse] = await Promise.all([
      accountRequest<{ requests: SharedPermitPayerRequest[] }>('permit-payer-requests'),
      accountRequest<{ completions: SharedPermitCompletion[] }>('permit-completions'),
    ]);
    if (typeof window === 'undefined') return;
    let changed = false;
    const files = state.files.map((file) => {
      let next = file;
      response.requests.filter((request) => request.file_number === file.fileNumber && request.client_id === file.clientId)
        .forEach((request) => {
          const permit = next.requiredPermits?.find((item) => item.name === request.permit_name);
          const flow = { ...(permit?.paymentFlow || next.permitPaymentFlow || {}), ...(request.flow || {}), sharedRequestId: request.id, payer: request.payer || request.flow?.payer, status: request.status } as ShipmentChargePaymentFlow;
          if (permit) {
            const alreadyApplied = permit.paymentFlow?.sharedRequestId === request.id && permit.paymentFlow?.status === request.status &&
              JSON.stringify(permit.paymentFlow) === JSON.stringify(flow) && (request.status !== 'PAID' || !!permit.paidAt);
            if (alreadyApplied) return;
            const paymentMade = ['OFFICE_PAYMENT_AWAITING_REFLECTION', 'PAYMENT_REFLECTED', 'PAID'].includes(request.status);
            const paymentReflected = ['PAYMENT_REFLECTED', 'PAID'].includes(request.status);
            const paidAt = paymentMade
              ? new Date(String(flow.financePaidAt || flow.cashierPaidAt || flow.clientPaidAt || request.updated_at))
              : permit.paidAt;
            const requiredPermits = next.requiredPermits?.map((item) => item.id === permit.id ? {
              ...item, paymentFlow: flow,
              ...(paymentMade ? { paidAt, paidBy: flow.financePaidBy || flow.cashierPaidBy || request.contact_person_id } : {}),
            } : item);
            const invoicePermits = requiredPermits?.filter((item) => !!item.invoiceUrl) || [];
            const allPermitInvoicesPaid = invoicePermits.length > 0 && invoicePermits.every((item) => ['PAYMENT_REFLECTED', 'PAID'].includes(item.paymentFlow?.status || ''));
            next = {
              ...next,
              requiredPermits,
              ...(paymentReflected && allPermitInvoicesPaid && ['WAITING_FOR_PERMIT_PAYMENTS', 'WAITING_FOR_PERMITS'].includes(next.status)
                ? { status: 'PERMIT_PAYMENTS_DONE' as const, permitPaymentsDoneAt: paidAt }
                : {}),
            };
            changed = true;
          } else if (request.permit_name === 'Permit' && next.permitInvoiceUrl) {
            if (next.permitPaymentFlow?.sharedRequestId === request.id && next.permitPaymentFlow?.status === request.status && JSON.stringify(next.permitPaymentFlow) === JSON.stringify(flow)) return;
            const paymentReflected = ['PAYMENT_REFLECTED', 'PAID'].includes(request.status);
            const reflectedAt = new Date(String(flow.paymentReflectedAt || flow.financePaidAt || flow.cashierPaidAt || flow.clientPaidAt || request.updated_at));
            next = { ...next, permitPaymentFlow: flow, ...(paymentReflected ? { permitPaymentsDoneAt: reflectedAt, status: 'PERMIT_PAYMENTS_DONE' as const } : {}) };
            changed = true;
          }
        });
      const completion = completionResponse.completions.find((item) => item.file_number === next.fileNumber && item.client_id === next.clientId);
      if (completion && !next.permitsDoneAt) {
        const currentStatus = next.status;
        const mayAdvanceStatus = ['WAITING_FOR_PERMITS', 'WAITING_FOR_PERMIT', 'WAITING_FOR_PERMIT_PAYMENTS', 'PERMIT_PAYMENTS_DONE'].includes(currentStatus);
        next = {
          ...next,
          permitsDoneAt: new Date(completion.completed_at),
          ...(mayAdvanceStatus ? { status: 'PERMITS_DONE' as const } : {}),
        };
        changed = true;
      }
      return next;
    });
    if (changed) {
      state = { ...state, files };
      notify();
    }

    if (!response.requests.length && !completionResponse.completions.length) return;
    const storageKey = `seenPermitPayerRequests:${user.id}`;
    let priorSeen: string[] = [];
    try { priorSeen = JSON.parse(localStorage.getItem(storageKey) || '[]'); } catch { /* Reset a corrupted local notification cursor. */ }
    const seen = new Set<string>(priorSeen);
    const { useNotificationStore } = await import('@/store/notificationStore');
    const { addNotification } = useNotificationStore.getState();
    response.requests.forEach((request) => {
      const eventKey = `${request.id}:${request.status}`;
      if (seen.has(eventKey)) return;
      const messages: Record<string, [string, string, 'info' | 'warning' | 'success']> = {
        PENDING_CONTACT_PERSON: ['Permit payment · payer selection required', `Select whether the office or client will pay the ${request.permit_name} permit invoice for ${request.file_number}.`, 'warning'],
        CLIENT_PAYMENT_PENDING: ['Permit payment · client payment pending', `The client payment is pending for ${request.permit_name} permit on ${request.file_number}.`, 'info'],
        CLIENT_PROOF_SUBMITTED: ['Permit payment · reflect client payment', `The Contact Person reported payment for ${request.permit_name} permit on ${request.file_number}. Confirm it is reflected.`, 'warning'],
        OFFICE_PAYMENT_AWAITING_REFLECTION: ['Permit payment · reflect office payment', `Finance/Cashier paid the ${request.permit_name} permit for ${request.file_number}. Confirm payment is reflected.`, 'warning'],
        PAYMENT_REFLECTED: ['Permit payment reflected', `Payment for ${request.permit_name} permit on ${request.file_number} is reflected.`, 'success'],
        OFFICE_PENDING_OPERATIONS: ['Permit payment · Operations approval', `Review the office payment request for ${request.permit_name} permit on ${request.file_number}.`, 'warning'],
        OFFICE_PENDING_COO: ['Permit payment · COO approval', `Review the office payment request for ${request.permit_name} permit on ${request.file_number}.`, 'warning'],
        OFFICE_PENDING_FINANCE: ['Permit payment · Finance processing', `Process the approved office payment for ${request.permit_name} permit on ${request.file_number}.`, 'warning'],
        OFFICE_ON_QUEUE: ['Permit payment · queued', `${request.permit_name} permit on ${request.file_number} is queued for Finance payment.`, 'info'],
        OFFICE_READY_FOR_CASHIER: ['Permit payment · Cashier action required', `Finance approved cashier payment for ${request.permit_name} permit on ${request.file_number}.`, 'warning'],
        PAID: ['Permit payment · confirmed', `${request.permit_name} permit payment for ${request.file_number} is confirmed.`, 'success'],
        REJECTED: ['Permit payment · rejected', `The office payment request for ${request.permit_name} permit on ${request.file_number} was rejected.`, 'warning'],
      };
      const [title, message, type] = messages[request.status] || ['Permit payment update', `Permit payment for ${request.file_number} has been updated.`, 'info'];
      const localFile = state.files.find((file) => file.id === request.file_id || (file.fileNumber === request.file_number && file.clientId === request.client_id));
      const assignedPermitsClerk = request.requested_by === user.id || localFile?.assignedPermitsClerkId === user.id;
      const shouldNotify =
        (['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(request.status) && request.contact_person_id === user.id) ||
        (['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(request.status) && user.role === 'permits_clerk' && assignedPermitsClerk) ||
        (request.status === 'OFFICE_PENDING_OPERATIONS' && user.role === 'operations_manager') ||
        (request.status === 'OFFICE_PENDING_COO' && user.role === 'coo') ||
        (['OFFICE_PENDING_FINANCE'].includes(request.status) && user.role === 'finance_manager') ||
        (request.status === 'OFFICE_ON_QUEUE' && ['finance_manager', 'cashier'].includes(user.role)) ||
        (request.status === 'OFFICE_READY_FOR_CASHIER' && ['finance_manager', 'cashier'].includes(user.role)) ||
        (['PAYMENT_REFLECTED', 'PAID', 'REJECTED'].includes(request.status) && [request.requested_by, request.contact_person_id].includes(user.id));
      if (shouldNotify) addNotification({
        userId: user.id,
        title,
        message,
        type,
        ...(['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(request.status) ? {} : { fileId: request.file_id }),
        link: ['PENDING_CONTACT_PERSON', 'CLIENT_PAYMENT_PENDING'].includes(request.status) ? '/dashboard' : `/files/${request.file_id}`,
      });
      seen.add(eventKey);
    });
    localStorage.setItem(storageKey, JSON.stringify([...seen]));

    const completionStorageKey = `seenPermitCompletions:${user.id}`;
    let seenCompletions: string[] = [];
    try { seenCompletions = JSON.parse(localStorage.getItem(completionStorageKey) || '[]'); } catch { /* Start with a fresh completion cursor. */ }
    const completionSeen = new Set(seenCompletions);
    completionResponse.completions.forEach((completion) => {
      const localFile = state.files.find((file) => file.fileNumber === completion.file_number && file.clientId === completion.client_id);
      if (!localFile || localFile.assignedOperationClerkId !== user.id) return;
      const eventKey = `${completion.file_number}:${completion.completed_at}`;
      if (completionSeen.has(eventKey)) return;
      addNotification({
        userId: user.id,
        title: 'Permits Completed · Operations can proceed',
        message: `Permits for ${completion.file_number} are completed. Continue the clearance procedures.`,
        type: 'success',
        fileId: localFile.id,
        link: `/files/${localFile.id}`,
      });
      completionSeen.add(eventKey);
    });
    localStorage.setItem(completionStorageKey, JSON.stringify([...completionSeen]));
  } finally {
    permitPayerRequestSyncRunning = false;
  }
}

const listeners = new Set<() => void>();

// Cache for enriched files to prevent infinite re-renders
let cachedEnrichedFiles: any[] = [];
let cacheInvalidated = true;

const notify = () => {
  saveState(state);
  cacheInvalidated = true; // Invalidate cache when state changes
  listeners.forEach(fn => fn());
};

export function applySharedClientPayments(payments: SharedClientPayment[]) {
  const addedLogs: ActivityLog[] = [];
  let changed = false;
  const files = state.files.map((file) => {
    let next = file;
    for (const payment of payments) {
      const config = payment.charge_type in sharedChargeFields
        ? sharedChargeFields[payment.charge_type as keyof typeof sharedChargeFields]
        : undefined;
      if (file.fileNumber !== payment.file_number || file.clientId !== payment.client_id) continue;
      if (!config) {
        const charge = next.additionalCharges?.find((item) => item.type === payment.charge_type && item.amount === payment.amount);
        if (!charge) continue;
        if (charge.paymentFlow?.status === 'PAID' && charge.paymentFlow.clientPaymentProofUrl === payment.proofUrl) continue;
        next = {
          ...next,
          additionalCharges: next.additionalCharges?.map((item) => item.id === charge.id ? {
            ...item,
            paymentFlow: { ...item.paymentFlow, payer: 'CLIENT', status: 'PAID', amount: payment.amount, clientPaidAt: new Date(payment.paid_at), clientPaymentProofUrl: payment.proofUrl },
          } : item),
          updatedAt: new Date(),
        };
        changed = true;
        if (!state.activityLogs.some((log) => log.id === `shared-${payment.id}`)) addedLogs.push({
          id: `shared-${payment.id}`, fileId: file.id, userId: payment.contact_person_id,
          action: 'WORKFLOW_UPDATED', description: `${payment.charge_type.replaceAll('_', ' ')} client payment reported; proof shared with file users`,
          createdAt: new Date(payment.paid_at),
        });
        continue;
      }
      if (Number(file[config.amount]) !== payment.amount) continue;
      const flow = next[config.flow] || {};
      if (flow.status === 'PAID' && flow.clientPaymentProofUrl === payment.proofUrl) continue;
      next = {
        ...next,
        [config.flow]: { ...flow, payer: 'CLIENT', status: 'PAID', clientPaidAt: new Date(payment.paid_at), clientPaymentProofUrl: payment.proofUrl },
        updatedAt: new Date(),
      } as ShipmentFile;
      changed = true;
      if (flow.status !== 'PAID' && !state.activityLogs.some((log) => log.id === `shared-${payment.id}`)) {
        addedLogs.push({
          id: `shared-${payment.id}`, fileId: file.id, userId: payment.contact_person_id,
          action: 'WORKFLOW_UPDATED', description: `${config.label} client payment reported; waiting for Operations Clerk confirmation`,
          createdAt: new Date(payment.paid_at),
        });
      }
    }
    return next;
  });
  if (changed) {
    state = { ...state, files, activityLogs: [...state.activityLogs, ...addedLogs] };
    notify();
  }
}

export function applySharedDeclarationPayments(payments: SharedDeclarationPayment[]) {
  const addedLogs: ActivityLog[] = [];
  let changed = false;
  const files = state.files.map((file) => {
    const payment = payments.find((entry) => entry.file_number === file.fileNumber && entry.client_id === file.clientId && entry.charge_type === 'TAX');
    if (!payment) return file;
    const currentFlow = file.taxPaymentFlow || {};
    const paidAt = new Date(payment.client_paid_at);
    const reflectedAt = payment.tax_reflected_at ? new Date(payment.tax_reflected_at) : undefined;
    const isReflected = !!reflectedAt;
    const alreadyReported = !isReflected && !file.taxPaymentConfirmed && currentFlow.status === 'CLIENT_PROOF_SUBMITTED' &&
      new Date(currentFlow.clientPaidAt || 0).getTime() === paidAt.getTime() &&
      (!payment.proofUrl || currentFlow.clientPaymentProofUrl === payment.proofUrl);
    const alreadyReflected = isReflected && !!file.taxPaymentConfirmed && currentFlow.status === 'PAID';
    if (alreadyReported || alreadyReflected) return file;

    const wharfagePaid = file.transportMode !== 'SEA' || !!file.wharfagePaymentConfirmed || file.wharfagePaymentFlow?.status === 'PAID';
    const fileStatus: ShipmentFile['status'] = !isReflected
      ? 'WAITING_FOR_DECLARANT_CONFIRMATION'
      : wharfagePaid ? 'TAXES_PAID' : file.wharfageDocumentUrl ? 'WAITING_FOR_WHARFAGE_PAYMENT' : 'WAITING_FOR_WHARFAGE_CHARGES';
    const taxPaymentFlow = {
      ...currentFlow,
      requestedBy: currentFlow.requestedBy || payment.requested_by,
      payer: 'CLIENT' as const,
      status: isReflected ? 'PAID' as const : 'CLIENT_PROOF_SUBMITTED' as const,
      clientPaidAt: paidAt,
      ...(payment.proofUrl ? { clientPaymentProofUrl: payment.proofUrl } : {}),
    };
    const next: ShipmentFile = {
      ...file,
      status: fileStatus,
      taxPaymentFlow,
      ...(isReflected ? {
        taxPaymentConfirmed: true,
        taxPaymentConfirmedAt: reflectedAt,
        ...(wharfagePaid ? { taxesPaidAt: reflectedAt } : {}),
      } : {}),
      updatedAt: new Date(isReflected ? reflectedAt! : paidAt),
    };
    changed = true;
    if (!state.activityLogs.some((log) => log.id === `shared-declaration-${payment.id}-${isReflected ? 'reflected' : 'reported'}`)) {
      addedLogs.push({
        id: `shared-declaration-${payment.id}-${isReflected ? 'reflected' : 'reported'}`,
        fileId: file.id,
        userId: isReflected ? payment.tax_reflected_by || payment.contact_person_id : payment.contact_person_id,
        action: isReflected ? 'STATUS_CHANGED' : 'WORKFLOW_UPDATED',
        description: isReflected ? 'Tax payment reflected and confirmed by Declaration' : 'Contact person reported tax paid; awaiting Declarant confirmation',
        createdAt: isReflected ? reflectedAt! : paidAt,
      });
    }
    return next;
  });
  if (changed) {
    state = { ...state, files, activityLogs: [...state.activityLogs, ...addedLogs] };
    notify();
  }
}

export async function publishSharedDeclarationPayment(input: {
  action: 'REPORT_PAID' | 'CONFIRM_TAX';
  fileId?: string;
  fileNumber: string;
  clientId: string;
  contactPersonId?: string;
  chargeType: 'TAX';
  requestedBy?: string;
  assignedDeclarantId?: string;
  declarationWorkStartedBy?: string;
  proofDataUrl?: string;
  proofName?: string;
}) {
  return accountRequest<{ payment: SharedDeclarationPayment }>('client-declaration-payments', input);
}

let declarationPaymentSyncRunning = false;
export async function syncSharedDeclarationPayments(_user: { id: string }) {
  if (declarationPaymentSyncRunning) return;
  declarationPaymentSyncRunning = true;
  try {
    const response = await accountRequest<{ payments: SharedDeclarationPayment[] }>('client-declaration-payments');
    applySharedDeclarationPayments(response.payments);
  } finally {
    declarationPaymentSyncRunning = false;
  }
}

let paymentSyncRunning = false;
export async function syncSharedClientPayments(user: { id: string }) {
  if (paymentSyncRunning) return;
  paymentSyncRunning = true;
  try {
    const response = await accountRequest<{ payments: SharedClientPayment[] }>('client-charge-payments');
    const payments = [...response.payments];
    const known = new Set(payments.map((payment) => `${payment.file_number}:${payment.client_id}:${payment.charge_type}`));
    for (const file of state.files) {
      if (file.contactPersonId !== user.id) continue;
      for (const chargeType of Object.keys(sharedChargeFields) as (keyof typeof sharedChargeFields)[]) {
        const config = sharedChargeFields[chargeType];
        const flow = file[config.flow];
        const key = `${file.fileNumber}:${file.clientId}:${chargeType}`;
        if (known.has(key) || flow?.payer !== 'CLIENT' || !flow.clientPaidAt ||
            !flow.clientPaymentProofUrl?.startsWith('data:') || !file[config.amount]) continue;
        const result = await accountRequest<{ payment: SharedClientPayment }>('client-charge-payments', {
          fileId: file.id, fileNumber: file.fileNumber, clientId: file.clientId,
          contactPersonId: user.id, chargeType, amount: file[config.amount],
          proofDataUrl: flow.clientPaymentProofUrl,
          proofName: `${file.fileNumber}-${chargeType.toLowerCase()}-payment-proof.${proofExtension(flow.clientPaymentProofUrl)}`,
        });
        known.add(key);
        payments.push(result.payment);
      }
    }
    applySharedClientPayments(payments);
  } finally {
    paymentSyncRunning = false;
  }
}

export const useFileStore = (): FileState => {
  const [, setTick] = useState(0);
  
  useEffect(() => {
    const listener = () => setTick(t => t + 1);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'fileStore') return;

      state = loadState();
      cacheInvalidated = true;
      listeners.forEach((notifyListener) => notifyListener());
    };

    listeners.add(listener);
    window.addEventListener('storage', handleStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  return {
    get files() { 
      // Return cached files if cache is still valid
      if (!cacheInvalidated && cachedEnrichedFiles.length === state.files.length) {
        return cachedEnrichedFiles;
      }
      
      // Return files with enriched data (client, assigned users)
      cachedEnrichedFiles = state.files.map(f => ({
        ...f,
        client: state.clients.find(c => c.id === f.clientId), // Use store's clients instead of mockData
        assignedDeclarant: f.assignedDeclarantId ? getUserById(f.assignedDeclarantId) : undefined,
        assignedOperationClerk: f.assignedOperationClerkId ? getUserById(f.assignedOperationClerkId) : undefined,
        assignedDriver: f.assignedDriverId ? getUserById(f.assignedDriverId) : undefined,
      }));
      cacheInvalidated = false;
      return cachedEnrichedFiles;
    },
    get clients() { return state.clients; },
    get activityLogs() { return state.activityLogs; },

    createFile: (data) => {
      // Determine initial status based on service type
      const initialStatus = data.serviceType === 'CLEARANCE' 
        ? 'WAITING_FOR_DECLARATION' 
        : 'WAITING_FOR_COMMERCIAL';

      const newFile: ShipmentFile = {
        id: Math.random().toString(36).substr(2, 9),
        fileNumber: generateFileNumber(data.shipmentType, data.transportMode, state.files),
        clientId: data.clientId || data.client?.id || '',
        client: data.client,
        shipmentType: data.shipmentType,
        serviceType: data.serviceType, // NEW: Service type
        transportMode: data.transportMode,
        documents: data.documents.map((d) => ({
          id: Math.random().toString(36).substr(2, 9),
          fileId: '',
          documentType: d.type,
          documentName: d.name,
          fileUrl: d.url,
          uploadedBy: data.createdBy,
          uploadedAt: new Date(),
        })),
        status: initialStatus, // Set based on service type
        contactPersonId: data.contactPersonId,
        // Document numbers
        commercialInvoiceNumber: data.commercialInvoiceNumber,
        blType: data.blType,
        blNumber: data.blNumber,
        awbType: data.awbType,
        awbNumber: data.awbNumber,
        roadConsignmentNumber: data.roadConsignmentNumber,
        // SEA freight details
        seaFreightType: data.seaFreightType,
        fcl20ftQuantity: data.fcl20ftQuantity,
        fcl40ftQuantity: data.fcl40ftQuantity,
        fclContainerOtherDescription: data.fclContainerOtherDescription,
        // Cargo description
        cargoDescription: data.cargoDescription,
        createdAt: new Date(),
        updatedAt: new Date(),
        createdBy: data.createdBy,
      };

      newFile.documents = newFile.documents.map(d => ({ ...d, fileId: newFile.id }));

      state = {
        ...state,
        files: [...state.files, newFile],
      };

      const statusDescription = data.serviceType === 'CLEARANCE'
        ? 'File created - Waiting for declaration assignment'
        : `File created (${data.serviceType.replace('_', ' ')}) - Routed to Commercial Department`;

      const log: ActivityLog = {
        id: Math.random().toString(36).substr(2, 9),
        fileId: newFile.id,
        userId: data.createdBy,
        action: 'FILE_CREATED',
        description: statusDescription,
        newStatus: initialStatus,
        createdAt: new Date(),
      };

      state = {
        ...state,
        activityLogs: [...state.activityLogs, log],
      };

      // Notify all relevant users about new file creation
      if (typeof window !== 'undefined') {
        import('./notificationStore').then(({ useNotificationStore }) => {
          const notifStore = useNotificationStore.getState?.();
          if (notifStore?.notifyFileCreated) {
            notifStore.notifyFileCreated(newFile);
          }
        });
      }

      notify();
      return newFile;
    },

    updateFileStatus: (fileId, newStatus, userId, additionalData = {}) => {
      const file = state.files.find(f => f.id === fileId);
      if (!file) return;

      const oldStatus = file.status;

      state = {
        ...state,
        files: state.files.map(f =>
          f.id === fileId
            ? { ...f, ...additionalData, status: newStatus, updatedAt: new Date() }
            : f
        ),
      };

      const sameStatus = oldStatus === newStatus;
      const trackedFields: Record<string, string> = {
        taxPaymentFlow: 'Tax payment',
        wharfagePaymentFlow: 'Wharfage payment',
        requiredPermits: 'Permit requirements',
        permitsDoneAt: 'Permit completion',
        portChargesPayment: 'Port charge payment',
        swissportChargesPayment: 'Swissport payment',
        deliveryOrderChargesPayment: 'Delivery Order payment',
        deliveryOrderApplicationPayment: 'Delivery Order application payment',
        arrivalStatusFilled: 'Arrival status',
        gateInDate: 'Gate-in date',
        manifestComparisonDate: 'Manifest comparison date',
        eta: 'ETA',
        etb: 'ETB',
        wharfageDate: 'Wharfage date',
        declarationDoneAt: 'Declaration completion',
        declarationWorkStartedBy: 'Declaration work ownership',
        declarationWorkStartedAt: 'Declaration work acknowledgement',
        taxPaymentConfirmed: 'Tax payment confirmation',
        wharfagePaymentConfirmed: 'Wharfage payment confirmation',
        deliveryOrderDocumentUrl: 'Delivery Order document',
        releaseOrderUrl: 'Release Order document',
        verificationPhotos: 'Cargo verification photos',
        cargoVerificationCompletedAt: 'Cargo verification',
        cargoCollectedAt: 'Cargo collection',
      };
      const changedFieldLabels = Object.keys(additionalData)
        .map((key) => trackedFields[key])
        .filter(Boolean);
      const flowStatuses = [
        additionalData.taxPaymentFlow && `Tax: ${additionalData.taxPaymentFlow.status || 'updated'}`,
        additionalData.wharfagePaymentFlow && `Wharfage: ${additionalData.wharfagePaymentFlow.status || 'updated'}`,
      ].filter(Boolean);
      const declarationHandoffDescription = additionalData.declarationDoneAt
        ? newStatus === 'WAITING_FOR_PERMIT' || newStatus === 'WAITING_FOR_PERMITS'
          ? 'Declaration completed - waiting for permits before Operations assignment'
          : newStatus === 'READY_FOR_OPERATIONS'
            ? 'Declaration completed - file moved to Operations'
            : undefined
        : undefined;
      const description = sameStatus
        ? [...new Set(changedFieldLabels)].join(', ') || 'File details updated'
        : declarationHandoffDescription || `Status changed from ${oldStatus.replaceAll('_', ' ')} to ${newStatus.replaceAll('_', ' ')}`;
      const log: ActivityLog = {
        id: Math.random().toString(36).substr(2, 9),
        fileId,
        userId,
        action: sameStatus ? 'WORKFLOW_UPDATED' : 'STATUS_CHANGED',
        description: flowStatuses.length ? `${description} · ${flowStatuses.join(' · ')}` : description,
        oldStatus: sameStatus ? undefined : oldStatus,
        newStatus: sameStatus ? undefined : newStatus,
        createdAt: new Date(),
      };

      state = {
        ...state,
        activityLogs: [...state.activityLogs, log],
      };

      // Notify all channels about status change
      if (typeof window !== 'undefined') {
        import('./notificationStore').then(({ useNotificationStore }) => {
          const notifStore = useNotificationStore.getState?.();
          if (notifStore?.notifyFileStatusChange) {
            const updatedFile = state.files.find(f => f.id === fileId);
            if (updatedFile) {
              notifStore.notifyFileStatusChange(updatedFile, oldStatus, newStatus);
            }
          }
        });
      }

      notify();
    },

    assignDeclarant: (fileId, declarantId, userId) => {
      const file = state.files.find(f => f.id === fileId);
      if (!file) return;
      const oldStatus = file.status;

      state = {
        ...state,
        files: state.files.map(f =>
          f.id === fileId
            ? { ...f, assignedDeclarantId: declarantId, declarationWorkStartedBy: undefined, declarationWorkStartedAt: undefined, status: 'ASSIGNED_TO_DECLARANT', updatedAt: new Date() }
            : f
        ),
      };

      const log: ActivityLog = {
        id: Math.random().toString(36).substr(2, 9),
        fileId,
        userId,
        action: 'DECLARANT_ASSIGNED',
        description: `Declarant assigned to file - All channels notified`,
        oldStatus,
        newStatus: 'ASSIGNED_TO_DECLARANT',
        createdAt: new Date(),
      };

      state = {
        ...state,
        activityLogs: [...state.activityLogs, log],
      };

      // Notify all channels
      if (typeof window !== 'undefined') {
        import('./notificationStore').then(({ useNotificationStore }) => {
          const notifStore = useNotificationStore.getState?.();
          if (notifStore?.notifyFileStatusChange) {
            const updatedFile = state.files.find(f => f.id === fileId);
            if (updatedFile) {
              notifStore.notifyFileStatusChange(updatedFile, oldStatus, 'ASSIGNED_TO_DECLARANT');
            }
          }
        });
      }

      notify();
    },

    assignOperationClerk: (fileId, clerkId, userId) => {
      const file = state.files.find(f => f.id === fileId);
      if (!file) return;
      const oldStatus = file.status;

      state = {
        ...state,
        files: state.files.map(f =>
          f.id === fileId
            ? { ...f, assignedOperationClerkId: clerkId, status: 'WAITING_FOR_RELEASE_ORDER', updatedAt: new Date() }
            : f
        ),
      };

      const log: ActivityLog = {
        id: Math.random().toString(36).substr(2, 9),
        fileId,
        userId,
        action: 'CLERK_ASSIGNED',
        description: `Operation clerk assigned to file - Status: WAITING FOR RELEASE ORDER`,
        oldStatus,
        newStatus: 'WAITING_FOR_RELEASE_ORDER',
        createdAt: new Date(),
      };

      state = {
        ...state,
        activityLogs: [...state.activityLogs, log],
      };

      // Notify all channels
      if (typeof window !== 'undefined') {
        import('./notificationStore').then(({ useNotificationStore }) => {
          const notifStore = useNotificationStore.getState?.();
          if (notifStore?.notifyFileStatusChange) {
            const updatedFile = state.files.find(f => f.id === fileId);
            if (updatedFile) {
              notifStore.notifyFileStatusChange(updatedFile, oldStatus, 'WAITING_FOR_RELEASE_ORDER');
            }
          }
        });
      }

      notify();
    },

    assignDriver: (fileId, driverId, userId) => {
      const file = state.files.find(f => f.id === fileId);
      if (!file) return;
      const oldStatus = file.status;

      state = {
        ...state,
        files: state.files.map(f =>
          f.id === fileId
            ? { ...f, assignedDriverId: driverId, driverAcceptedAt: new Date(), status: 'DRIVER_ASSIGNED', updatedAt: new Date() }
            : f
        ),
      };

      const log: ActivityLog = {
        id: Math.random().toString(36).substr(2, 9),
        fileId,
        userId,
        action: 'DRIVER_ASSIGNED',
        description: `Driver assigned to file - All channels notified`,
        oldStatus,
        newStatus: 'DRIVER_ASSIGNED',
        createdAt: new Date(),
      };

      state = {
        ...state,
        activityLogs: [...state.activityLogs, log],
      };

      // Notify all channels
      if (typeof window !== 'undefined') {
        import('./notificationStore').then(({ useNotificationStore }) => {
          const notifStore = useNotificationStore.getState?.();
          if (notifStore?.notifyFileStatusChange) {
            const updatedFile = state.files.find(f => f.id === fileId);
            if (updatedFile) {
              notifStore.notifyFileStatusChange(updatedFile, oldStatus, 'DRIVER_ASSIGNED');
            }
          }
        });
      }

      notify();
    },

    addDocument: (fileId, document) => {
      state = {
        ...state,
        files: state.files.map(f =>
          f.id === fileId
            ? { ...f, documents: [...f.documents, document], updatedAt: new Date() }
            : f
        ),
      };
      notify();
    },

    addComment: (fileId, userId, commentText) => {
      const log: ActivityLog = {
        id: Math.random().toString(36).substr(2, 9),
        fileId,
        userId,
        action: 'COMMENT_ADDED',
        description: commentText,
        createdAt: new Date(),
      };

      state = {
        ...state,
        activityLogs: [...state.activityLogs, log],
      };
      
      const file = state.files.find(f => f.id === fileId);
      if (file && typeof window !== 'undefined') {
        import('./notificationStore').then(({ useNotificationStore }) => {
          useNotificationStore.getState?.().notifyFileComment(file, userId);
        });
      }
      
      notify();
    },

    getFileById: (id) => {
      const file = state.files.find(f => f.id === id);
      if (file) {
        // Use the store's own getClientById method instead of the imported one
        const client = state.clients.find(c => c.id === file.clientId);
        return {
          ...file,
          client: client,
          assignedDeclarant: file.assignedDeclarantId ? getUserById(file.assignedDeclarantId) : undefined,
          assignedOperationClerk: file.assignedOperationClerkId ? getUserById(file.assignedOperationClerkId) : undefined,
          assignedDriver: file.assignedDriverId ? getUserById(file.assignedDriverId) : undefined,
        };
      }
      return undefined;
    },

    getFilesByStatus: (status) => {
      return state.files
        .filter(f => f.status === status)
        .map(f => ({
          ...f,
          client: state.clients.find(c => c.id === f.clientId), // Use store's clients
          assignedDeclarant: f.assignedDeclarantId ? getUserById(f.assignedDeclarantId) : undefined,
          assignedOperationClerk: f.assignedOperationClerkId ? getUserById(f.assignedOperationClerkId) : undefined,
          assignedDriver: f.assignedDriverId ? getUserById(f.assignedDriverId) : undefined,
        }));
    },

    getFilesByClient: (clientId) => {
      return state.files
        .filter(f => f.clientId === clientId)
        .map(f => ({
          ...f,
          client: state.clients.find(c => c.id === f.clientId), // Use store's clients
          assignedDeclarant: f.assignedDeclarantId ? getUserById(f.assignedDeclarantId) : undefined,
          assignedOperationClerk: f.assignedOperationClerkId ? getUserById(f.assignedOperationClerkId) : undefined,
          assignedDriver: f.assignedDriverId ? getUserById(f.assignedDriverId) : undefined,
        }));
    },

    getFilesByDeclarant: (declarantId) => {
      return state.files
        .filter(f => f.assignedDeclarantId === declarantId)
        .map(f => ({
          ...f,
          client: state.clients.find(c => c.id === f.clientId), // Use store's clients
          assignedDeclarant: f.assignedDeclarantId ? getUserById(f.assignedDeclarantId) : undefined,
          assignedOperationClerk: f.assignedOperationClerkId ? getUserById(f.assignedOperationClerkId) : undefined,
          assignedDriver: f.assignedDriverId ? getUserById(f.assignedDriverId) : undefined,
        }));
    },

    getFilesByOperationClerk: (clerkId) => {
      return state.files
        .filter(f => f.assignedOperationClerkId === clerkId)
        .map(f => ({
          ...f,
          client: state.clients.find(c => c.id === f.clientId), // Use store's clients
          assignedDeclarant: f.assignedDeclarantId ? getUserById(f.assignedDeclarantId) : undefined,
          assignedOperationClerk: f.assignedOperationClerkId ? getUserById(f.assignedOperationClerkId) : undefined,
          assignedDriver: f.assignedDriverId ? getUserById(f.assignedDriverId) : undefined,
        }));
    },

    addClient: (clientData) => {
      const newClient: Client = {
        id: Math.random().toString(36).substr(2, 9),
        ...clientData,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      state = {
        ...state,
        clients: [...state.clients, newClient],
      };
      notify();
      return newClient;
    },

    updateClient: (id, updates) => {
      const updatedClient = state.clients.find(client => client.id === id);
      if (!updatedClient) return undefined;
      const nextClient = { ...updatedClient, ...updates, updatedAt: new Date() };
      state = { ...state, clients: state.clients.map(client => client.id === id ? nextClient : client) };
      notify();
      return nextClient;
    },

    getClientById: (id) => {
      return state.clients.find(c => c.id === id);
    },

    getActivityLogs: (fileId) => {
      return state.activityLogs
        .filter(log => log.fileId === fileId)
        .map(log => ({
          ...log,
          user: getUserById(log.userId),
        }))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },
  };
};
