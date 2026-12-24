import React, { useRef, useState } from 'react';
import { request } from '../api/adminApi';
import { makeSandboxApi, sandboxFixturePath } from '../api/paymentSandbox';

const enabled = import.meta.env.VITE_PAYMENT_SANDBOX_ENABLED === 'true';
const sandbox = makeSandboxApi(request, enabled);

/** A deliberately separate synthetic staging console; never changes the financial ledger. */
export function PaymentSandboxPanel() {
  const [fixture, setFixture] = useState('');
  const [resumeId, setResumeId] = useState('');
  const [history, setHistory] = useState(null);
  const [payment, setPayment] = useState(null);
  const [refund, setRefund] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);

  if (!enabled) return null;

  const run = async (action, refundAction = false) => {
    if (!fixture || running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await sandbox[action](fixture);
      if (action === 'history') setHistory(result);
      else if (refundAction) setRefund(result); else setPayment(result);
      if (action === 'reconcile' || action === 'reconcileRefund') setHistory(null);
    } catch {
      if (action === 'history') setHistory(null);
      else if (refundAction) setRefund(null);
      else setPayment(null);
      setError('Sandbox request failed or is unavailable. Refresh this fixture before retrying. Do not generate a new ID to retry a refund.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const selectFixture = value => {
    try { sandboxFixturePath(value); }
    catch { setError('Enter a valid synthetic fixture UUID.'); return; }
    setFixture(value);
    setHistory(null);
    setPayment(null);
    setRefund(null);
    setError('');
  };
  const createFixture = () => {
    if (!globalThis.crypto?.randomUUID) {
      setError('A secure browser context is required to generate a fixture.');
      return;
    }
    selectFixture(globalThis.crypto.randomUUID());
  };
  const buttonClass = 'rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-40';
  return (
    <section className="rounded-2xl border border-blue-200 bg-white p-5 space-y-4" aria-label="UPI payment sandbox">
      <div>
        <h2 className="font-bold text-slate-900">UPI sandbox · ₹10 synthetic fixture</h2>
        <p className="text-sm text-slate-600">Staging only. No real bookings, payments or worker balances are changed.</p>
      </div>
      <button type="button" className={buttonClass} disabled={busy} onClick={createFixture}>New test fixture</button>
      <div className="flex flex-wrap gap-2 items-center">
        <input aria-label="Existing sandbox fixture ID" value={resumeId} onChange={event => setResumeId(event.target.value)} disabled={busy} maxLength={36} placeholder="Existing fixture UUID" className="rounded-lg border border-slate-200 px-3 py-2 text-sm w-full sm:w-80" />
        <button type="button" className={buttonClass} disabled={busy || !resumeId} onClick={() => selectFixture(resumeId.trim())}>Load fixture</button>
      </div>
      {fixture && <p className="text-xs break-all text-slate-600">Fixture: {fixture}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={!fixture || busy} onClick={() => run('create')}>Create test checkout</button>
        <button type="button" className={buttonClass} disabled={!fixture || busy} onClick={() => run('retrieve')}>Refresh payment</button>
        {payment?.checkoutUrl && !payment.capturedVerified && <a className={buttonClass} href={payment.checkoutUrl} target="_blank" rel="noopener noreferrer">Open sandbox checkout</a>}
        <button type="button" className={buttonClass} disabled={!payment?.capturedVerified || busy || Boolean(refund)} onClick={() => run('refund', true)}>Request synthetic refund</button>
        <button type="button" className={buttonClass} disabled={!fixture || busy} onClick={() => run('retrieveRefund', true)}>Refresh refund</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={!fixture || busy} onClick={() => run('reconcile')}>Reconcile payment</button>
        <button type="button" className={buttonClass} disabled={!fixture || busy} onClick={() => run('reconcileRefund', true)}>Reconcile refund</button>
        <button type="button" className={buttonClass} disabled={!fixture || busy} onClick={() => run('history')}>Load event history</button>
      </div>
      {history && <div className="rounded-lg border border-slate-200 p-3 space-y-3 text-sm">
        <h3 className="font-semibold">Signed event receipts ({history.receipts.length})</h3>
        <p className="text-slate-600">Receipts are not proof of settlement. Reconcile to retrieve current provider evidence.</p>
        {history.receipts.length === 0 && <p>No receipts recorded.</p>}
        <ul className="max-h-48 overflow-y-auto space-y-2">
          {history.receipts.map(row => <li key={row.eventId} className="break-all">{row.eventType} · {new Date(row.receivedAt).toLocaleString()} · {row.eventId}</li>)}
        </ul>
        <h3 className="font-semibold">Historical reconciliation observations ({history.observations.length})</h3>
        {history.observations.length === 0 && <p>No reconciliation observations.</p>}
        <ul className="max-h-48 overflow-y-auto space-y-2">
          {history.observations.map((row, index) => <li key={row.observedAt + '-' + index}>{row.resourceType === 'refund_details' ? 'Refund' : 'Payment'} · {row.providerStatus} · {row.verifiedSuccess ? 'Verified at observation' : 'Not verified at observation'} · {new Date(row.observedAt).toLocaleString()}</li>)}
        </ul>
      </div>}
      <div aria-live="polite" className="space-y-1 text-sm">
        {busy && <p>Checking sandbox provider…</p>}
        {payment && <p>Payment: {payment.providerStatus} · {payment.capturedVerified ? 'Verified synthetic capture' : 'Not verified as captured'}</p>}
        {refund && <p>Refund: {refund.providerStatus} · {refund.refundedVerified ? 'Verified synthetic refund' : 'Not verified as refunded'}</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </div>
    </section>
  );
}
