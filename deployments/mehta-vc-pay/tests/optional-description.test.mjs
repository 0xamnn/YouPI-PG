import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createDatabase} from '../scripts/sqlite-d1.mjs';

const source=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));

test('optional descriptions accept omitted, blank, and whitespace input without accepting malformed notes',async()=>{
  const DB=createDatabase();
  const create=async note=>{
    const response=await worker.fetch(new Request('https://payment.vcmehta.com/api/payments',{
      method:'POST',
      headers:{'Content-Type':'application/json','Origin':'https://payment.vcmehta.com','X-Requested-With':'vcmehta-pay'},
      body:JSON.stringify({amount:'499.09',...(note===undefined?{}:{note})})
    }),{DB,ADMIN_EMAIL:'owner@example.com'},{});
    return {status:response.status,value:await response.json()};
  };
  try{
    for(const note of [undefined,'','  \n\t  ']){
      const result=await create(note);
      assert.equal(result.status,201);
      assert.equal(result.value.payment.note,'Payment to MEHTA VC');
      assert.equal(result.value.payment.amountPaise,49909);
      assert.equal(result.value.payment.status,'CREATED');
    }
    assert.equal((await create('  Consultation  ')).value.payment.note,'Consultation');
    for(const invalid of ['a','a'.repeat(121)])assert.equal((await create(invalid)).status,400);
    assert.equal(DB.raw.prepare('SELECT COUNT(*) AS n FROM payment_links').get().n,4);
  }finally{DB.close();}
});
