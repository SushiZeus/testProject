import type { FileStatus, ShipmentFile } from '@/types';

type ShipmentStatusFields = Pick<
  ShipmentFile,
  | 'status'
  | 'requiredPermits'
  | 'permitsDoneAt'
  | 'transportMode'
  | 'taxDocumentUrl'
  | 'taxPaymentConfirmed'
  | 'taxPaymentFlow'
  | 'wharfageDocumentUrl'
  | 'wharfagePaymentConfirmed'
  | 'wharfagePaymentFlow'
  | 'declarationDoneAt'
  | 'portChargesUrl'
  | 'portChargesAmount'
  | 'portChargesPaidAt'
  | 'swissportChargesUrl'
  | 'swissportChargesAmount'
  | 'swissportChargesPaidAt'
  | 'releaseOrderUrl'
  | 'deliveryOrderDocumentUrl'
  | 'doPaymentRequestInvoiceUrl'
  | 'doPaymentRequestStatus'
  | 'portChargesPayment'
  | 'swissportChargesPayment'
  | 'deliveryOrderChargesPayment'
  | 'deliveryOrderApplicationPayment'
>;

export const hasPortChargesRequest = (file: Pick<ShipmentFile, 'portChargesUrl' | 'portChargesAmount'>) =>
  !!file.portChargesUrl || (typeof file.portChargesAmount === 'number' && file.portChargesAmount > 0);

export const hasSwissportChargesRequest = (file: Pick<ShipmentFile, 'swissportChargesUrl' | 'swissportChargesAmount'>) =>
  !!file.swissportChargesUrl || (typeof file.swissportChargesAmount === 'number' && file.swissportChargesAmount > 0);

/** Returns the highest-priority outstanding clearance milestone for display. */
export function getShipmentDisplayStatus(file: ShipmentStatusFields): FileStatus {
  const permitsCompleted = !!file.permitsDoneAt || file.status === 'PERMITS_DONE' || file.status === 'OPERATIONS_DONE';
  if (file.requiredPermits?.length && !permitsCompleted) return 'WAITING_FOR_PERMITS';
  if (file.transportMode === 'SEA' && hasPortChargesRequest(file) && !file.portChargesPaidAt && file.status !== 'PORT_CHARGES_PAID' && file.status !== 'OPERATIONS_DONE') {
    return 'WAITING_FOR_PORT_CHARGES_PAYMENT';
  }
  if (file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && !file.swissportChargesPaidAt && file.status !== 'SWISSPORT_CHARGES_PAID' && file.status !== 'OPERATIONS_DONE') {
    return 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT';
  }
  if (file.transportMode === 'AIR' && ['WAITING_FOR_DELIVERY_ORDER', 'PROCESSING_DELIVERY_ORDER', 'WAITING_FOR_DO_PAYMENT', 'DELIVERY_ORDER_PAYMENTS_DONE', 'WAITING_FOR_DELIVERY_ORDER_SUBMISSION', 'DELIVERY_ORDER_SUBMITTED', 'DELIVERY_ORDER_READY', 'DELIVERY_ORDER_COLLECTED'].includes(file.status)) {
    return file.releaseOrderUrl ? 'RELEASE_ORDER_RECEIVED' : 'WAITING_FOR_RELEASE_ORDER';
  }
  return file.status;
}

