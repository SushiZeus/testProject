import { useAuthStore } from '@/store/authStore';
import { useFileStore } from '@/store/fileStore';
import { Checkbox } from '@/components/ui/checkbox';
import { ShipmentChargePaymentPanel } from '@/components/ShipmentChargePaymentPanel';
import type { ShipmentAdditionalCharge, ShipmentFile } from '@/types';
import { toast } from 'sonner';

export function ShippingLineDemurragePanel({ file }: { file: ShipmentFile }) {
  const { user } = useAuthStore();
  const { updateFileStatus } = useFileStore();
  if (file.transportMode !== 'SEA' || file.seaFreightType !== 'FCL') return null;
  const charge = file.additionalCharges?.find((item) => item.type === 'DEMURRAGE');
  const canEdit = user?.role === 'shipping_line_clerk';

  const decide = (applies: boolean) => {
    if (!user || !canEdit) return;
    if (!applies && charge?.paymentFlow?.status) {
      toast.error('The demurrage payment request has started; complete it instead of removing the charge.');
      return;
    }
    const others = (file.additionalCharges || []).filter((item) => item.type !== 'DEMURRAGE');
    const nextCharge: ShipmentAdditionalCharge | undefined = applies
      ? charge || { id: crypto.randomUUID(), type: 'DEMURRAGE', currency: 'TZS' }
      : undefined;
    updateFileStatus(file.id, file.status, user.id, {
      demurrageDecision: applies ? 'ADDITIONAL_CHARGES' : 'NO_ADDITIONAL_CHARGES',
      additionalCharges: nextCharge ? [...others, nextCharge] : others,
    });
  };

  return (
    <section className="mt-2 rounded-md border border-orange-200 bg-orange-50/60 p-3">
      <h3 className="text-sm font-semibold text-slate-900">FCL demurrage charge</h3>
      {canEdit ? (
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={file.demurrageDecision === 'ADDITIONAL_CHARGES'} onCheckedChange={(checked) => checked && decide(true)} />Demurrage applies</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={file.demurrageDecision === 'NO_ADDITIONAL_CHARGES'} onCheckedChange={(checked) => checked && decide(false)} />No demurrage</label>
        </div>
      ) : (
        <p className="mt-1 text-xs text-slate-600">{file.demurrageDecision ? `Shipping Line Clerk: ${file.demurrageDecision === 'NO_ADDITIONAL_CHARGES' ? 'no demurrage' : 'demurrage applies'}` : 'Waiting for Shipping Line Clerk to record the demurrage decision.'}</p>
      )}
      {charge && <ShipmentChargePaymentPanel file={file} chargeType="DEMURRAGE" additionalCharge={charge} />}
    </section>
  );
}
