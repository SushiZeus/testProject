import { useState } from 'react';
import { Download, Plus, Save, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/store/authStore';
import { calculateTreasuryBalance, getTreasuryDay, getTreasuryEntries, localDate, useTreasuryStore } from '@/store/treasuryStore';
import type { FundingSource, LedgerDirection, TreasuryEntry } from '@/store/treasuryStore';
import { getUserById } from '@/data/mockData';
import { toast } from 'sonner';
import { useFileStore } from '@/store/fileStore';
import { usePettyCashStore } from '@/store/pettyCashStore';
import { getUnledgeredPayments } from '@/utils/treasuryReconciliation';

const csvCell = (value: unknown) => {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function TreasuryPage() {
  const { user } = useAuthStore();
  const treasury = useTreasuryStore();
  const { files } = useFileStore();
  const { requests } = usePettyCashStore();
  const [date, setDate] = useState(localDate());
  const [currency, setCurrency] = useState('TZS');
  const [opening, setOpening] = useState<Record<FundingSource, string>>({ BANK: '', CASH: '' });
  const [source, setSource] = useState<FundingSource>('BANK');
  const [direction, setDirection] = useState<LedgerDirection>('IN');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [reconcileSources, setReconcileSources] = useState<Record<string, FundingSource | ''>>({});

  if (!user || !['finance_manager', 'cashier', 'administrator'].includes(user.role)) return null;

  const saveOpening = (fund: FundingSource) => {
    try {
      const value = Number(opening[fund]);
      if (opening[fund] === '') throw new Error('Enter the opening balance');
      treasury.saveOpening(date, fund, value, user.id, currency);
      toast.success(`${fund === 'BANK' ? 'Bank' : 'Cash'} opening balance saved`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the balance'); }
  };

  const closeDay = (fund: FundingSource) => {
    try {
      const day = treasury.closeDay(date, fund, user.id, currency);
      toast.success(`${fund === 'BANK' ? 'Bank' : 'Cash'} closed at ${currency} ${day.closingBalance?.toLocaleString()}`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not close the balance'); }
  };

  const recordManual = () => {
    try {
      treasury.record({ source, direction, amount: Number(amount), description, reference: reference.trim() || undefined, recordedBy: user.id, date, currency });
      setAmount(''); setDescription(''); setReference('');
      toast.success('Transaction saved to the ledger');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the transaction'); }
  };

  const downloadLedger = () => {
    const rows: Array<Array<unknown>> = [
      ['Date', 'Time', 'Source', 'Direction', 'Description', 'Reference', 'File', 'Currency', 'Amount', 'Recorded By'],
      ...treasury.entries.filter((entry) => entry.currency === currency).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)).map((entry: TreasuryEntry) => [entry.date, entry.occurredAt, entry.source, entry.direction, entry.description, entry.reference, entry.fileId, entry.currency, entry.amount, getUserById(entry.recordedBy)?.name || entry.recordedBy]),
    ];
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `dow-elef-bank-cash-ledger-${currency}-${date}.csv`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const dailyEntries = treasury.entries.filter((entry) => entry.date === date && entry.currency === currency).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const unledgered = getUnledgeredPayments(files, requests, treasury.entries);
  const reconcilePayment = (payment: (typeof unledgered)[number]) => {
    const selectedSource = reconcileSources[payment.sourceKey] || payment.suggestedSource;
    if (!selectedSource) return toast.error('Select bank or cash for this historical payment');
    try {
      treasury.record({ sourceKey: payment.sourceKey, source: selectedSource, direction: 'OUT', amount: payment.amount, currency: payment.currency, description: payment.description, fileId: payment.fileId, date: payment.date, recordedBy: user.id });
      toast.success('Historical payment added to the ledger');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not reconcile payment'); }
  };

  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-900">Bank &amp; Cash</h1><p className="text-sm text-slate-600">Daily balances and payments recorded by Finance and Cashier.</p></div>
      <Button variant="outline" onClick={downloadLedger}><Download className="mr-2 h-4 w-4" />Download ledger CSV</Button>
    </div>
    <div className="flex flex-wrap gap-3">
      <div className="space-y-1"><Label htmlFor="treasury-date">Business date</Label><Input id="treasury-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="treasury-currency">Currency</Label><select id="treasury-currency" value={currency} onChange={(event) => setCurrency(event.target.value)} className="h-10 rounded-md border border-slate-300 bg-white px-3"><option value="TZS">TZS</option><option value="USD">USD</option><option value="EUR">EUR</option></select></div>
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      {(['BANK', 'CASH'] as const).map((fund) => {
        const day = getTreasuryDay(date, fund, currency);
        const entries = getTreasuryEntries(date, fund, currency);
        const inflow = entries.filter((entry) => entry.direction === 'IN').reduce((sum, entry) => sum + entry.amount, 0);
        const outflow = entries.filter((entry) => entry.direction === 'OUT').reduce((sum, entry) => sum + entry.amount, 0);
        return <Card key={fund}><CardHeader><div className="flex items-center justify-between gap-2"><CardTitle>{fund === 'BANK' ? 'Bank' : 'Cash'} balance</CardTitle><Badge variant={day?.closedAt ? 'secondary' : 'outline'}>{day?.closedAt ? 'Closed' : day ? 'Open' : 'Opening needed'}</Badge></div><CardDescription>{date} · {currency}</CardDescription></CardHeader><CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm"><div><span className="text-slate-500">Opening</span><p className="text-lg font-semibold">{day ? day.openingBalance.toLocaleString() : '—'}</p></div><div><span className="text-slate-500">Current / closing</span><p className="text-lg font-semibold">{day ? (day.closingBalance ?? calculateTreasuryBalance(date, fund, currency)).toLocaleString() : '—'}</p></div><div className="text-emerald-700">In: {inflow.toLocaleString()}</div><div className="text-red-700">Out: {outflow.toLocaleString()}</div></div>
          {!day?.closedAt && <div className="flex flex-wrap items-end gap-2"><div className="min-w-44 flex-1 space-y-1"><Label htmlFor={`${fund}-opening`}>Opening balance ({currency})</Label><Input id={`${fund}-opening`} type="number" min="0" value={opening[fund]} onChange={(event) => setOpening((current) => ({ ...current, [fund]: event.target.value }))} placeholder={day ? String(day.openingBalance) : '0'} /></div><Button onClick={() => saveOpening(fund)}><Save className="mr-2 h-4 w-4" />Save</Button></div>}
          {day?.closedAt ? <p className="text-xs text-slate-500">Closed {new Date(day.closedAt).toLocaleString()} by {getUserById(day.closedBy || '')?.name || day.closedBy}</p> : <Button variant="outline" disabled={!day} onClick={() => closeDay(fund)}><Wallet className="mr-2 h-4 w-4" />Close {fund.toLowerCase()} balance</Button>}
        </CardContent></Card>;
      })}
    </div>

    <Card><CardHeader><CardTitle>Record funds movement</CardTitle><CardDescription>Use this for deposits, cash replenishments, withdrawals, or expenses outside a shipment request. Shipment payments are entered automatically when marked paid.</CardDescription></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="entry-source">Account</Label><select id="entry-source" value={source} onChange={(event) => setSource(event.target.value as FundingSource)} className="h-10 w-full rounded-md border border-slate-300 bg-white px-3"><option value="BANK">Bank</option><option value="CASH">Cash</option></select></div>
      <div className="space-y-1"><Label htmlFor="entry-direction">Movement</Label><select id="entry-direction" value={direction} onChange={(event) => setDirection(event.target.value as LedgerDirection)} className="h-10 w-full rounded-md border border-slate-300 bg-white px-3"><option value="IN">Funds in</option><option value="OUT">Expense / funds out</option></select></div>
      <div className="space-y-1"><Label htmlFor="entry-amount">Amount ({currency}) *</Label><Input id="entry-amount" type="number" min="0" value={amount} onChange={(event) => setAmount(event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="entry-reference">Reference</Label><Input id="entry-reference" value={reference} onChange={(event) => setReference(event.target.value)} /></div>
      <div className="space-y-1 md:col-span-2"><Label htmlFor="entry-description">Description *</Label><Input id="entry-description" value={description} onChange={(event) => setDescription(event.target.value)} /></div>
      <Button className="w-fit" onClick={recordManual}><Plus className="mr-2 h-4 w-4" />Save transaction</Button>
    </CardContent></Card>

    <Card><CardHeader><CardTitle>Transactions for {date}</CardTitle><CardDescription>{dailyEntries.length} entries across bank and cash · {currency}</CardDescription></CardHeader><CardContent className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="p-2">Time</th><th className="p-2">Account</th><th className="p-2">Movement</th><th className="p-2">Description</th><th className="p-2">Reference / file</th><th className="p-2 text-right">Amount</th></tr></thead><tbody>{dailyEntries.map((entry) => <tr key={entry.id} className="border-b"><td className="p-2">{new Date(entry.occurredAt).toLocaleTimeString()}</td><td className="p-2">{entry.source}</td><td className="p-2">{entry.direction === 'IN' ? 'Funds in' : 'Expense'}</td><td className="p-2">{entry.description}</td><td className="p-2">{entry.reference || entry.fileId || '—'}</td><td className={`p-2 text-right font-semibold ${entry.direction === 'IN' ? 'text-emerald-700' : 'text-red-700'}`}>{entry.direction === 'IN' ? '+' : '−'}{entry.amount.toLocaleString()}</td></tr>)}{!dailyEntries.length && <tr><td colSpan={6} className="p-5 text-center text-slate-500">No transactions recorded for this date.</td></tr>}</tbody></table></CardContent></Card>

    {!!unledgered.length && <Card><CardHeader><CardTitle>Earlier payments to classify</CardTitle><CardDescription>{unledgered.length} paid requests have an amount but no bank/cash ledger entry. Choose the source to include each one; historical payments without a recorded amount need manual reconciliation.</CardDescription></CardHeader><CardContent className="space-y-2">{unledgered.slice(0, 30).map((payment) => <div key={payment.sourceKey} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm"><div className="min-w-48 flex-1"><p className="font-medium">{payment.description}</p><p className="text-slate-500">{payment.date} · {payment.currency} {payment.amount.toLocaleString()}</p></div><select aria-label={`Funding source for ${payment.description}`} value={reconcileSources[payment.sourceKey] || payment.suggestedSource || ''} onChange={(event) => setReconcileSources((current) => ({ ...current, [payment.sourceKey]: event.target.value as FundingSource }))} className="h-10 rounded-md border border-slate-300 bg-white px-3"><option value="">Select source</option><option value="BANK">Bank</option><option value="CASH">Cash</option></select><Button size="sm" onClick={() => reconcilePayment(payment)}>Add to ledger</Button></div>)}</CardContent></Card>}

    {!!treasury.days.length && <Card><CardHeader><CardTitle>Previous balances</CardTitle></CardHeader><CardContent className="space-y-2">{[...treasury.days].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map((day) => <button key={`${day.date}-${day.source}-${day.currency}`} onClick={() => { setDate(day.date); setCurrency(day.currency || 'TZS'); }} className="flex w-full flex-wrap justify-between gap-2 rounded-md border p-3 text-left text-sm hover:bg-slate-50"><span>{day.date} · {day.source} · {day.currency || 'TZS'} {day.closedAt ? '· Closed' : '· Open'}</span><b>{(day.closingBalance ?? calculateTreasuryBalance(day.date, day.source, day.currency || 'TZS')).toLocaleString()}</b></button>)}</CardContent></Card>}
  </div>;
}
