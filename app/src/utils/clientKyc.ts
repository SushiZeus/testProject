import type { ClientKyc } from '@/types';

export const emptyClientKyc: ClientKyc = {
  businessRegistrationNumber: '',
  businessType: '',
  countryOfRegistration: '',
  registeredAddress: '',
  businessActivity: '',
  website: '',
  primaryContactName: '',
  primaryContactTitle: '',
  primaryContactMobile: '',
  primaryContactEmail: '',
  beneficialOwners: '',
  sourceOfFunds: '',
  additionalNotes: '',
};

export const requiredClientKycFields: (keyof ClientKyc)[] = [
  'businessRegistrationNumber', 'businessType', 'countryOfRegistration', 'registeredAddress',
  'businessActivity', 'primaryContactName', 'primaryContactTitle', 'primaryContactMobile',
  'primaryContactEmail', 'beneficialOwners', 'sourceOfFunds',
];

export const isCompleteClientKyc = (kyc?: ClientKyc) =>
  !!kyc && requiredClientKycFields.every((field) => !!kyc[field]?.trim());
