import type { User, PettyCashStatus } from '@/types';
import { getUserCategory } from '@/utils/userCategory';

export function getLineManager(requester: User, users: User[]): User | undefined {
  if (['operation_clerk', 'permits_clerk', 'shipping_line_clerk'].includes(requester.role)) {
    return users.find((candidate) => candidate.isActive && candidate.role === 'operations_manager');
  }
  return users.find((candidate) => candidate.isActive && candidate.id !== requester.id &&
    getUserCategory(candidate) === 'manager' && candidate.department === requester.department);
}

export function getInitialPettyCashRoute(requester: User, users: User[]): { status: PettyCashStatus; managerId?: string } {
  if (getUserCategory(requester) === 'customer' || requester.role === 'customer') {
    throw new Error('Customer accounts cannot submit requests');
  }
  if (requester.role === 'coo') return { status: 'COO_DIRECT_TO_FINANCE' };
  if (getUserCategory(requester) === 'manager') return { status: 'PENDING_COO_APPROVAL' };
  const manager = getLineManager(requester, users);
  if (!manager) throw new Error(`No active line manager is assigned to the ${requester.department} department`);
  return { status: 'PENDING_MANAGER_APPROVAL', managerId: manager.id };
}
