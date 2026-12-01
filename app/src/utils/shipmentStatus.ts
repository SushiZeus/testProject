import type { FileStatus, ShipmentFile } from '@/types';
import { isDeliveryWorkflowFile } from '@/utils/delivery';

const shipmentStatusLabels: Record<string, string> = {
  DECLARATION_DONE: 'Declaration Completed',
  OPERATIONS_DONE: 'Operations Completed',
  PERMITS_DONE: 'Permits Completed',
  WAITING_FOR_DECLARANT_CONFIRMATION: 'Awaiting confirmation by Declarant',
};

export const formatShipmentStatus = (status: string) =>
  shipmentStatusLabels[status] || status.replaceAll('_', ' ');

type ShipmentStatusFields = Pick<
  ShipmentFile,
  | 'status'
  | 'operationsDoneAt'
  | 'requiredPermits'
  | 'permitInvoiceUrl'
  | 'permitPaymentsDoneAt'
  | 'permitPaymentFlow'
  | 'permitsDoneAt'
  | 'permitDocumentUrl'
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
  | 'doPaymentRequestPaidAt'
  | 'doChargesPaidAt'
  | 'portChargesPayment'
  | 'swissportChargesPayment'
  | 'additionalCharges'
  | 'additionalChargesDecision'
  | 'deliveryOrderChargesPayment'
  | 'deliveryOrderApplicationPayment'
>;

export const hasPortChargesRequest = (file: Pick<ShipmentFile, 'portChargesUrl' | 'portChargesAmount'>) =>
  !!file.portChargesUrl || (typeof file.portChargesAmount === 'number' && file.portChargesAmount > 0);

export const hasSwissportChargesRequest = (file: Pick<ShipmentFile, 'swissportChargesUrl' | 'swissportChargesAmount'>) =>
  !!file.swissportChargesUrl || (typeof file.swissportChargesAmount === 'number' && file.swissportChargesAmount > 0);

export const isSwissportChargesPaid = (file: Pick<ShipmentFile, 'swissportChargesPaidAt' | 'swissportChargesPayment'>) =>
  !!file.swissportChargesPaidAt || !!file.swissportChargesPayment?.operationsPaymentConfirmedAt;

export const isDeclarationClientPaymentAwaitingConfirmation = (flow?: ShipmentFile['taxPaymentFlow'] | ShipmentFile['wharfagePaymentFlow']) =>
  flow?.status === 'CLIENT_PROOF_SUBMITTED' ||
  (flow?.status === 'CLIENT_PAYMENT_PENDING' && (!!flow.clientPaymentProofUrl || !!flow.clientPaidAt));

