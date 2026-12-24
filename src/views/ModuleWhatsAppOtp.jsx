import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, ShieldCheck, RefreshCw, QrCode, Send, CheckCircle, AlertTriangle, Lock } from 'lucide-react';
import { request } from '../api/adminApi';
import { parseStatus, parsePairing, parseSubmission, requireVerified } from '../utils/whatsappOtp.mjs';

const base = '/whatsapp-otp';
const getStatus = () => request(base + '/status', { timeout: 15000 });
const post = (path, body = {}) => request(base + path, {
  method: 'POST', body: JSON.stringify(body), timeout: 30000,
});
const button = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50';
const primary = button + ' bg-[#1D68F2] text-white hover:bg-blue-700';
const secondary = button + ' border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
const field = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50';
const stateLabels = {
  open: 'Connected', close: 'Disconnected', connecting: 'Waiting for connection',
  missing: 'Sender not created', unknown: 'Unknown connection state',
  disabled: 'Testing disabled', unconfigured: 'Configuration required',
};

export function ModuleWhatsAppOtp() {
  const [status, setStatus] = useState(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [pairing, setPairing] = useState(null);
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [otp, setOtp] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [verified, setVerified] = useState(false);
  const [events, setEvents] = useState([]);
  const [now, setNow] = useState(Date.now);
  const inFlight = useRef(false);
  const eventSeq = useRef(0);
  const active = useRef(true);
  const statusSeq = useRef(0);

  const refresh = useCallback(async (quiet = false) => {
    const seq = ++statusSeq.current;
    if (!quiet) setChecking(true);
    try {
      const data = parseStatus(await getStatus());
      if (!active.current || seq !== statusSeq.current) return;
      setStatus(data);
      setStatusError('');
      if (data.state === 'open') setPairing(null);
    } catch (e) {
      if (!active.current || seq !== statusSeq.current) return;
      setStatus(null);
      setStatusError(e.message);
    } finally {
      if (active.current && seq === statusSeq.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    active.current = true;
    refresh();
    const id = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => { active.current = false; ++statusSeq.current; clearInterval(id); };
  }, [refresh]);

  useEffect(() => {
    if (!pairing || status?.state === 'open') return undefined;
    const id = setInterval(() => { if (!document.hidden) refresh(true); }, 10000);
    return () => clearInterval(id);
  }, [pairing, refresh, status?.state]);

  const connected = status?.state === 'open';
  const ready = Boolean(status?.enabled && status?.configured);
  const phoneValid = /^[6-9][0-9]{9}$/.test(phone);
  const resendRemaining = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;
  const expiresRemaining = challenge ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000)) : 0;

  function event(label, detail) {
    setEvents(prev => [{ id: ++eventSeq.current, at: new Date(), label, detail }, ...prev].slice(0, 12));
  }

  async function run(action, fn) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setError('');
    try { await fn(); }
    catch (e) {
      if (active.current) { setError(e.message); event('Not confirmed', action === 'connect' ? 'Connection request' : action === 'send' ? 'Message submission' : 'OTP verification'); }
    } finally {
      inFlight.current = false;
      if (active.current) setBusy('');
    }
  }

  const connect = () => run('connect', async () => {
    setPairing(null);
    const data = parsePairing(await post('/connect'));
    if (!active.current) return;
    if (data.state === 'open') {
      event('Connected', 'Sender is available');
    } else {
      setPairing(data);
      event('Pairing requested', 'Scan the latest QR from the linked-device menu');
    }
    await refresh(true);
  });

  const send = (e) => {
    e.preventDefault();
    if (!connected || !phoneValid || !consent || resendRemaining) return;
    run('send', async () => {
      setChallenge(null); setVerified(false); setOtp('');
      const data = await post('/send', { phone: '+91' + phone });
      if (!active.current) return;
      const at = Date.now();
      const parsed = parseSubmission(data, at);
      setNow(at);
      setChallenge(parsed);
      event('Submitted', data.recipient + ' · Delivery not yet confirmed');
    });
  };

  const verify = (e) => {
    e.preventDefault();
    if (!challenge || verified || expiresRemaining === 0 || !/^[0-9]{6}$/.test(otp)) return;
    run('verify', async () => {
      const data = await post('/verify', { phone: '+91' + phone, challengeId: challenge.id, otp });
      if (!active.current) return;
      requireVerified(data);
      setVerified(true);
      setOtp('');
      event('Verified', challenge.recipient + ' · Code consumed');
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">WhatsApp OTP</h1>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">Admin test</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Connect a dedicated sender and verify a real test code before enabling mobile login.</p>
        </div>
        <button className={secondary} disabled={checking || !!busy} onClick={() => refresh()}>
          <RefreshCw className={'h-4 w-4 ' + (checking ? 'animate-spin' : '')}/> Refresh status
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><MessageCircle className="h-5 w-5"/></span>
              <div><h2 className="font-bold text-slate-900">Sender connection</h2><p className="text-xs text-slate-500">Evolution API · Baileys</p></div>
            </div>
            <span className={'rounded-full px-3 py-1 text-xs font-medium ' + (connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
              {statusError ? 'Unavailable' : checking ? 'Checking…' : status ? stateLabels[status.state] || 'Unknown' : 'Not checked'}
            </span>
          </div>
          <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Instance</dt><dd className="break-all text-right font-medium">{status?.instanceName || '—'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Test numbers</dt><dd className="font-medium">{status?.allowedTestNumbers ?? '—'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Credentials</dt><dd className="flex items-center gap-1 font-medium"><Lock className="h-3.5 w-3.5"/> Server only</dd></div>
          </dl>
          {statusError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{statusError}</p>}
          {status && !ready && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Configure and enable Evolution API on the backend first. API secrets and test-number permissions are never stored in this dashboard.
          </div>}
          {pairing && !connected && <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 p-4">
            {pairing.qrDataUrl
              ? <img src={pairing.qrDataUrl} alt="Scan to link your dedicated WhatsApp sender" className="h-56 w-56 max-w-full object-contain"/>
              : <QrCode className="h-12 w-12 text-slate-300"/>}
            {pairing.pairingCode && <p className="font-mono text-lg font-bold tracking-widest">{pairing.pairingCode}</p>}
            <p className="text-center text-sm text-slate-600">{pairing.qrDataUrl || pairing.pairingCode ? 'Open WhatsApp → Linked devices → Link a device. Only use your authorized test sender.' : 'No QR received yet. Request a new QR after 10 seconds.'}</p>
          </div>}
          <button className={primary + ' w-full'} onClick={connect} disabled={!ready || connected || !!busy}>
            <QrCode className="h-4 w-4"/>{busy === 'connect' ? 'Connecting…' : connected ? 'Sender connected' : pairing ? 'Request new QR' : 'Connect WhatsApp'}
          </button>
          <p className="text-xs leading-relaxed text-slate-500">Use a dedicated test number. Unofficial WhatsApp connections may be suspended.</p>
        </section>

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><ShieldCheck className="h-5 w-5"/></span>
            <div><h2 className="font-bold text-slate-900">Send and verify OTP</h2><p className="text-xs text-slate-500">Six digits · Expires in 5 minutes</p></div>
          </div>
          <form onSubmit={send} className="space-y-3">
            <label htmlFor="wa-phone" className="block text-sm font-semibold text-slate-700">Test mobile number</label>
            <div className="flex items-center gap-2">
              <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold">+91</span>
              <input id="wa-phone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="10-digit mobile number" className={field} value={phone}
                disabled={!!busy || !!challenge && resendRemaining > 0}
                onChange={e => { setPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 10)); setChallenge(null); setVerified(false); setOtp(''); }}/>
            </div>
            <label className="flex items-start gap-2 text-xs leading-relaxed text-slate-600">
              <input type="checkbox" className="mt-0.5 accent-blue-600" checked={consent} onChange={e => setConsent(e.target.checked)} disabled={!!busy}/>
              I own or have permission to message this allowlisted test number.
            </label>
            <button type="submit" className={primary + ' w-full'} disabled={!connected || !phoneValid || !consent || !!busy || resendRemaining > 0}>
              <Send className="h-4 w-4"/>{busy === 'send' ? 'Sending…' : resendRemaining > 0 ? 'Resend in ' + resendRemaining + 's' : challenge ? 'Resend test OTP' : 'Send WhatsApp OTP'}
            </button>
          </form>
          <div className="border-t border-slate-100 pt-4">
            {challenge && !verified && <div className="mb-3 rounded-xl bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">
              Submitted to WhatsApp for {challenge.recipient}. Check the phone for delivery. {expiresRemaining > 0 ? 'Expires in ' + Math.floor(expiresRemaining / 60) + ':' + String(expiresRemaining % 60).padStart(2, '0') : 'Code expired.'}
            </div>}
            <form onSubmit={verify} className="space-y-3">
              <label htmlFor="wa-code" className="block text-sm font-semibold text-slate-700">Received OTP</label>
              <input id="wa-code" inputMode="numeric" type="text" autoComplete="one-time-code" className={field + ' font-mono text-center text-lg tracking-[0.5em]'}
                placeholder="000000" value={otp} disabled={!challenge || verified || !expiresRemaining || !!busy} onChange={e => setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}/>
              <button className={primary + ' w-full'} type="submit" disabled={!challenge || verified || expiresRemaining === 0 || otp.length !== 6 || !!busy}>
                <ShieldCheck className="h-4 w-4"/>{busy === 'verify' ? 'Verifying…' : 'Verify test OTP'}
              </button>
            </form>
            {verified && <p role="status" className="mt-3 flex gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-700"><CheckCircle className="h-5 w-5 shrink-0"/> OTP verified and consumed. No login session issued.</p>}
            {error && <p role="alert" className="mt-3 flex gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"><AlertTriangle className="h-4 w-4 shrink-0"/>{error}</p>}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-bold text-slate-900">Current test session</h2>
        <p className="mt-1 text-xs text-slate-500">Actual API outcomes; phone numbers are masked. No OTPs or secret keys are recorded.</p>
        {events.length === 0 ? <p className="py-6 text-sm text-slate-500">No tests run in this session.</p> :
          <ul className="mt-3 divide-y divide-slate-100">
            {events.map(item => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
              <div><span className="font-semibold text-slate-800">{item.label}</span><p className="text-xs text-slate-500">{item.detail}</p></div>
              <time className="text-xs text-slate-500">{item.at.toLocaleTimeString('en-IN')}</time>
            </li>)}
          </ul>}
      </section>
    </div>
  );
}
