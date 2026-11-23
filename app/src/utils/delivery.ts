import type { ShipmentFile } from '@/types';

export const deliveryReadyStatuses: ShipmentFile['status'][] = [
  'CARGO_CLEARED',
  'OPERATIONS_DONE',
  'MOVED_TO_DELIVERY',
  'COMMERCIAL_APPROVED',
];

export const deliveryInProgressStatuses: ShipmentFile['status'][] = [
  'DRIVER_REQUESTED',
  'DRIVER_ASSIGNED',
  'DRIVER_COLLECTING_CARGO',
  'CARGO_COLLECTED_FROM_ICD',
  'CARGO_COLLECTED_FROM_AIRPORT',
  'SHIPMENT_AT_WAREHOUSE',
];

export function isDeliveryWorkflowFile(file: Pick<ShipmentFile, 'status'>): boolean {
  return deliveryReadyStatuses.includes(file.status) ||
    deliveryInProgressStatuses.includes(file.status) ||
    file.status === 'DELIVERED_TO_CLIENT' ||
    file.status === 'COMPLETED';
}

export function getDeliveryDisplayStatus(file: Pick<ShipmentFile, 'status'>): string {
  if (deliveryReadyStatuses.includes(file.status)) return 'READY FOR DELIVERY';
  if (file.status === 'DRIVER_REQUESTED') return 'DRIVER REQUESTED';
  if (file.status === 'DRIVER_ASSIGNED') return 'DRIVER ASSIGNED';
  if (file.status === 'DRIVER_COLLECTING_CARGO') return 'PICKUP IN PROGRESS';
  if (file.status === 'CARGO_COLLECTED_FROM_ICD' || file.status === 'CARGO_COLLECTED_FROM_AIRPORT') return 'CARGO COLLECTED';
  if (file.status === 'SHIPMENT_AT_WAREHOUSE') return 'AT WAREHOUSE';
  if (file.status === 'DELIVERED_TO_CLIENT' || file.status === 'COMPLETED') return 'DELIVERED';
  return file.status.replace(/_/g, ' ');
}

export function isDeliveryKeyDocument(name: string): boolean {
  if (/(tax|permit|payment|charge|port|swissport|wharfage|coc|tmda|tbs|delivery order)/i.test(name)) return false;
  return /(airway.?bill|\bawb\b|bill of lading|\bbl\b|invoice|release order|delivery note)/i.test(name);
}
