import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ClientKyc } from '@/types';
import { requiredClientKycFields } from '@/utils/clientKyc';

interface ClientKycFormProps {
  value: ClientKyc;
  onChange: (next: ClientKyc) => void;
  errors?: Record<string, boolean>;
}

export function ClientKycForm({ value, onChange, errors }: ClientKycFormProps) {
  const renderInput = (field: keyof ClientKyc, label: string, type = 'text') => {
    const required = requiredClientKycFields.includes(field);
    const hasError = !!errors?.[`kyc_${field}`];
    return <div key={field} className="space-y-2">
      <Label htmlFor={`kyc_${field}`}>{label}{required ? ' *' : ''}</Label>
      <Input id={`kyc_${field}`} type={type} value={value[field] || ''} onChange={(event) => onChange({ ...value, [field]: event.target.value })} className={hasError ? 'border-red-500 ring-1 ring-red-300' : ''} />
      {hasError && <p className="text-xs text-red-600">{label} is required.</p>}
    </div>;
  };
  const renderArea = (field: keyof ClientKyc, label: string, rows = 3) => {
    const required = requiredClientKycFields.includes(field);
    const hasError = !!errors?.[`kyc_${field}`];
    return <div key={field} className="space-y-2">
      <Label htmlFor={`kyc_${field}`}>{label}{required ? ' *' : ''}</Label>
      <Textarea id={`kyc_${field}`} rows={rows} value={value[field] || ''} onChange={(event) => onChange({ ...value, [field]: event.target.value })} className={hasError ? 'border-red-500 ring-1 ring-red-300' : ''} />
      {hasError && <p className="text-xs text-red-600">{label} is required.</p>}
    </div>;
  };

  return <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      {renderInput('businessRegistrationNumber', 'Business registration number')}
      {renderInput('businessType', 'Business type')}
      {renderInput('countryOfRegistration', 'Country of registration')}
      {renderInput('businessActivity', 'Business activity')}
      {renderInput('website', 'Business website')}
      {renderInput('primaryContactName', 'Primary contact full name')}
      {renderInput('primaryContactTitle', 'Contact role or title')}
      {renderInput('primaryContactMobile', 'Contact mobile number', 'tel')}
      {renderInput('primaryContactEmail', 'Contact email address', 'email')}
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      {renderArea('registeredAddress', 'Registered business address')}
      {renderArea('beneficialOwners', 'Directors / beneficial owners')}
      {renderArea('sourceOfFunds', 'Nature of business / source of funds', 2)}
      {renderArea('additionalNotes', 'Additional KYC notes', 2)}
    </div>
  </div>;
}
