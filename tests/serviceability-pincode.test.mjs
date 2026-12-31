import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Module14ServiceAreas displays worker coverage, sibling locality count, modal alerts, and does not fake zone saves', () => {
  const src = read('src/views/Module14ServiceAreas.jsx');
  assert.equal(src.includes('Worker Coverage'), true);
  assert.equal(src.includes('row.workerCount'), true);
  assert.equal(src.includes('row.activeWorkerCount'), true);
  assert.equal(src.includes('row.siblingLocalityCount'), true);
  assert.equal(src.includes('Failed to toggle zone status:'), true);
  assert.equal(src.includes('Failed to update zone configuration:'), true);
  assert.equal(src.includes('DEFAULT_HYDERABAD_ZONES);\n    } catch'), false);
});

test('Module04Workers removes hardcoded Hyderabad fallback pincodes and wires updateWorkerQualifications', () => {
  const src = read('src/views/Module04Workers.jsx');
  assert.equal(src.includes("['500081', '500032']"), false, 'must not fabricate default worker pincodes');
  assert.equal(src.includes('updateWorkerQualifications'), true, 'must allow admin to save worker working PIN codes');
  assert.equal(src.includes('Duplicate PIN codes are not allowed.'), true);
});

test('Module07Services reads PincodePage.content and workerName without defaulting kycStatus to VERIFIED', () => {
  const src = read('src/views/Module07Services.jsx');
  assert.equal(src.includes('res?.content || res?.pincodes'), true);
  assert.equal(src.includes('req.workerName || req.fullName'), true);
  assert.equal(src.includes("w.kycStatus || 'VERIFIED'"), false);
});

test('Module03KYC uses rejectWorkerKYC and ModuleAnalytics links to service-areas', () => {
  const kyc = read('src/views/Module03KYC.jsx');
  assert.equal(kyc.includes('rejectWorkerKYC(id, reason)'), true);
  assert.equal(kyc.includes('await blockWorker(id, 24);'), false);
  const analytics = read('src/views/ModuleAnalytics.jsx');
  assert.equal(analytics.includes("onNavigateModule('zones')"), false);
  assert.equal(analytics.includes("onNavigateModule('service-areas')"), true);
});

test('adminApi fixes ops zone toggle, forceReassign contract, and transient postal cache', () => {
  const api = read('src/api/adminApi.js');
  assert.equal(api.includes('?active=${Boolean(active)}'), true);
  assert.equal(api.includes("'X-Admin-Id':"), true);
  assert.equal(api.includes('targetWorkerId'), true);
  assert.equal(api.includes('pincodeLocationCache.set(pincode, emptyResult)'), false);
});
