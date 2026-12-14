import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readdir, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('deployment staging excludes configuration and rejects an already populated directory',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'mehta-vc-release-'));
  const script=fileURLToPath(new URL('../scripts/stage-deploy.mjs',import.meta.url));
  try{
    execFileSync(process.execPath,[script,directory]);
    const expected=['_routes.json','_worker.js','index.html'];
    assert.deepEqual((await readdir(directory)).sort(),expected);
    for(const name of expected){
      assert.deepEqual(await readFile(join(directory,name)),await readFile(new URL('../dist/'+name,import.meta.url)));
    }
    assert.throws(()=>execFileSync(process.execPath,[script,directory],{stdio:'pipe'}));
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('landing, amount form and shared payment pages are reachable without merchant authentication',async()=>{
  const source=await readFile(new URL('../dist/server/index.js',import.meta.url),'utf8');
  const worker=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  for(const path of ['/','/checkout','/pay/pay_0123456789abcdef0123456789abcdef']){
    const response=await worker.default.fetch(new Request('https://payment.vcmehta.com'+path),{},{});
    assert.equal(response.status,200,path);
    assert.match(response.headers.get('content-type'),/text\/html/);
    assert.match(await response.text(),/\/app\.[a-f0-9]{12}\.js/);
  }
});
