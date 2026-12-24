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
  const call = async (fixture, method, refund) => {
    if (enabled !== true) throw new Error('Payment sandbox is disabled');
    const data = await request(sandboxFixturePath(fixture, refund), { method, timeout: 35000 });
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
  return {
    create: fixture => call(fixture, 'POST', false),
    retrieve: fixture => call(fixture, 'GET', false),
    refund: fixture => call(fixture, 'POST', true),
    retrieveRefund: fixture => call(fixture, 'GET', true),
  };
}
