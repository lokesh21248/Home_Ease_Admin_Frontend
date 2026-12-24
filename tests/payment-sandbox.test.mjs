import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSandboxApi,isSandboxCheckoutUrl,sandboxFixturePath} from '../src/api/paymentSandbox.js';
const fixture='12345678-1234-1234-1234-123456789abc';
const id='pay_hetest_'+fixture.replaceAll('-','');
const refundId='ref_hetest_'+fixture.replaceAll('-','');
test('disabled sandbox cannot invoke API',async()=>{
  await assert.rejects(makeSandboxApi(()=>assert.fail('request'),false).create(fixture),/disabled/);
});
test('fixture routes use fixed admin relative paths',()=>{
  assert.equal(sandboxFixturePath(fixture,true),'/payment-sandbox/fixtures/'+fixture+'/refund');
  assert.throws(()=>sandboxFixturePath('../production'));
});
test('create pending fixture cannot report capture',async()=>{
  const api=makeSandboxApi(async(path,options)=>{
    assert.equal(options.method,'POST');
    assert.equal(path,sandboxFixturePath(fixture));
    return {paymentId:id,providerStatus:'processing',capturedVerified:true};
  },true);
  assert.equal((await api.create(fixture)).capturedVerified,false);
});
test('verified success requires both authoritative fields',async()=>{
  const api=makeSandboxApi(async()=>({paymentId:id,providerStatus:'succeeded',capturedVerified:true}),true);
  assert.equal((await api.retrieve(fixture)).capturedVerified,true);
});
test('mismatched fixture rejected',async()=>{
  await assert.rejects(makeSandboxApi(async()=>({paymentId:'wrong',providerStatus:'succeeded',capturedVerified:true}),true).retrieve(fixture),/Unmatched/);
});
test('sandbox links reject production, spoofed domains and credentials',()=>{
  assert.equal(isSandboxCheckoutUrl('https://sandbox.hyperswitch.io/payment_link/test'),true);
  for (const v of ['https://api.hyperswitch.io/payment_link/x','https://sandbox.hyperswitch.io.bad.example/payment_link/x','https://u@sandbox.hyperswitch.io/payment_link/x','upi://pay?x=y']) assert.equal(isSandboxCheckoutUrl(v),false);
});
test('a pending refund is not reported as refunded',async()=>{
  const api=makeSandboxApi(async(path,options)=>{
    assert.equal(path,sandboxFixturePath(fixture,true));
    assert.equal(options.method,'POST');
    return {refundId,providerStatus:'pending',refundedVerified:true};
  },true);
  assert.equal((await api.refund(fixture)).refundedVerified,false);
});

test('reconciliation uses explicit POST and same fixture ID',async()=>{
  const api=makeSandboxApi(async(path, options)=>{
    assert.equal(path,sandboxFixturePath(fixture)+'/reconcile');
    assert.equal(options.method,'POST');
    return {paymentId:id, providerStatus:'succeeded', capturedVerified:true};
  },true);
  assert.equal((await api.reconcile(fixture)).capturedVerified,true);
});
test('disabled history and reconcile never hit request',async()=>{
  const api=makeSandboxApi(()=>assert.fail('request'),false);
  await assert.rejects(api.history(fixture),/disabled/);
  await assert.rejects(api.reconcile(fixture),/disabled/);
});
test('history exposes signed receipt but does not imply success',async()=>{
  const api=makeSandboxApi(async (path,options)=>{
    assert.equal(path,sandboxFixturePath(fixture)+'/history');
    assert.equal(options.method,'GET');
    return {receipts:[{eventId:'evt_1',eventType:'payment_succeeded',resourceType:'payment_details',receivedAt:'2026-12-24T00:00:00Z',extra:'discard'}],
      observations:[{resourceType:'payment_details',providerStatus:'processing',verifiedSuccess:true,observedAt:'2026-12-24T00:00:00Z'}]};
  },true);
  const history=await api.history(fixture);
  assert.equal(history.receipts[0].extra,undefined);
  assert.equal(history.observations[0].verifiedSuccess,false);
});
test('malformed history fails closed',async()=>{
  const api=makeSandboxApi(async()=>({receipts:[{eventId:'invalid / id'}],observations:[]}),true);
  await assert.rejects(api.history(fixture),/Invalid sandbox receipt/);
});
