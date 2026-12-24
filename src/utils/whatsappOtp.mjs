// Treat every provider/backend response as untrusted. Never turn HTTP 2xx alone into success.
export function parseStatus(data) {
  if (!data || typeof data.state !== 'string' || typeof data.configured !== 'boolean' ||
      typeof data.enabled !== 'boolean') throw new Error('Unexpected status response from HomeEase backend.');
  return data;
}
export function parsePairing(data) {
  if (!data || typeof data.state !== 'string') throw new Error('Invalid connection response.');
  const qrDataUrl = typeof data.qrDataUrl === 'string' && data.qrDataUrl.length <= 400000 &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.qrDataUrl) ? data.qrDataUrl : null;
  const pairingCode = typeof data.pairingCode === 'string' &&
    /^[A-Za-z0-9-]{4,20}$/.test(data.pairingCode) ? data.pairingCode : null;
  return { state: data.state, qrDataUrl, pairingCode };
}
export function parseSubmission(data, at = Date.now()) {
  if (data?.status !== 'SUBMITTED' || typeof data.challengeId !== 'string'
      || !/^[0-9a-f-]{36}$/.test(data.challengeId)
      || typeof data.recipient !== 'string'
      || !Number.isFinite(data.expiresInSeconds) || !Number.isFinite(data.resendAfterSeconds)
      || data.expiresInSeconds <= 0 || data.resendAfterSeconds < 0) {
    throw new Error('Message submission was not confirmed.');
  }
  return { id: data.challengeId, recipient: data.recipient, expiresAt: at + data.expiresInSeconds * 1000,
    resendAt: at + data.resendAfterSeconds * 1000 };
}
export function requireVerified(data) {
  if (data?.verified !== true || data.status !== 'VERIFIED') throw new Error('OTP verification was not confirmed.');
  return true;
}
