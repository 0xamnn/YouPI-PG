import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../web/theme.js',import.meta.url),'utf8');
function fixture(saved,{blocked=false}={}){
  const data=new Map(saved===undefined?[]:[['vcmehta-theme',saved]]);
  const root={dataset:{}},meta={},handlers={},events=[];
  const context=vm.createContext({
    document:{documentElement:root,querySelector:()=>({setAttribute:(key,value)=>meta[key]=value}),dispatchEvent:event=>events.push(event.type)},
    localStorage:{getItem:key=>{if(blocked)throw new Error('Storage disabled');return data.get(key)??null;},setItem:(key,value)=>{if(blocked)throw new Error('Storage disabled');data.set(key,value);}},
    window:{addEventListener:(key,handler)=>handlers[key]=handler},Event:class {constructor(type){this.type=type;}}
  });
  vm.runInContext(source,context);
  return {root,meta,data,handlers,events,theme:context.window.vcmehtaTheme};
}
test('theme starts dark for new visitors and restores a valid stored choice',()=>{
  assert.equal(fixture().root.dataset.theme,'dark');
  assert.equal(fixture('unknown').root.dataset.theme,'dark');
  const f=fixture('light');
  assert.equal(f.root.dataset.theme,'light');
  assert.equal(f.meta.content,'#f7f5ef');
  assert.equal(f.theme.toggle(),'dark');
  assert.equal(f.meta.content,'#151513');
  assert.equal(f.data.get('vcmehta-theme'),'dark');
});
test('blocked browser storage does not prevent checkout theme switching',()=>{
  const f=fixture('light',{blocked:true});
  assert.equal(f.theme.current(),'dark');
  assert.equal(f.theme.toggle(),'light');
  assert.equal(f.root.dataset.theme,'light');
});
test('a theme change in another tab updates the palette and notifies controls',()=>{
  const f=fixture();
  f.handlers.storage({key:'other-key',newValue:'light'});
  assert.equal(f.theme.current(),'dark');
  f.handlers.storage({key:'vcmehta-theme',newValue:'light'});
  assert.equal(f.theme.current(),'light');
  assert.deepEqual(f.events,['vcmehta-theme-change']);
  f.handlers.storage({key:'vcmehta-theme',newValue:null});
  assert.equal(f.theme.current(),'dark');
});