/** Returns the current file status plus any parallel milestones still in progress. */
export function getShipmentDisplayStatuses(file: ShipmentStatusFields): string[] {
  const statusAliases: Record<string, string> = {
    WAITING_FOR_PERMIT: 'WAITING_FOR_PERMITS',
    WAITING_FOR_PORT_PAYMENT: 'WAITING_FOR_PORT_CHARGES_PAYMENT',
    WAITING_FOR_SWISSPORT_PAYMENTS: 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT',
  };
  const normalizeStatus = (status: string) => statusAliases[status] || status;
  const statuses = new Set<string>();
  const addStatus = (status: string) => statuses.add(normalizeStatus(status));
  const airSeaOnlyStatuses = new Set([
    'WAITING_FOR_DELIVERY_ORDER', 'PROCESSING_DELIVERY_ORDER', 'WAITING_FOR_DO_PAYMENT',
    'DELIVERY_ORDER_PAYMENTS_DONE', 'WAITING_FOR_DELIVERY_ORDER_SUBMISSION',
    'DELIVERY_ORDER_SUBMITTED', 'DELIVERY_ORDER_READY', 'DELIVERY_ORDER_COLLECTED',
  ]);
  addStatus(file.transportMode === 'AIR' && airSeaOnlyStatuses.has(file.status)
    ? file.releaseOrderUrl ? 'RELEASE_ORDER_RECEIVED' : 'WAITING_FOR_RELEASE_ORDER'
    : file.status);
  const operationsStatuses = new Set([
    'READY_FOR_OPERATIONS',
    'WAITING_FOR_PERMIT',
    'WAITING_FOR_PERMITS',
    'PERMITS_DONE',
    'WAITING_FOR_RELEASE_ORDER',
    'RECEIVED_BY_CLERK',
    'CLERK_WORKING_ON_FILE',
    'SHIPMENT_UNDER_VERIFICATION',
    'RELEASE_ORDER_UPLOADED',
    'RELEASE_ORDER_RECEIVED',
    'WAITING_FOR_DELIVERY_ORDER',
    'PROCESSING_DELIVERY_ORDER',
    'WAITING_FOR_DO_PAYMENT',
    'DELIVERY_ORDER_PAYMENTS_DONE',
    'DELIVERY_ORDER_SUBMITTED',
    'DELIVERY_ORDER_READY',
    'DELIVERY_ORDER_COLLECTED',
    'PORT_CHARGES_PAID',
    'SWISSPORT_CHARGES_PAID',
    'CARGO_CLEARED',
    'OPERATIONS_DONE',
    'VERIFICATION_FORM_PENDING',
    'VERIFICATION_FORM_COMPLETED',
    'DRIVER_REQUESTED',
    'DRIVER_ASSIGNED',
    'DRIVER_COLLECTING_CARGO',
    'CARGO_COLLECTED_FROM_ICD',
    'CARGO_COLLECTED_FROM_AIRPORT',
    'DELIVERED_TO_CLIENT',
    'COMPLETED',
  ]);
  if (file.status === 'OPERATIONS_DONE') {
    addStatus('MOVED_TO_DELIVERY');
  } else if (file.declarationDoneAt || operationsStatuses.has(file.status)) {
    addStatus('MOVED_TO_OPERATIONS');
  }
  const declarationPaymentStage = (status?: string) => {
    if (!status || status === 'PAID') return undefined;
    if (status === 'PENDING_DECLARATION_MANAGER') return 'PENDING DECLARATION MANAGER';
    if (status === 'PENDING_CONTACT_PERSON') return file.transportMode === 'AIR' ? 'PENDING DOCUMENTATION OFFICER' : 'PENDING ASSIGNED DECLARANT';
    if (status === 'CLIENT_PAYMENT_PENDING') return 'WAITING FOR CLIENT PAYMENT';
    if (status === 'CLIENT_PROOF_SUBMITTED') return 'PENDING DECLARATION CONFIRMATION';
    if (status === 'OFFICE_PENDING_COO') return 'PENDING COO';
    if (status === 'OFFICE_PENDING_FINANCE') return 'PENDING FINANCE MANAGER';
    if (status === 'OFFICE_ON_QUEUE') return 'ON PAYMENT QUEUE · FINANCE MANAGER';
    if (status === 'OFFICE_READY_FOR_CASHIER') return 'PENDING CASHIER';
    return status.replaceAll('_', ' ');
  };
  const chargePaymentStage = (status?: string) => {
    if (!status || status === 'PAID') return undefined;
    const stages: Record<string, string> = {
      PENDING_CONTACT_PERSON: 'PENDING CONTACT PERSON',
      CLIENT_PAYMENT_PENDING: 'WAITING FOR CLIENT PAYMENT',
      CLIENT_PROOF_SUBMITTED: 'PENDING · PAYMENTS REFLECTED',
      OFFICE_PENDING_OPERATIONS: 'PENDING OPERATIONS MANAGER',
      OFFICE_PENDING_COO: 'PENDING COO',
      OFFICE_PENDING_FINANCE: 'PENDING FINANCE MANAGER',
      OFFICE_ON_QUEUE: 'ON FINANCE QUEUE · FINANCE MANAGER',
      OFFICE_READY_FOR_CASHIER: 'PENDING CASHIER',
    };
    return stages[status] || status.replaceAll('_', ' ');
  };
  const addChargePaymentStatus = (title: string, status?: string) => {
    const stage = chargePaymentStage(status);
    if (stage) addStatus(`${title} · ${stage}`);
  };

  if (file.taxDocumentUrl && !file.taxPaymentConfirmed) {
    addStatus('WAITING_FOR_TAX_PAYMENT');
    const stage = declarationPaymentStage(file.taxPaymentFlow?.status);
    if (stage) addStatus(`TAX · ${stage}`);
  }

  if (file.transportMode === 'SEA') {
    if (file.taxPaymentConfirmed && !file.wharfageDocumentUrl) {
      addStatus('WAITING_FOR_WHARFAGE_CHARGES');
    } else if (file.wharfageDocumentUrl && !file.wharfagePaymentConfirmed) {
      addStatus('WAITING_FOR_WHARFAGE_PAYMENT');
      const stage = declarationPaymentStage(file.wharfagePaymentFlow?.status);
      if (stage) addStatus(`WHARFAGE · ${stage}`);
    }
  }

  const permitsCompleted = !!file.permitsDoneAt || file.status === 'PERMITS_DONE' || file.status === 'OPERATIONS_DONE';
  if (file.requiredPermits?.length && !permitsCompleted) addStatus('WAITING_FOR_PERMITS');

  if (file.transportMode === 'SEA' && hasPortChargesRequest(file) && !file.portChargesPaidAt && file.status !== 'PORT_CHARGES_PAID' && file.status !== 'OPERATIONS_DONE') {
    addStatus('WAITING_FOR_PORT_CHARGES_PAYMENT');
  }
  if (file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && !file.swissportChargesPaidAt && file.status !== 'SWISSPORT_CHARGES_PAID' && file.status !== 'OPERATIONS_DONE') {
    addStatus('WAITING_FOR_SWISSPORT_CHARGES_PAYMENT');
  }
  if (file.transportMode === 'SEA') {
    if (file.releaseOrderUrl && !file.deliveryOrderDocumentUrl) addStatus('WAITING_FOR_DELIVERY_ORDER');
    if (file.doPaymentRequestInvoiceUrl && file.doPaymentRequestStatus === 'PENDING') addStatus('WAITING_FOR_DO_PAYMENT');
    addChargePaymentStatus('DELIVERY ORDER CHARGES', file.deliveryOrderChargesPayment?.status);
    addChargePaymentStatus('DELIVERY ORDER PAYMENT', file.deliveryOrderApplicationPayment?.status);
  }

  addChargePaymentStatus('SWISSPORT CHARGES', file.swissportChargesPayment?.status);

  return [...statuses];
}

