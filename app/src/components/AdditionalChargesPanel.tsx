import { useState } from 'react';
import { CheckCircle2, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ShipmentChargePaymentPanel } from '@/components/ShipmentChargePaymentPanel';
import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import type { AdditionalChargeDecision, ShipmentAdditionalCharge as AdditionalCharge, ShipmentChargeType, ShipmentFile } from '@/types';
import { toast } from 'sonner';

interface Props { file: ShipmentFile }

const labels: Record<AdditionalCharge['type'], string> = {
  SWISSPORT: 'Swissport charge',
  PORT: 'Port charges',
  DEMURRAGE: 'Demurrage charges',
  CUSTOMS_WAREHOUSE_RENT: 'Customs Warehouse Rent',
};

const optionsFor = (file: ShipmentFile): AdditionalCharge['type'][] => file.transportMode === 'AIR'
  ? ['SWISSPORT', 'CUSTOMS_WAREHOUSE_RENT']
  : file.transportMode === 'SEA' && file.seaFreightType === 'FCL'
    ? ['PORT', 'CUSTOMS_WAREHOUSE_RENT']
    : file.transportMode === 'SEA'
      ? ['PORT', 'CUSTOMS_WAREHOUSE_RENT']
      : [];

export function AdditionalChargesPanel({ file }: Props) {
  const { user } = useAuthStore();
  const { updateFileStatus } = useFileStore();
  const [selectedType, setSelectedType] = useState('');
  const options = optionsFor(file);
  const charges = file.additionalCharges || [];
  const legacyChargeTypes: AdditionalCharge['type'][] = [
    ...(file.portChargesUrl || file.portChargesAmount != null || file.portChargesPayment?.status ? ['PORT' as const] : []),
    ...(file.swissportChargesUrl || file.swissportChargesAmount != null || file.swissportChargesPayment?.status ? ['SWISSPORT' as const] : []),
  ];
  const selectableOptions = options.filter((type) => !legacyChargeTypes.includes(type) && !charges.some((charge) => charge.type === type));
  const canSelect = user?.role === 'operation_clerk' && file.assignedOperationClerkId === user.id;
  const decision = file.additionalChargesDecision;

  if (user?.role === 'permits_clerk') return null;

  const setDecision = (value: AdditionalChargeDecision) => {
    if (!user || !canSelect) return;
    if (value === 'NO_ADDITIONAL_CHARGES' && charges.some((charge) => charge.type !== 'DEMURRAGE' && !!charge.paymentFlow?.status)) {
      toast.error('A charge request has already started. Keep the additional charges selection and complete its payment.');
      return;
    }
    if (value === 'NO_ADDITIONAL_CHARGES' && legacyChargeTypes.length) {
      toast.error('A Port or Swissport payment request already exists. Keep Additional Charges selected until it is settled.');
      return;
    }
    updateFileStatus(file.id, file.status, user.id, {
      additionalChargesDecision: value,
      ...(value === 'NO_ADDITIONAL_CHARGES' ? { additionalCharges: charges.filter((charge) => charge.type === 'DEMURRAGE') } : {}),
    });
  };

  const addCharge = () => {
    if (!user || !canSelect || !selectedType || !options.includes(selectedType as AdditionalCharge['type'])) return;
    const type = selectedType as AdditionalCharge['type'];
    if (charges.some((charge) => charge.type === type)) return toast.error('This charge is already selected for the file');
    const charge: AdditionalCharge = { id: crypto.randomUUID(), type, currency: 'TZS' };
    updateFileStatus(file.id, file.status, user.id, {
      additionalChargesDecision: 'ADDITIONAL_CHARGES',
      additionalCharges: [...charges, charge],
    });
    setSelectedType('');
  };

  const removeCharge = (charge: AdditionalCharge) => {
    if (!user || !canSelect || charge.paymentFlow?.status) return;
    updateFileStatus(file.id, file.status, user.id, {
      additionalCharges: charges.filter((item) => item.id !== charge.id),
      additionalChargesDecision: charges.length === 1 ? undefined : 'ADDITIONAL_CHARGES',
    });
  };

  return (
    <section className="mt-3 space-y-3 rounded-md border border-slate-200 bg-white p-3" aria-label="Additional charges">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Additional Charges</h3>
          <p className="text-xs text-slate-600">Record every extra charge for this file. Each selected charge follows its own approval and payment path.</p>
        </div>
        {decision && <Badge variant="secondary">{decision === 'NO_ADDITIONAL_CHARGES' ? 'No additional charges' : 'Additional charges selected'}</Badge>}
      </div>

      {canSelect ? (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={decision === 'ADDITIONAL_CHARGES'} onCheckedChange={(checked) => checked && setDecision('ADDITIONAL_CHARGES')} />
            <span>Additional charges</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={decision === 'NO_ADDITIONAL_CHARGES'} onCheckedChange={(checked) => checked && setDecision('NO_ADDITIONAL_CHARGES')} />
            <span>{file.transportMode === 'SEA' && file.seaFreightType === 'FCL' ? 'No other additional charges' : 'No additional charges'}</span>
          </label>
        </div>
      ) : !decision ? (
        <p className="text-sm text-amber-800">Waiting for the assigned Operations Clerk to record whether additional charges apply.</p>
      ) : null}

      {(decision === 'ADDITIONAL_CHARGES' || charges.some((charge) => charge.type === 'DEMURRAGE')) && (
        <div className="space-y-3">
          {decision === 'ADDITIONAL_CHARGES' && canSelect && options.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="min-w-0 flex-1">
                <Label className="sr-only" htmlFor={`additional-charge-${file.id}`}>Choose additional charge</Label>
                <Select value={selectedType} onValueChange={setSelectedType}>
                  <SelectTrigger id={`additional-charge-${file.id}`}><SelectValue placeholder="Select a charge type" /></SelectTrigger>
                  <SelectContent>{selectableOptions.map((type) => <SelectItem key={type} value={type}>{labels[type]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <Button size="sm" variant="outline" disabled={!selectedType} onClick={addCharge}><Plus className="mr-1 h-4 w-4" />Add charge</Button>
            </div>
          )}
          {decision === 'ADDITIONAL_CHARGES' && options.length === 0 && <p className="text-sm text-slate-600">Additional charge types are not configured for this transport mode. Select “No additional charges” if no extra fee applies.</p>}
          {legacyChargeTypes.length > 0 && <p className="text-xs text-slate-600">Existing {legacyChargeTypes.map((type) => labels[type]).join(' and ')} requests are already listed in this file; settle them before Operations is completed.</p>}
          {charges.map((charge) => (
            <div key={charge.id} className="rounded-md border border-slate-200 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{labels[charge.type]}</p>
                {canSelect && charge.type !== 'DEMURRAGE' && !charge.paymentFlow?.status && <Button size="icon" variant="ghost" aria-label={`Remove ${labels[charge.type]}`} onClick={() => removeCharge(charge)}><X className="h-4 w-4" /></Button>}
                {charge.paymentFlow?.operationsPaymentConfirmedAt && <Badge className="bg-green-100 text-green-800"><CheckCircle2 className="mr-1 h-3 w-3" />Payments Confirmed</Badge>}
              </div>
              <ShipmentChargePaymentPanel file={file} chargeType={charge.type as ShipmentChargeType} additionalCharge={charge} />
            </div>
          ))}
          {file.transportMode === 'SEA' && file.seaFreightType === 'FCL' && !charges.some((charge) => charge.type === 'DEMURRAGE') && <p className="text-xs text-slate-500">Demurrage for FCL shipments is recorded by the Shipping Line Clerk in the Shipping Line module.</p>}
          {canSelect && !charges.some((charge) => charge.type !== 'DEMURRAGE') && <p className="text-sm text-amber-800">Select at least one charge type, or mark this file as having no additional charges.</p>}
        </div>
      )}
    </section>
  );
}
