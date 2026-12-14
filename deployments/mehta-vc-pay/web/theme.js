(()=>{
  'use strict';
  const key='vcmehta-theme';
  const root=document.documentElement;
  const valid=value=>value==='light'||value==='dark';
  function apply(value){
    const theme=valid(value)?value:'dark';
    root.dataset.theme=theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='light'?'#f7f5ef':'#151513');
    return theme;
  }
  let saved;
  try{saved=localStorage.getItem(key);}catch{}
  apply(saved);
  window.vcmehtaTheme={
    current:()=>root.dataset.theme,
    set(value){
      const theme=apply(value);
      try{localStorage.setItem(key,theme);}catch{}
      return theme;
    },
    toggle(){return this.set(this.current()==='light'?'dark':'light');}
  };
  window.addEventListener('storage',event=>{
    if(event.key===key){apply(event.newValue);document.dispatchEvent(new Event('vcmehta-theme-change'));}
  });
})();
