import type { User, UserCategory, UserRole } from '@/types';

const managerRoles = new Set<UserRole>([
  'declaration_manager', 'operations_manager', 'transport_manager', 'finance_manager',
  'hr_manager', 'commercial_manager', 'coo', 'managing_director', 'administrator',
]);

export function getUserCategory(user: Pick<User, 'role' | 'userType'>): UserCategory {
  if (user.role === 'contact_person') return 'customer';
  if (user.userType) return user.userType;
  if (user.role === 'customer') return 'customer';
  return managerRoles.has(user.role) ? 'manager' : 'clerk';
}

export function getRoleCategory(role: UserRole): UserCategory {
  if (role === 'contact_person') return 'customer';
  if (role === 'customer') return 'customer';
  return managerRoles.has(role) ? 'manager' : 'clerk';
}

export function normalizeDepartment(value: string | undefined, role: UserRole): string {
  const aliases: Record<string, string> = {
    Documentation: 'Operations',
    'Client Services': 'Customer care',
    HR: 'Human Resources',
    Transport: 'Transportation',
    Transportations: 'Transportation',
    Management: role === 'coo' ? 'Operations' : 'Commercial',
    IT: 'Human Resources',
  };
  const normalized = value?.trim();
  return normalized ? aliases[normalized] || normalized : role === 'transport_manager' ? 'Transportation' : 'Operations';
}
