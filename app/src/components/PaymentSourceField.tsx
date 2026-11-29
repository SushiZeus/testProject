import type { FundingSource } from '@/types';

interface Props {
  value: FundingSource | '';
  onChange: (source: FundingSource) => void;
  id: string;
}

export function PaymentSourceField({ value, onChange, id }: Props) {
  return <div className="space-y-1.5">
    <label htmlFor={id} className="block text-sm font-medium text-slate-700">Paid from *</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value as FundingSource)} className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
      <option value="">Select bank or cash</option>
      <option value="BANK">Bank</option>
      <option value="CASH">Cash</option>
    </select>
  </div>;
}
