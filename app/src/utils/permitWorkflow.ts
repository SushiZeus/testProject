import type { ShipmentFile } from '@/types';

export const hasPermitWorkflow = (file: ShipmentFile) =>
  !!file.requiredPermits?.length || !!file.permitInvoiceUrl || !!file.permitDocumentUrl;

export const permitsReadyToProceed = (file: ShipmentFile) => {
  if (file.requiredPermits?.length) {
    return file.requiredPermits.every((permit) => {
      if (permit.permitAvailable === false || permit.invoiceUrl) {
        return permit.paymentFlow?.status === 'PAYMENT_REFLECTED' || permit.paymentFlow?.status === 'PAID' ||
          (!!permit.paidAt && !permit.paymentFlow?.status);
      }
      return !!permit.permitUrl && !!permit.permitApprovedAt;
    });
  }
  return file.status === 'PERMIT_PAYMENTS_DONE' || !!file.permitPaymentsDoneAt ||
    file.permitPaymentFlow?.status === 'PAYMENT_REFLECTED' || file.permitPaymentFlow?.status === 'PAID';
};

export const permitsAlreadyCompleted = (file: ShipmentFile) =>
  !!file.permitsDoneAt || file.status === 'PERMITS_DONE' || file.status === 'OPERATIONS_DONE';
