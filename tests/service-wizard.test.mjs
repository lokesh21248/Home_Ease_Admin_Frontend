import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  slugify,
  generateServiceCode,
  normalizeCode,
  calculatePricingPreview,
  validateWizardStep,
  buildServiceUpsertPayload,
  mapServiceToWizardState,
  emptyWizardState,
} from '../src/utils/serviceWizardHelpers.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('Step 1: auto-generates service code and editable URL slug cleanly', () => {
  assert.equal(slugify('Deep Bathroom Cleaning!'), 'deep-bathroom-cleaning');
  const code = generateServiceCode('Deep Bathroom Cleaning', '9021');
  assert.equal(code, 'SVC-DEEPBATH-9021');
  assert.equal(normalizeCode('  custom_code 12 '), 'CUSTOM_CODE-12');
});

test('Step 2: calculates Fixed, Hourly extension, GST, worker payout, and platform commission accurately', () => {
  const fixed = calculatePricingPreview({
    pricingType: 'FIXED',
    basePrice: '500',
    mrp: '699',
    gstPercentage: '18',
    workerPayout: '380',
  });
  assert.equal(fixed.basePrice, 500);
  assert.equal(fixed.taxAmount, 90);
  assert.equal(fixed.customerTotal, 590);
  assert.equal(fixed.workerPayout, 380);
  assert.equal(fixed.platformCommission, 120);
  assert.equal(fixed.commissionPct, 24);

  const hourly = calculatePricingPreview({
    pricingType: 'HOURLY',
    basePrice: '400',
    minDurationMinutes: '60',
    maxDurationMinutes: '180',
    additionalIntervalMinutes: '30',
    additionalIntervalPrice: '150',
    gstPercentage: '18',
    workerPayout: '320',
  });
  // Base 400 + 150 interval = 550 + 18% GST (99) = 649
  assert.equal(hourly.oneExtensionTotal, 649);
});

test('duration fields accept arbitrary positive whole minutes without rounding up', () => {
  for (const minutes of [1, 3, 5, 10, 17, 95]) {
    const form = { ...emptyWizardState(0), basePrice: '35', workerPayout: '25',
      pricingType: 'HOURLY', minDurationMinutes: String(minutes),
      maxDurationMinutes: String(minutes + 10), additionalIntervalMinutes: '1' };
    assert.equal(validateWizardStep(2, form), null);
    const payload = buildServiceUpsertPayload(form);
    assert.equal(payload.minDurationMinutes, minutes);
    assert.equal(payload.maxDurationMinutes, minutes + 10);
    assert.equal(payload.additionalIntervalMinutes, 1);
    assert.equal(payload.durationIntervalMinutes, 1);
  }
  for (const invalid of ['0', '-5', '2.5', '']) {
    const form = { ...emptyWizardState(0), basePrice: '35', workerPayout: '25', minDurationMinutes: invalid };
    assert.match(validateWizardStep(2, form), /positive whole number/);
  }
});

test('Step validation enforces conditional pricing, booking modes, and pincode coverage', () => {
  const blank = emptyWizardState(0);
  assert.match(validateWizardStep(1, blank), /Service name is required/);

  const badHourly = {
    ...blank,
    name: 'AC Wash',
    pricingType: 'HOURLY',
    basePrice: '499',
    minDurationMinutes: '120',
    maxDurationMinutes: '60',
  };
  assert.match(validateWizardStep(2, badHourly), /Maximum duration/);

  const noModes = {
    ...blank,
    instantBookingEnabled: false,
    scheduledBookingEnabled: false,
  };
  assert.match(validateWizardStep(3, noModes), /Enable at least one booking mode/);

  const noPins = {
    ...blank,
    allPincodesEnabled: false,
    availablePincodes: [],
  };
  assert.match(validateWizardStep(4, noPins), /Select at least one serviceable pincode/);
});

