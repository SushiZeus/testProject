import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

test('bank and cash balances stay separate and closed days reject new expenses', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const store = await server.ssrLoadModule('/src/store/treasuryStore.ts');
    const date = '2026-11-29';
    store.saveTreasuryOpening(date, 'BANK', 100_000, 'finance');
    store.saveTreasuryOpening(date, 'CASH', 20_000, 'cashier');
    store.recordTreasuryEntry({ sourceKey: 'test-tax-1', date, source: 'BANK', direction: 'OUT', amount: 25_000, description: 'Tax payment', recordedBy: 'finance' });
    store.recordTreasuryEntry({ sourceKey: 'test-cash-1', date, source: 'CASH', direction: 'IN', amount: 5_000, description: 'Replenishment', recordedBy: 'cashier' });
    assert.equal(store.calculateTreasuryBalance(date, 'BANK'), 75_000);
    assert.equal(store.calculateTreasuryBalance(date, 'CASH'), 25_000);
    assert.throws(() => store.recordTreasuryEntry({ sourceKey: 'test-tax-1', date, source: 'BANK', direction: 'OUT', amount: 25_000, description: 'Duplicate', recordedBy: 'finance' }), /already in the ledger/);
    assert.equal(store.closeTreasuryDay(date, 'BANK', 'finance').closingBalance, 75_000);
    assert.throws(() => store.recordTreasuryEntry({ date, source: 'BANK', direction: 'OUT', amount: 1, description: 'Late payment', recordedBy: 'finance' }), /already closed/);
  } finally {
    await server.close();
  }
});

test('earlier paid requests require classification and recorded payments are excluded', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { getUnledgeredPayments } = await server.ssrLoadModule('/src/utils/treasuryReconciliation.ts');
    const file = { id: 'file-1', fileNumber: 'IMP-AIR-1', swissportChargesAmount: 98_000, swissportChargesPayment: { payer: 'OFFICE', status: 'PAID', financePaidAt: new Date('2026-11-20T12:00:00Z') } };
    assert.equal(getUnledgeredPayments([file], [], []).length, 1);
    assert.equal(getUnledgeredPayments([file], [], [{ sourceKey: 'charge:file-1:SWISSPORT' }]).length, 0);
    assert.equal(getUnledgeredPayments([{ ...file, swissportChargesAmount: undefined }], [], []).length, 0);
  } finally {
    await server.close();
  }
});