/** Returns the highest-priority outstanding clearance milestone for display. */
export function getShipmentDisplayStatus(file: ShipmentStatusFields): FileStatus {
  if (file.taxDocumentUrl && !file.taxPaymentConfirmed && isDeclarationClientPaymentAwaitingConfirmation(file.taxPaymentFlow)) {
    return 'WAITING_FOR_DECLARANT_CONFIRMATION';
  }
  if (file.transportMode === 'SEA' && file.wharfageDocumentUrl && !file.wharfagePaymentConfirmed && isDeclarationClientPaymentAwaitingConfirmation(file.wharfagePaymentFlow)) {
    return 'WAITING_FOR_DECLARANT_CONFIRMATION';
  }
  const permitsCompleted = !!file.permitsDoneAt || file.status === 'PERMITS_DONE' || file.status === 'OPERATIONS_DONE';
  if (file.requiredPermits?.length && !permitsCompleted) return 'WAITING_FOR_PERMITS';
  if (file.transportMode === 'SEA' && hasPortChargesRequest(file) && !file.portChargesPaidAt && file.status !== 'PORT_CHARGES_PAID' && file.status !== 'OPERATIONS_DONE') {
    return 'WAITING_FOR_PORT_CHARGES_PAYMENT';
  }
  if (file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && !isSwissportChargesPaid(file) && !isDeliveryWorkflowFile(file)) {
    return 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT';
  }
  if (file.transportMode === 'AIR' && isSwissportChargesPaid(file) && !isDeliveryWorkflowFile(file)) {
    return 'SWISSPORT_CHARGES_PAID';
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
  const taxAwaitingConfirmation = !!file.taxDocumentUrl && !file.taxPaymentConfirmed && isDeclarationClientPaymentAwaitingConfirmation(file.taxPaymentFlow);
  const wharfageAwaitingConfirmation = file.transportMode === 'SEA' && !!file.wharfageDocumentUrl && !file.wharfagePaymentConfirmed && isDeclarationClientPaymentAwaitingConfirmation(file.wharfagePaymentFlow);
  const mainStatus = taxAwaitingConfirmation || wharfageAwaitingConfirmation ? 'WAITING_FOR_DECLARANT_CONFIRMATION' : file.status;
  const airSeaOnlyStatuses = new Set([
    'WAITING_FOR_DELIVERY_ORDER', 'PROCESSING_DELIVERY_ORDER', 'WAITING_FOR_DO_PAYMENT',
    'DELIVERY_ORDER_PAYMENTS_DONE', 'WAITING_FOR_DELIVERY_ORDER_SUBMISSION',
    'DELIVERY_ORDER_SUBMITTED', 'DELIVERY_ORDER_READY', 'DELIVERY_ORDER_COLLECTED',
  ]);
  addStatus(file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && !isSwissportChargesPaid(file) && normalizeStatus(mainStatus) === 'SWISSPORT_CHARGES_PAID'
    ? 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT'
    : file.transportMode === 'AIR' && isSwissportChargesPaid(file) && normalizeStatus(mainStatus) === 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT'
    ? 'SWISSPORT_CHARGES_PAID'
    : file.transportMode === 'AIR' && airSeaOnlyStatuses.has(mainStatus)
      ? file.releaseOrderUrl ? 'RELEASE_ORDER_RECEIVED' : 'WAITING_FOR_RELEASE_ORDER'
      : mainStatus);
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
  } else if (file.operationsDoneAt || isDeliveryWorkflowFile(file)) {
    addStatus('MOVED_TO_DELIVERY');
  } else if (file.declarationDoneAt || operationsStatuses.has(file.status)) {
    addStatus('MOVED_TO_OPERATIONS');
  }
  const declarationPaymentStage = (status?: string) => {
    if (!status || status === 'PAID') return undefined;
    if (status === 'PENDING_DECLARATION_MANAGER') return 'PENDING DECLARATION MANAGER';
    if (status === 'PENDING_CONTACT_PERSON') return file.transportMode === 'AIR' ? 'PENDING DOCUMENTATION OFFICER' : 'PENDING ASSIGNED DECLARANT';
    if (status === 'CLIENT_PAYMENT_PENDING') return 'WAITING FOR CLIENT PAYMENT';
    if (status === 'CLIENT_PROOF_SUBMITTED') return 'AWAITING DECLARANT CONFIRMATION';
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
      OFFICE_PENDING_OPERATIONS: 'PENDING OPERATIONS MANAGER',
      OFFICE_PENDING_COO: 'PENDING COO',
      OFFICE_PENDING_FINANCE: 'PENDING FINANCE MANAGER',
      OFFICE_ON_QUEUE: 'ON FINANCE QUEUE · FINANCE MANAGER',
      OFFICE_READY_FOR_CASHIER: 'PENDING CASHIER',
    };
    return stages[status] || status.replaceAll('_', ' ');
  };
  const addChargePaymentStatus = (title: string, status?: string) => {
    if (status === 'PAID') {
      addStatus(`${title} · PENDING OPERATIONS CLERK CONFIRMATION`);
      return;
    }
    const stage = chargePaymentStage(status);
    if (stage) addStatus(`${title} · ${stage}`);
  };

  if (file.taxDocumentUrl && !file.taxPaymentConfirmed && !taxAwaitingConfirmation) {
    addStatus('WAITING_FOR_TAX_PAYMENT');
    const stage = declarationPaymentStage(file.taxPaymentFlow?.status);
    if (stage) addStatus(`TAX · ${stage}`);
  }
  if (taxAwaitingConfirmation) addStatus('TAX · AWAITING DECLARANT CONFIRMATION');
  if (file.taxPaymentConfirmed || file.taxPaymentFlow?.status === 'PAID') addStatus('TAX_PAID');
  if (file.wharfagePaymentConfirmed || file.wharfagePaymentFlow?.status === 'PAID') addStatus('WHARFAGE_PAID');

  const permitPaymentStage = (status?: string) => {
    if (!status || status === 'PAID' || status === 'PAYMENT_REFLECTED') return undefined;
    const stages: Record<string, string> = {
      PENDING_CONTACT_PERSON: 'PENDING CONTACT PERSON',
      CLIENT_PAYMENT_PENDING: 'WAITING FOR CLIENT PAYMENT',
      CLIENT_PROOF_SUBMITTED: 'AWAITING PERMITS CLERK CONFIRMATION',
      OFFICE_PAYMENT_AWAITING_REFLECTION: 'AWAITING PERMITS CLERK REFLECTION',
      OFFICE_PENDING_OPERATIONS: 'PENDING OPERATIONS MANAGER',
      OFFICE_PENDING_COO: 'PENDING COO',
      OFFICE_PENDING_FINANCE: 'PENDING FINANCE MANAGER',
      OFFICE_ON_QUEUE: 'ON FINANCE QUEUE · FINANCE MANAGER',
      OFFICE_READY_FOR_CASHIER: 'PENDING CASHIER',
      REJECTED: 'REJECTED · RESUBMISSION REQUIRED',
    };
    return stages[status] || status.replaceAll('_', ' ');
  };
  const permitFlows = (file.requiredPermits || [])
    .filter((permit) => !!permit.invoiceUrl && (!permit.paidAt || ['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(permit.paymentFlow?.status || '')))
    .map((permit) => ({ name: permit.name, status: permit.paymentFlow?.status || 'PENDING_CONTACT_PERSON' }));
  if (!permitFlows.length && file.permitInvoiceUrl && file.status !== 'PERMIT_PAYMENTS_DONE' && file.permitPaymentFlow?.status !== 'PAID') {
    permitFlows.push({ name: 'Permit', status: file.permitPaymentFlow?.status || 'PENDING_CONTACT_PERSON' });
  }
  permitFlows.forEach(({ name, status }) => {
    const stage = permitPaymentStage(status);
    if (stage) addStatus(`${name.toUpperCase()} PAYMENT · ${stage}`);
  });

  if (file.transportMode === 'SEA') {
    if (file.taxPaymentConfirmed && !file.wharfageDocumentUrl) {
      addStatus('WAITING_FOR_WHARFAGE_CHARGES');
    } else if (file.wharfageDocumentUrl && !file.wharfagePaymentConfirmed && !wharfageAwaitingConfirmation) {
      addStatus('WAITING_FOR_WHARFAGE_PAYMENT');
      const stage = declarationPaymentStage(file.wharfagePaymentFlow?.status);
      if (stage) addStatus(`WHARFAGE · ${stage}`);
    }
    if (wharfageAwaitingConfirmation) addStatus('WHARFAGE · AWAITING DECLARANT CONFIRMATION');
  }

  const permitsCompleted = !!file.permitsDoneAt || file.status === 'PERMITS_DONE' || file.status === 'OPERATIONS_DONE';
  if (file.permitsDoneAt && file.status !== 'PERMITS_DONE') addStatus('PERMITS_DONE');
  if ((file.requiredPermits || []).some((permit) => !!permit.permitUrl) || !!file.permitDocumentUrl) addStatus('PERMITS_UPLOADED');
  if (file.requiredPermits?.length && !permitsCompleted) addStatus('WAITING_FOR_PERMITS');

  if (file.releaseOrderUrl) addStatus('RELEASE_ORDER_UPLOADED');
  if (file.transportMode === 'SEA' && file.deliveryOrderDocumentUrl) addStatus('DELIVERY_ORDER_UPLOADED');
  if (file.portChargesPaidAt || file.portChargesPayment?.operationsPaymentConfirmedAt) addStatus('PORT_CHARGES_PAID');
  if (file.doPaymentRequestPaidAt || file.deliveryOrderApplicationPayment?.operationsPaymentConfirmedAt) addStatus('DELIVERY_ORDER_PAYMENT_PAID');
  if (file.doChargesPaidAt || file.deliveryOrderChargesPayment?.operationsPaymentConfirmedAt) addStatus('DELIVERY_ORDER_CHARGES_PAID');

  if (file.transportMode === 'SEA' && hasPortChargesRequest(file) && !file.portChargesPaidAt && file.status !== 'PORT_CHARGES_PAID') {
    addStatus('WAITING_FOR_PORT_CHARGES_PAYMENT');
  }
  if (file.transportMode === 'AIR' && hasSwissportChargesRequest(file) && !isSwissportChargesPaid(file) && !isDeliveryWorkflowFile(file)) {
    addStatus('WAITING_FOR_SWISSPORT_CHARGES_PAYMENT');
  }
  if (file.transportMode === 'AIR' && isSwissportChargesPaid(file) && !isDeliveryWorkflowFile(file)) addStatus('SWISSPORT_CHARGES_PAID');
  if (file.transportMode === 'AIR' && isSwissportChargesPaid(file)) addStatus('SWISSPORT_CHARGES_PAID');
  addChargePaymentStatus('PORT CHARGES', file.portChargesPaidAt || file.portChargesPayment?.operationsPaymentConfirmedAt ? undefined : file.portChargesPayment?.status);
  addChargePaymentStatus('SWISSPORT CHARGES', file.swissportChargesPaidAt || file.swissportChargesPayment?.operationsPaymentConfirmedAt ? undefined : file.swissportChargesPayment?.status);
  addChargePaymentStatus('DELIVERY ORDER CHARGES', file.doChargesPaidAt || file.deliveryOrderChargesPayment?.operationsPaymentConfirmedAt ? undefined : file.deliveryOrderChargesPayment?.status);
  for (const charge of file.additionalCharges || []) {
    const title = charge.type.replaceAll('_', ' ');
    if (charge.paymentFlow?.operationsPaymentConfirmedAt) addStatus(`${title} · PAID`);
    else addChargePaymentStatus(title, charge.paymentFlow?.status);
  }
  if (file.transportMode === 'SEA') {
    if (file.releaseOrderUrl && !file.deliveryOrderDocumentUrl) addStatus('WAITING_FOR_DELIVERY_ORDER');
    if (file.doPaymentRequestInvoiceUrl && file.doPaymentRequestStatus === 'PENDING') addStatus('WAITING_FOR_DO_PAYMENT');
    addChargePaymentStatus('DELIVERY ORDER CHARGES', file.deliveryOrderChargesPayment?.status);
    if (!file.doPaymentRequestPaidAt && !file.deliveryOrderApplicationPayment?.operationsPaymentConfirmedAt) {
      addChargePaymentStatus('DELIVERY ORDER PAYMENT', file.deliveryOrderApplicationPayment?.status);
    }
  }

  if (file.transportMode === 'AIR' && !isSwissportChargesPaid(file)) addChargePaymentStatus('SWISSPORT CHARGES', file.swissportChargesPayment?.status);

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
          : status === 'CLIENT_PROOF_SUBMITTED' ? 'Declarant or Declaration Manager payment confirmation'
            : status === 'OFFICE_PENDING_COO' ? 'COO approval'
              : status === 'OFFICE_PENDING_FINANCE' ? 'Finance Manager payment decision'
                : status === 'OFFICE_ON_QUEUE' ? 'Finance Manager release or payment'
                  : status === 'OFFICE_READY_FOR_CASHIER' ? 'Cashier payment confirmation'
                  : undefined;
    if (next) actions.push(`${title}: waiting for ${next}.`);
  };
  const chargeAction = (title: string, status?: string) => {
    const next = status === 'PAID' ? 'assigned Operations Clerk payment confirmation'
      : status === 'PENDING_CONTACT_PERSON' ? 'Contact Person payer selection'
      : status === 'CLIENT_PAYMENT_PENDING' ? 'Contact Person attaches payment proof and marks paid'
      : status === 'REJECTED' ? 'Contact Person request resubmission after rejection'
      : status === 'OFFICE_PENDING_OPERATIONS' ? 'Operations Manager approval'
        : status === 'OFFICE_PENDING_COO' ? 'COO approval'
          : status === 'OFFICE_PENDING_FINANCE' ? 'Finance Manager payment decision'
            : status === 'OFFICE_ON_QUEUE' ? 'Finance Manager release or payment'
              : status === 'OFFICE_READY_FOR_CASHIER' ? 'Cashier payment confirmation'
                : undefined;
    if (next) actions.push(`${title}: waiting for ${next}.`);
  };

  const permitPaymentAction = (name: string, status?: string) => {
    const next = status === 'PENDING_CONTACT_PERSON' ? 'Contact Person payer selection'
      : status === 'CLIENT_PAYMENT_PENDING' ? 'Contact Person client payment confirmation'
        : status === 'CLIENT_PROOF_SUBMITTED' ? 'Permits Clerk payment reflected confirmation'
          : status === 'OFFICE_PAYMENT_AWAITING_REFLECTION' ? 'Permits Clerk payment reflected confirmation'
          : status === 'OFFICE_PENDING_OPERATIONS' ? 'Operations Manager approval'
            : status === 'OFFICE_PENDING_COO' ? 'COO approval'
              : status === 'OFFICE_PENDING_FINANCE' ? 'Finance Manager payment decision'
                : status === 'OFFICE_ON_QUEUE' ? 'Finance Manager release or payment'
                  : status === 'OFFICE_READY_FOR_CASHIER' ? 'Cashier payment confirmation'
                    : status === 'REJECTED' ? 'request resubmission after rejection'
                      : undefined;
    if (next) actions.push(`${name} permit payment: waiting for ${next}.`);
  };

  declarationAction('Tax', isDeclarationClientPaymentAwaitingConfirmation(file.taxPaymentFlow) ? 'CLIENT_PROOF_SUBMITTED' : file.taxPaymentFlow?.status);
  declarationAction('Wharfage', isDeclarationClientPaymentAwaitingConfirmation(file.wharfagePaymentFlow) ? 'CLIENT_PROOF_SUBMITTED' : file.wharfagePaymentFlow?.status);
  const permitActionFlows = (file.requiredPermits || [])
    .filter((permit) => !!permit.invoiceUrl && (!permit.paidAt || ['CLIENT_PROOF_SUBMITTED', 'OFFICE_PAYMENT_AWAITING_REFLECTION'].includes(permit.paymentFlow?.status || '')))
    .map((permit) => ({ name: permit.name, status: permit.paymentFlow?.status || 'PENDING_CONTACT_PERSON' }));
  if (!permitActionFlows.length && file.permitInvoiceUrl && file.status !== 'PERMIT_PAYMENTS_DONE' && file.permitPaymentFlow?.status !== 'PAID') {
    permitActionFlows.push({ name: 'Permit', status: file.permitPaymentFlow?.status || 'PENDING_CONTACT_PERSON' });
  }
  permitActionFlows.forEach(({ name, status }) => permitPaymentAction(name, status));
  chargeAction('Port charges', file.portChargesPaidAt || file.portChargesPayment?.operationsPaymentConfirmedAt ? undefined : file.portChargesPayment?.status);
  if (!isSwissportChargesPaid(file)) chargeAction('Swissport charges', file.swissportChargesPayment?.status);
  (file.additionalCharges || []).forEach((charge) => chargeAction(charge.type.replaceAll('_', ' '), charge.paymentFlow?.operationsPaymentConfirmedAt ? undefined : charge.paymentFlow?.status));
  if (file.transportMode === 'SEA') {
    chargeAction('Delivery Order charges', file.doChargesPaidAt || file.deliveryOrderChargesPayment?.operationsPaymentConfirmedAt ? undefined : file.deliveryOrderChargesPayment?.status);
    chargeAction('Delivery Order payment', file.doPaymentRequestPaidAt || file.deliveryOrderApplicationPayment?.operationsPaymentConfirmedAt ? undefined : file.deliveryOrderApplicationPayment?.status);
  }

  if (actions.length) return actions;
  const fallbackStatus = getShipmentDisplayStatus(file);
  const fallback = fallbackStatus === 'WAITING_FOR_DECLARATION' ? 'Waiting for Declaration Manager to assign a declarant.'
    : fallbackStatus === 'ASSIGNED_TO_DECLARANT' ? 'Declarant is processing the declaration.'
      : fallbackStatus === 'WAITING_FOR_FINAL_ASSESSMENT' ? 'Waiting for the declaration team to complete the final assessment.'
      : fallbackStatus === 'WAITING_FOR_TAX_PAYMENT' ? 'Waiting for tax payer selection or payment request.'
        : fallbackStatus === 'WAITING_FOR_WHARFAGE_PAYMENT' || fallbackStatus === 'WAITING_FOR_WHARFAGE_CHARGES' ? 'Waiting for Wharfage payer selection or payment request.'
      : fallbackStatus === 'WAITING_FOR_PERMITS' || fallbackStatus === 'WAITING_FOR_PERMIT' ? 'Waiting for the Permits Clerk to provide the required permits.'
            : fallbackStatus === 'WAITING_FOR_PORT_CHARGES_PAYMENT' ? 'Waiting for Port charges payment.'
              : fallbackStatus === 'WAITING_FOR_SWISSPORT_CHARGES_PAYMENT' ? 'Waiting for Swissport charges payment.'
      : file.transportMode === 'SEA' && fallbackStatus === 'WAITING_FOR_DELIVERY_ORDER' ? 'Waiting for the Shipping Line Clerk to provide the Delivery Order.'
                  : fallbackStatus === 'WAITING_FOR_DO_PAYMENT' ? 'Waiting for Delivery Order payment confirmation.'
        : fallbackStatus === 'READY_FOR_OPERATIONS' ? 'Ready for Operations Manager to assign a clerk.'
          : fallbackStatus === 'SWISSPORT_CHARGES_PAID' ? 'Swissport payment confirmed.'
            : undefined;
  return fallback ? [fallback] : [];
}