test('buildServiceUpsertPayload shapes Draft vs Publish and forces requireConfirmedQuote for STARTING_FROM', () => {
  const form = {
    ...emptyWizardState(2),
    name: 'Full Plumbing Check',
    pricingType: 'STARTING_FROM',
    basePrice: '199',
    gstPercentage: '18',
    workerPayout: '159.2',
    allPincodesEnabled: false,
    availablePincodes: ['500081'],
  };

  const draft = buildServiceUpsertPayload(form, 'DRAFT');
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.isActive, false);
  assert.equal(draft.requireConfirmedQuote, true);

  const published = buildServiceUpsertPayload(form, 'PUBLISH');
  assert.equal(published.status, 'PUBLISHED');
  assert.equal(published.isActive, true);
  assert.deepEqual(published.availablePincodes, ['500081']);

  const roundTripped = mapServiceToWizardState({
    serviceId: '11111111-1111-1111-1111-111111111111',
    name: 'Full Plumbing Check',
    pricingType: 'STARTING_FROM',
    basePrice: 199,
    version: 3,
    pricingVersion: 4,
    availablePincodes: ['500081'],
    allPincodesEnabled: false,
  });
  assert.equal(roundTripped.version, 3);
  assert.equal(roundTripped.pricingVersion, 4);
  assert.deepEqual(roundTripped.availablePincodes, ['500081']);
});

test('Module07Services UI implements all 5 wizard steps and atomic pricing modal', () => {
  const jsx = fs.readFileSync(path.join(ROOT, 'src/views/Module07Services.jsx'), 'utf8');
  assert.equal(jsx.includes('#155EEF'), true);
  assert.equal(jsx.includes('Save Draft'), true);
  assert.equal(jsx.includes('Publish Service'), true);
  assert.equal(jsx.includes('Customer App Preview'), true);
  assert.equal(jsx.includes('Worker Dispatch Card Preview'), true);
  assert.equal(jsx.includes('updateServicePricing'), true);
  assert.equal(jsx.includes('decideWorkerEligibility'), true);
});

test('Vercel rewrite, workflow, and adminApi prevent HTTPS->HTTP Mixed Content and stale EC2 IPs', () => {
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const apiRewrite = vercelCfg.rewrites.find((r) => r.source === '/api/:path*');
  assert.ok(apiRewrite && apiRewrite.destination.includes('https://52-65-234-74.sslip.io/api/:path*'));
  assert.equal(JSON.stringify(vercelCfg).includes('3-108-55-219'), false);

  const deployYml = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
  assert.equal(deployYml.includes("|| '/api/v1/admin'"), true);

  const apiJs = fs.readFileSync(path.join(ROOT, 'src/api/adminApi.js'), 'utf8');
  assert.equal(apiJs.includes("window.location?.protocol === 'https:'"), true);
  assert.equal(apiJs.includes('/^http:\\/\\//i.test(rawBaseUrl)'), true);

  const authJsx = fs.readFileSync(path.join(ROOT, 'src/views/Module01Auth.jsx'), 'utf8');
  assert.equal(authJsx.includes('/health'), true);
  assert.equal(authJsx.includes('Math.random()'), false);
});

test('Local Vite proxy and WebSocket helper default to the current HTTPS gateway and allow local overrides', async () => {
  const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
  assert.equal(viteCfg.includes('VITE_PROXY_TARGET'), true);
  assert.equal(viteCfg.includes('|| DEFAULT_GATEWAY_URL'), true);
  assert.equal(viteCfg.includes('secure: true'), true);
  assert.equal(viteCfg.includes("'/ws'"), true);
  assert.equal(viteCfg.includes('ws: true'), true);

  const dispatchJsx = fs.readFileSync(path.join(ROOT, 'src/views/Module06Dispatch.jsx'), 'utf8');
  const dispatchMgmtJsx = fs.readFileSync(path.join(ROOT, 'src/views/Module06DispatchManagement.jsx'), 'utf8');
  assert.equal(dispatchJsx.includes('3.107.161.126'), false);
  assert.equal(dispatchMgmtJsx.includes('3.107.161.126'), false);
  assert.equal(dispatchJsx.includes('getAdminWebSocketUrl'), true);
  assert.equal(dispatchMgmtJsx.includes('getAdminWebSocketUrl'), true);

  const { getAdminWebSocketUrl, ADMIN_AUTH_EXPIRED_EVENT } = await import('../src/api/adminApi.js');
  assert.equal(getAdminWebSocketUrl('/ws'), 'wss://52-65-234-74.sslip.io/ws');
  assert.equal(ADMIN_AUTH_EXPIRED_EVENT, 'homeease:admin-auth-expired');
});
