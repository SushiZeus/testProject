import { useEffect, useState } from 'react';

export type FundingSource = 'BANK' | 'CASH';
export type LedgerDirection = 'IN' | 'OUT';

export interface TreasuryEntry {
  id: string;
  sourceKey?: string;
  date: string;
  occurredAt: string;
  source: FundingSource;
  direction: LedgerDirection;
  amount: number;
  currency: string;
  description: string;
  reference?: string;
  fileId?: string;
  recordedBy: string;
}

export interface TreasuryDay {
  date: string;
  source: FundingSource;
  currency: string;
  openingBalance: number;
  openedAt: string;
  openedBy: string;
  closedAt?: string;
  closedBy?: string;
  closingBalance?: number;
}

interface TreasuryState {
  entries: TreasuryEntry[];
  days: TreasuryDay[];
}

const storageKey = 'dowElefTreasuryV1';
export const localDate = (value = new Date()) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

const load = (): TreasuryState => {
  if (typeof window === 'undefined') return { entries: [], days: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return { entries: Array.isArray(saved.entries) ? saved.entries : [], days: Array.isArray(saved.days) ? saved.days : [] };
  } catch {
    return { entries: [], days: [] };
  }
};

let state = load();
const listeners = new Set<() => void>();
const notify = () => {
  if (typeof window !== 'undefined') localStorage.setItem(storageKey, JSON.stringify(state));
  listeners.forEach((listener) => listener());
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== storageKey) return;
    state = load();
    listeners.forEach((listener) => listener());
  });
}

export const getTreasurySnapshot = () => state;
export const getTreasuryDay = (date: string, source: FundingSource, currency = 'TZS') =>
  state.days.find((day) => day.date === date && day.source === source && (day.currency || 'TZS') === currency);
export const getTreasuryEntries = (date: string, source: FundingSource, currency = 'TZS') =>
  state.entries.filter((entry) => entry.date === date && entry.source === source && entry.currency === currency);
export const calculateTreasuryBalance = (date: string, source: FundingSource, currency = 'TZS') => {
  const opening = getTreasuryDay(date, source, currency)?.openingBalance ?? 0;
  return opening + getTreasuryEntries(date, source, currency).reduce((total, entry) =>
    total + (entry.direction === 'IN' ? entry.amount : -entry.amount), 0);
};

export const saveTreasuryOpening = (date: string, source: FundingSource, openingBalance: number, userId: string, currency = 'TZS') => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(openingBalance) || openingBalance < 0) throw new Error('Enter a valid date and opening balance');
  const existing = getTreasuryDay(date, source, currency);
  if (existing?.closedAt) throw new Error('This balance is closed');
  const day: TreasuryDay = { date, source, currency, openingBalance, openedAt: existing?.openedAt || new Date().toISOString(), openedBy: userId };
  state = { ...state, days: [...state.days.filter((item) => item.date !== date || item.source !== source || (item.currency || 'TZS') !== currency), day] };
  notify();
  return day;
};

export const recordTreasuryEntry = (data: Omit<TreasuryEntry, 'id' | 'date' | 'occurredAt' | 'currency'> & { date?: string; currency?: string }) => {
  if (!Number.isFinite(data.amount) || data.amount <= 0) throw new Error('Enter a positive payment amount');
  if (!data.description.trim() || !data.recordedBy) throw new Error('A description and recording user are required');
  const date = data.date || localDate();
  const currency = data.currency || 'TZS';
  if (data.sourceKey && state.entries.some((entry) => entry.sourceKey === data.sourceKey)) throw new Error('This payment is already in the ledger');
  if (getTreasuryDay(date, data.source, currency)?.closedAt) throw new Error(`The ${data.source.toLowerCase()} balance for ${date} is already closed`);
  const entry: TreasuryEntry = { ...data, id: crypto.randomUUID(), date, occurredAt: new Date().toISOString(), currency, description: data.description.trim() };
  state = { ...state, entries: [...state.entries, entry] };
  notify();
  return entry;
};

export const closeTreasuryDay = (date: string, source: FundingSource, userId: string, currency = 'TZS') => {
  const day = getTreasuryDay(date, source, currency);
  if (!day) throw new Error('Save the opening balance before closing the day');
  if (day.closedAt) throw new Error('This balance is already closed');
  const closed: TreasuryDay = { ...day, closingBalance: calculateTreasuryBalance(date, source, currency), closedAt: new Date().toISOString(), closedBy: userId };
  state = { ...state, days: state.days.map((item) => item.date === date && item.source === source && (item.currency || 'TZS') === currency ? closed : item) };
  notify();
  return closed;
};

export function useTreasuryStore() {
  const [, rerender] = useState(0);
  useEffect(() => {
    const listener = () => rerender((version) => version + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return { ...state, saveOpening: saveTreasuryOpening, record: recordTreasuryEntry, closeDay: closeTreasuryDay };
}
