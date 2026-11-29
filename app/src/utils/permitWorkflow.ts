import type { ShipmentFile } from '@/types';

export const hasPermitWorkflow = (file: ShipmentFile) =>
  !!file.requiredPermits?.length || !!file.permitInvoiceUrl || !!file.permitDocumentUrl;

export const permitsReadyToProceed = (file: ShipmentFile) => {
  if (file.requiredPermits?.length) {
    return file.requiredPermits.every((permit) => {
      if (permit.permitAvailable === false || permit.invoiceUrl) {
        return !!permit.paidAt || permit.paymentFlow?.status === 'PAID';
      }
      return !!permit.permitUrl && !!permit.permitApprovedAt;
    });
  }
  return file.status === 'PERMIT_PAYMENTS_DONE' || !!file.permitPaymentsDoneAt || file.permitPaymentFlow?.status === 'PAID';
};

export const permitsAlreadyCompleted = (file: ShipmentFile) =>
  !!file.permitsDoneAt || file.status === 'PERMITS_DONE' || file.status === 'OPERATIONS_DONE';
