import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatus, parsePairing, parseSubmission, requireVerified } from '../src/utils/whatsappOtp.mjs';

test('status only uses explicit backend fields', () => {
  assert.throws(() => parseStatus({ state: 'open' }), /Unexpected status/);
  assert.equal(parseStatus({ state: 'disabled', configured: false, enabled: false }).state, 'disabled');
});
test('QR response cannot inject external or SVG content', () => {
  assert.equal(parsePairing({ state: 'connecting', qrDataUrl: 'https://example.com/qr' }).qrDataUrl, null);
  assert.equal(parsePairing({ state: 'connecting', qrDataUrl: 'data:image/svg+xml;base64,AAAA' }).qrDataUrl, null);
  assert.equal(parsePairing({ state: 'connecting', qrDataUrl: 'data:image/png;base64,AAAA', pairingCode: 'ABCD-1234' }).pairingCode, 'ABCD-1234');
});
test('message must be explicitly submitted and carries backend expiry and cooldown', () => {
  assert.throws(() => parseSubmission({ status: 'OK' }), /not confirmed/);
  const result = parseSubmission({ status: 'SUBMITTED', challengeId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    recipient: '+91 ••••••3210', expiresInSeconds: 300, resendAfterSeconds: 60 }, 1000);
  assert.equal(result.expiresAt, 301000);
  assert.equal(result.resendAt, 61000);
});
test('verification success requires both boolean and status', () => {
  assert.throws(() => requireVerified({ status: 'VERIFIED', verified: false }), /not confirmed/);
  assert.throws(() => requireVerified({ verified: true }), /not confirmed/);
  assert.equal(requireVerified({ verified: true, status: 'VERIFIED' }), true);
});
