const FIXTURE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sandboxFixturePath(fixtureId, refund = false) {
  if (typeof fixtureId !== 'string' || !FIXTURE.test(fixtureId)) throw new Error('Invalid synthetic fixture ID');
  return '/payment-sandbox/fixtures/' + fixtureId + (refund ? '/refund' : '');
}

export function isSandboxCheckoutUrl(value) {
  try {
    if (typeof value !== 'string') return false;
    const url = new URL(value);
    return url.origin === 'https://sandbox.hyperswitch.io' && !url.username && !url.password &&
      !url.hash && url.pathname.startsWith('/payment_link/') && !url.pathname.includes('%');
  } catch { return false; }
}

export function makeSandboxApi(request, enabled) {
  const call = async (fixture, method, refund, reconcile = false) => {
    if (enabled !== true) throw new Error('Payment sandbox is disabled');
    const data = await request(sandboxFixturePath(fixture, refund) + (reconcile ? '/reconcile' : ''), { method, timeout: 35000 });
    if (!data || typeof data.providerStatus !== 'string') throw new Error('Invalid sandbox response');
    const expected = (refund ? 'ref_hetest_' : 'pay_hetest_') + fixture.replaceAll('-', '').toLowerCase();
    if (data[refund ? 'refundId' : 'paymentId'] !== expected) throw new Error('Unmatched sandbox fixture');
    if (refund) {
      return { providerStatus: data.providerStatus,
        refundedVerified: data.providerStatus === 'succeeded' && data.refundedVerified === true };
    }
    if (data.checkoutUrl && !isSandboxCheckoutUrl(data.checkoutUrl)) throw new Error('Untrusted sandbox checkout link');
    return { providerStatus: data.providerStatus,
      capturedVerified: data.providerStatus === 'succeeded' && data.capturedVerified === true,
      checkoutUrl: data.checkoutUrl || null };
  };
  const history = async fixture => {
    if (enabled !== true) throw new Error('Payment sandbox is disabled');
    const data = await request(sandboxFixturePath(fixture) + '/history', { method: 'GET', timeout: 15000 });
    if (!data || !Array.isArray(data.receipts) || !Array.isArray(data.observations) ||
        data.receipts.length > 100 || data.observations.length > 100) throw new Error('Invalid sandbox history');
    const token = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
    const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
    const resource = value => ['payment_details', 'refund_details'].includes(value);
    const receipts = data.receipts.map(row => {
      if (!row || !token(row.eventId) || !token(row.eventType) || !resource(row.resourceType) || !date(row.receivedAt)) {
        throw new Error('Invalid sandbox receipt');
      }
      return {eventId: row.eventId, eventType: row.eventType, resourceType: row.resourceType, receivedAt: row.receivedAt};
    });
    const observations = data.observations.map(row => {
      if (!row || !resource(row.resourceType) || !token(row.providerStatus) ||
          typeof row.verifiedSuccess !== 'boolean' || !date(row.observedAt)) throw new Error('Invalid sandbox observation');
      return {resourceType: row.resourceType, providerStatus: row.providerStatus,
        verifiedSuccess: row.providerStatus === 'succeeded' && row.verifiedSuccess, observedAt: row.observedAt};
    });
    return {receipts, observations};
  };
  return {
    history,
    reconcile: fixture => call(fixture, 'POST', false, true),
    reconcileRefund: fixture => call(fixture, 'POST', true, true),
    create: fixture => call(fixture, 'POST', false),
    retrieve: fixture => call(fixture, 'GET', false),
    refund: fixture => call(fixture, 'POST', true),
    retrieveRefund: fixture => call(fixture, 'GET', true),
  };
}
