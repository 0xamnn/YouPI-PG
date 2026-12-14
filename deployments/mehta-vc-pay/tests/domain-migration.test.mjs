import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

test('old links move to the payment host while preserving the payment ID and query',async()=>{
  for(const path of ['/', '/privacy', '/terms', '/dashboard', '/pay/pay_0123456789abcdef0123456789abcdef?source=invoice%20link&x=1']){
    const response=await worker.fetch(new Request('https://app.vcmehta.com'+path),{},{});
    assert.equal(response.status,308);
    assert.equal(response.headers.get('location'),'https://payment.vcmehta.com'+path);
    assert.equal(await response.text(),'');
  }
});

test('old API writes redirect before reading the database or changing a payment',async()=>{
  const env={get DB(){throw new Error('Redirect must not access the database');}};
  const response=await worker.fetch(new Request('https://app.vcmehta.com/api/payments',{method:'POST',body:'{}'}),env,{});
  assert.equal(response.status,308);
  assert.equal(response.headers.get('location'),'https://payment.vcmehta.com/api/payments');
});

test('the payment hostname serves requests directly without a redirect loop',async()=>{
  const response=await worker.fetch(new Request('https://payment.vcmehta.com/health'),{},{});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('location'),null);
  assert.equal((await response.json()).status,'UP');
});
