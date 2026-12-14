import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
const context=vm.createContext({document:{querySelector:()=>({})},location:{pathname:'/'},navigator:{userAgent:'',platform:'',maxTouchPoints:0},URL});
vm.runInContext(source.slice(0,source.indexOf('function home(){')),context);
const run=expression=>vm.runInContext(expression,context);
context.payment={upiUri:'upi://pay?pa=merchant%40pty&pn=MEHTA+VC&am=499.09&cu=INR&tn=Consultation+%26+fees+%23Intent%3B&tr=order123'};
const expected=Object.fromEntries(new URL(context.payment.upiUri).searchParams);

test('detects iPhone, Android, iPad desktop mode and computers independently of screen width',()=>{
  assert.equal(run("upiDevice('Mozilla iPhone','iPhone',5)"),'ios');
  assert.equal(run("upiDevice('Mozilla Android','Linux',5)"),'android');
  assert.equal(run("upiDevice('Mozilla Macintosh','MacIntel',5)"),'ios');
  assert.equal(run("upiDevice('Mozilla Macintosh','MacIntel',0)"),'desktop');
});
test('iPhone app choices use dedicated schemes and preserve every payment detail',()=>{
  const links=run("upiAppLinks(payment,'ios')");
  assert.deepEqual(Array.from(links,a=>a.name),['Paytm','PhonePe','Google Pay','BHIM']);
  assert.deepEqual(Array.from(links,a=>new URL(a.href).protocol),['paytmmp:','phonepe:','gpay:','bhim:']);
  for(const app of links)assert.deepEqual(Object.fromEntries(new URL(app.href).searchParams),expected);
  const html=run("upiAppChoices(payment,'ios')");
  assert.doesNotMatch(html,/href="upi:|WhatsApp|Open UPI app/);
});
test('Android choices target the selected app package and preserve payment details',()=>{
  const links=run("upiAppLinks(payment,'android')");
  const packages=['net.one97.paytm','com.phonepe.app','com.google.android.apps.nbu.paisa.user','in.org.npci.upiapp'];
  links.forEach((app,index)=>{
    const url=new URL(app.href);
    assert.equal(url.protocol,'intent:');
    assert.deepEqual(Object.fromEntries(url.searchParams),expected);
    assert.equal(url.hash,'#Intent;scheme=upi;package='+packages[index]+';end');
  });
});
test('computers show QR instructions without launching an unrelated installed app',()=>{
  assert.equal(run("upiAppLinks(payment,'desktop').length"),0);
  const html=run("upiAppChoices(payment,'desktop')");
  assert.match(html,/scan the QR/);
  assert.equal((html.match(/disabled/g)||[]).length,4);
  assert.doesNotMatch(html,/href=/);
});
test('invalid payment links never become external app actions',()=>{
  for(const upiUri of ['javascript:alert(1)','https://evil.example/pay?pa=changed@upi','upi://pay?pa=x#Intent;package=changed;end',undefined]){
    context.invalid={upiUri};
    assert.equal(run("upiAppLinks(invalid,'ios').length"),0);
    assert.equal(run("upiAppLinks(invalid,'android').length"),0);
  }
});


test('checkout keeps one launcher and reserves app links for the popup',()=>{
  const html=run('upiAppAction(payment)');
  assert.match(html,/Open UPI app/);
  assert.match(html,/aria-haspopup="dialog"/);
  assert.equal((html.match(/<button/g)||[]).length,1);
  assert.doesNotMatch(html,/href=|Pay with Paytm|Pay with PhonePe|Pay with Google Pay/);
});
