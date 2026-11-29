import type { PettyCashRequest, ShipmentChargePaymentFlow, ShipmentFile } from '@/types';
import type { FundingSource, TreasuryEntry } from '@/store/treasuryStore';
import { localDate } from '@/store/treasuryStore';

export interface UnledgeredPayment {
  sourceKey: string;
  description: string;
  amount: number;
  currency: string;
  date: string;
  fileId?: string;
  suggestedSource?: FundingSource;
}

export function getUnledgeredPayments(files: ShipmentFile[], requests: PettyCashRequest[], entries: TreasuryEntry[]): UnledgeredPayment[] {
  const recorded = new Set(entries.map((entry) => entry.sourceKey).filter(Boolean));
  const pending: UnledgeredPayment[] = [];
  const add = (sourceKey: string, description: string, amount: number | undefined, currency: string | undefined, paidAt: Date | undefined, fileId?: string, suggestedSource?: FundingSource) => {
    if (!amount || amount <= 0 || !paidAt || recorded.has(sourceKey)) return;
    pending.push({ sourceKey, description, amount, currency: currency || 'TZS', date: localDate(new Date(paidAt)), fileId, suggestedSource });
  };
  files.forEach((file) => {
    const charge = (key: string, title: string, amount: number | undefined, currency: string | undefined, flow?: ShipmentChargePaymentFlow) => {
      if (flow?.payer !== 'OFFICE' || flow.status !== 'PAID') return;
      add(`charge:${file.id}:${key}`, `${title} · ${file.fileNumber}`, amount, currency, flow.financePaidAt || flow.cashierPaidAt, file.id, flow.paymentSource);
    };
    charge('PORT', 'Port Charges', file.portChargesAmount, file.portChargesCurrency, file.portChargesPayment);
    charge('SWISSPORT', 'Swissport Charges', file.swissportChargesAmount, file.swissportChargesCurrency, file.swissportChargesPayment);
    charge('DELIVERY_ORDER', 'Delivery Order Charges', file.doChargesAmount, file.doChargesCurrency, file.deliveryOrderChargesPayment);
    charge('DELIVERY_ORDER_APPLICATION', 'Delivery Order Payment', file.doPaymentRequestAmount, file.doPaymentRequestCurrency, file.deliveryOrderApplicationPayment);
    const declaration = (key: 'TAX' | 'WHARFAGE') => {
      const flow = key === 'TAX' ? file.taxPaymentFlow : file.wharfagePaymentFlow;
      if (flow?.payer !== 'OFFICE' || flow.status !== 'PAID') return;
      add(`declaration:${file.id}:${key}`, `${key === 'TAX' ? 'Tax' : 'Wharfage'} · ${file.fileNumber}`, flow.amount, 'TZS', flow.financePaidAt || flow.cashierPaidAt, file.id, flow.paymentSource);
    };
    declaration('TAX'); declaration('WHARFAGE');
    file.requiredPermits?.forEach((permit) => {
      const flow = permit.paymentFlow;
      if (flow?.status !== 'PAID') return;
      add(`permit:${file.id}:${permit.id}`, `${permit.name} permit · ${file.fileNumber}`, flow.amount, 'TZS', flow.financePaidAt || flow.cashierPaidAt || permit.paidAt, file.id, flow.paymentSource);
    });
    if (file.permitPaymentFlow?.status === 'PAID') {
      const flow = file.permitPaymentFlow;
      add(`permit:${file.id}:legacy`, `Permit · ${file.fileNumber}`, flow.amount, 'TZS', flow.financePaidAt || flow.cashierPaidAt, file.id, flow.paymentSource);
    }
  });
  requests.filter((request) => request.status === 'PAID').forEach((request) =>
    add(`petty:${request.id}`, `Petty cash ${request.requestNumber}: ${request.description}`, request.amount, request.currency, request.paidAt, request.fileId, request.paymentSource));
  return pending.sort((a, b) => b.date.localeCompare(a.date));
}