/** Describes the actor or action currently awaited across all payment requests on a file. */
export function getShipmentPendingActions(file: ShipmentStatusFields): string[] {
  const actions: string[] = [];
  const declarationAction = (title: string, status?: string) => {
    const next = status === 'PENDING_DECLARATION_MANAGER' ? 'Declaration Manager approval'
      : status === 'PENDING_CONTACT_PERSON' ? (file.transportMode === 'AIR' ? 'Documentation Officer payer selection' : 'Assigned Declarant payer selection')
        : status === 'REJECTED' ? 'work owner resubmission after rejection'
        : status === 'CLIENT_PAYMENT_PENDING' ? 'contact person payment confirmation (proof optional)'
          : status === 'CLIENT_PROOF_SUBMITTED' ? 'declaration clerk/declarant or manager payment confirmation'
            : status === 'OFFICE_PENDING_COO' ? 'COO approval'
              : status === 'OFFICE_PENDING_FINANCE' ? 'Finance Manager payment decision'
                : status === 'OFFICE_ON_QUEUE' ? 'Finance Manager release or payment'
                  : status === 'OFFICE_READY_FOR_CASHIER' ? 'Cashier payment confirmation'
                  : undefined;
    if (next) actions.push(`${title}: waiting for ${next}.`);
  };
  const chargeAction = (title: string, status?: string) => {
    const next = status === 'PENDING_CONTACT_PERSON' ? 'Contact Person payer selection'
      : status === 'CLIENT_PAYMENT_PENDING' ? 'Contact Person payment confirmation (proof optional)'
        : status === 'CLIENT_PROOF_SUBMITTED' ? 'Operations payment reflection confirmation'
      : status === 'REJECTED' ? 'Contact Person request resubmission after rejection'
      : status === 'OFFICE_PENDING_OPERATIONS' ? 'Operations Manager approval'
        : status === 'OFFICE_PENDING_COO' ? 'COO approval'
          : status === 'OFFICE_PENDING_FINANCE' ? 'Finance Manager payment decision'
            : status === 'OFFICE_ON_QUEUE' ? 'Finance Manager release or payment'
              : status === 'OFFICE_READY_FOR_CASHIER' ? 'Cashier payment confirmation'
                : undefined;
    if (next) actions.push(`${title}: waiting for ${next}.`);
  };

  declarationAction('Tax', file.taxPaymentFlow?.status);
  declarationAction('Wharfage', file.wharfagePaymentFlow?.status);
  chargeAction('Port charges', file.portChargesPayment?.status);
  chargeAction('Swissport charges', file.swissportChargesPayment?.status);
  if (file.transportMode === 'SEA') {
    chargeAction('Delivery Order charges', file.deliveryOrderChargesPayment?.status);
    chargeAction('Delivery Order payment', file.deliveryOrderApplicationPayment?.status);
  }

  if (actions.length) return actions;
  const fallback = file.status === 'WAITING_FOR_DECLARATION' ? 'Waiting for Declaration Manager to assign a declarant.'
    : file.status === 'ASSIGNED_TO_DECLARANT' ? 'Declarant is processing the declaration.'
      : file.status === 'WAITING_FOR_FINAL_ASSESSMENT' ? 'Waiting for the declaration team to complete the final assessment.'
      : file.status === 'WAITING_FOR_TAX_PAYMENT' ? 'Waiting for tax payer selection or payment request.'
        : file.status === 'WAITING_FOR_WHARFAGE_PAYMENT' || file.status === 'WAITING_FOR_WHARFAGE_CHARGES' ? 'Waiting for Wharfage payer selection or payment request.'
      : file.status === 'WAITING_FOR_PERMITS' || file.status === 'WAITING_FOR_PERMIT' ? 'Waiting for the Permits Clerk to provide the required permits.'
            : file.status === 'WAITING_FOR_PORT_CHARGES_PAYMENT' ? 'Waiting for Port charges payment.'
              : file.status === 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT' ? 'Waiting for Swissport charges payment.'
      : file.transportMode === 'SEA' && file.status === 'WAITING_FOR_DELIVERY_ORDER' ? 'Waiting for the Shipping Line Clerk to provide the Delivery Order.'
                  : file.status === 'WAITING_FOR_DO_PAYMENT' ? 'Waiting for Delivery Order payment confirmation.'
        : file.status === 'READY_FOR_OPERATIONS' ? 'Ready for Operations Manager to assign a clerk.'
          : file.status === 'SWISSPORT_CHARGES_PAID' ? 'Ready for delivery arrangements.'
            : undefined;
  return fallback ? [fallback] : [];
}
