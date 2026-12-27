/* One panel definition serves the desktop, the Lively page and HTML preview.
   On Windows the small UI WebView only sends changes to the scene WebView. */
(function(root){
  'use strict';
  const schema=HelioProperties;
  const $=id=>document.getElementById(id);
  const fields=Object.keys(schema).filter(k=>['slider','dropdown','checkbox'].includes(schema[k].type));
  const defaults=Object.fromEntries(fields.map(k=>[k,schema[k].value]));
  const cfg={...defaults};
  const rates={now:1,day:86400,week:604800};
  const qs=new URLSearchParams(location.search);
  const preview=Boolean(root.HelioPreview)||qs.has('preview');
  const bridge=root.chrome?.webview;
  const native=!!bridge && location.hostname==='helios.invalid';
  const wall=native && location.pathname==='/index.html';
  const panel=native && location.pathname==='/controls.html';
  const storageKey=preview?'helios.display.v1':wall?'helios.native.v2':'helios.lively.v2';
  const widgets=new Map(),restored=new Set();
  const baseline={...defaults};
  const clock=new HelioModel.Clock();
  const post=packet=>{if(native)bridge.postMessage(packet);};
  // UI language is independent of display settings and astronomical time.
  const langKey=storageKey+'.lang';
  const validLang=code=>code==='en'||code==='ru';
  let lang=/^ru(-|$)/i.test(navigator.language)?'ru':'en';
  if(native && validLang(qs.get('lang')))lang=qs.get('lang');
  else if(!native){
    try{
      const saved=localStorage.getItem(langKey);
      if(validLang(saved))lang=saved;
    }catch{ /* The ordinary settings store will report storage failures. */ }
  }
  const text=()=>HelioCopy[lang];
  const prop=k=>text().properties?.[k]||schema[k];
  const stamp=d=>{
    const pad=n=>String(n).padStart(2,'0');
    const date=lang==='ru'?pad(d.getDate())+'.'+pad(d.getMonth()+1)+'.'+d.getFullYear()
      :d.toLocaleDateString(text().locale,{day:'numeric',month:'short',year:'numeric'});
    return date+'  '+[d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join(':');
  };
  function languageButtons(){
    const t=text();
    const side=document.body.classList.contains('move-left')?t.right:t.left;
    $('side').title=side;
    $('side').setAttribute('aria-label',side);
    for(const code of ['ru','en'])$('lang-'+code).setAttribute('aria-pressed',String(lang===code));
  }
  function translate(){
    const t=text();
    document.documentElement.lang=lang;
    document.title=t.title;
    $('sky').setAttribute('aria-label',t.sky);
    $('live').textContent=prop('now').value;
    if(wall){
      $('returnHint').textContent=t.returnHint;
    }else{
      const aria=(el,value)=>el.setAttribute('aria-label',value);
      for(const id of ['open','panel','language','close'])aria($(id),t[id]);
      $('open').title=t.open;
      $('close').title=t.close+' (Esc)';
      $('save').title=t.download;
      document.querySelector('header h1').textContent=t.name;
      document.querySelector('header p').textContent=t.subtitle;
      aria(document.querySelector('nav'),t.tabs);
      for(const tab of document.querySelectorAll('[data-tab]'))tab.textContent=t[tab.dataset.tab];
      for(const id of ['reset','save','done','home','storageWarning'])$(id).textContent=t[id];
      document.querySelector('#timeOptions > p').textContent=t.timeHint;
      document.querySelector('#graphics > p').textContent=t.qualityHint;
      $('disclosure').textContent=prop('about').value;
      for(const k of Object.keys(rates))$(k).textContent=prop(k).value;
      for(const [k,w] of widgets){
        const d=prop(k);
        w.title.textContent=d.text;
        if(w.choices){
          aria($('opt-'+k),d.text);
          w.choices.forEach((b,i)=>{
            b.textContent=k==='quality'?t.shortQuality[i]:d.items[i];
            b.title=d.items[i];aria(b,d.items[i]);
          });
        }else{
          aria(w.input,d.text);
          if(w.output){
            aria(w.input.previousElementSibling,t.decrease+' · '+d.text);
            aria(w.input.nextElementSibling,t.increase+' · '+d.text);
          }
        }
      }
      languageButtons();
    }
    updateSpeed();
    root.HelioEvents.language?.();
  }
  let hasSaved=false;
  let seq=0;
  const isRate=k=>Object.hasOwn(rates,k);
  function apply(name,val){
    if(!fields.includes(name))return;
    const def=schema[name];
    if(def.type==='checkbox'){
      cfg[name]=val===true||val===1||val==='true';
    }else{
      const n=Number(val);
      if(!Number.isFinite(n))return;
      cfg[name]=HelioModel.clamp(Math.round(n),def.min??0,def.max??def.items.length-1);
    }
    sync(name);
  }
  function sync(k){
    if(!widgets.has(k))return;
    const {input,output,choices}=widgets.get(k);
    const def=schema[k];
    if(choices){
      choices.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===cfg[k])));
      return;
    }
    if(def.type==='checkbox'){input.checked=cfg[k];return;}
    input.value=cfg[k];
    if(output){
      output.textContent=cfg[k]+(['tilt','azimuth','roll'].includes(k)?'°':' %');
      input.style.setProperty('--pct',(cfg[k]-def.min)*100/(def.max-def.min)+'%');
    }
  }
  function updateSpeed(){
    for(const k of Object.keys(rates))$(k)?.setAttribute('aria-pressed',String(clock.rate===rates[k]));
    $('demo').hidden=clock.rate===1;
    $('rate').textContent=clock.rate===86400?text().fastDay:text().fastWeek;
    $('status').textContent=clock.rate===1?text().live:$('rate').textContent;
  }
  function restore(){
    if(panel)return;
    try{
      const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
      if(!saved || typeof saved!=='object')return;
      for(const k of fields){
        if(Object.hasOwn(saved,k))apply(k,saved[k]);
        if(saved.host && Object.hasOwn(saved.host,k))baseline[k]=saved.host[k];
      }
      hasSaved=true;
    }catch{$('storageWarning').hidden=false;}
  }
  function store(){
    if(panel)return;
    try{
      localStorage.setItem(storageKey,JSON.stringify(wall||preview?cfg:{...cfg,host:baseline}));
      $('storageWarning').hidden=true;
    }catch{$('storageWarning').hidden=false;}
  }
  function set(name,value,origin='ui'){
    if(name==='lang'){
      if(!validLang(value))return;
      lang=value;
      translate();
      if(!native){
        try{localStorage.setItem(langKey,lang);$('storageWarning').hidden=true;}
        catch{$('storageWarning').hidden=false;}
      }
    }else if(isRate(name)){
      if(value===false||value===null)return;
      clock.set(rates[name],Date.now(),performance.now());
      updateSpeed();
    }else if(name==='reset'||name==='lively_default_settings_reload'){
      fields.forEach(k=>apply(k,defaults[k]));clock.now();updateSpeed();
    }else if(name==='home'){
      ['azimuth','roll','tilt','zoom'].forEach(k=>apply(k,defaults[k]));
    }else if(fields.includes(name)){
      if(origin==='host' && !native && !preview){
        // Lively replays its own card on launch. A previously saved on-screen
        // edit takes precedence until the corresponding host value changes.
        const skip=!restored.has(name) && hasSaved && String(value)===String(baseline[name]);
        restored.add(name);
        if(skip)return;
        apply(name,value);
        baseline[name]=cfg[name];
      }else apply(name,value);
    }else return;
    if(!isRate(name)&&name!=='lang')store();
    if(panel)post({type:'edit',key:name,value:value??true,seq:++seq});
    root.HelioEvents.change();
  }
  function switchPanel(show){
    if(panel && !show){post({type:'close'});return;}
    $('panel').hidden=!show;
    $('open').hidden=show;
    $('open').setAttribute('aria-expanded',String(show));
    if(show)$('close').focus({preventScroll:true});
    else $('open').blur();
  }
  function button(label,action){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=action;
    return b;
  }
  function buildPanel(){
    $('open').hidden=false;
    $('save').hidden=!preview;
    $('done').hidden=preview;
    for(const code of ['ru','en'])$('lang-'+code).onclick=()=>set('lang',code);
    for(const parent of document.querySelectorAll('[data-controls]')){
      for(const k of parent.dataset.controls.split(' ')){
        const def=schema[k];
        if(def.type==='button'){
          const b=button('',()=>set(k,true));
          b.id=k;parent.append(b);continue;
        }
        const block=document.createElement(def.type==='checkbox'?'label':'div');
        block.className='control';
        const title=document.createElement('span');block.append(title);
        if(def.type==='dropdown'){
          const strip=document.createElement('div');
          strip.id='opt-'+k;strip.className='choices';strip.setAttribute('role','group');
          const choices=def.items.map((v,i)=>{
            const b=button('',()=>set(k,i));
            b.id='choice-'+k+'-'+i;strip.append(b);return b;
          });
          block.append(strip); widgets.set(k,{choices,title});
        }else{
          const input=document.createElement('input');
          input.id='opt-'+k;
          let output;
          if(def.type==='checkbox'){
            input.type='checkbox';block.append(input);
          }else{
            input.type='range';input.min=def.min;input.max=def.max;input.step=def.step;
            output=document.createElement('output');output.htmlFor=input.id;
            const rail=document.createElement('div');rail.className='rail';
            const less=button('−',()=>set(k,cfg[k]-def.step));
            const more=button('+',()=>set(k,cfg[k]+def.step));
            rail.append(less,input,more);
            block.append(output,rail);
          }
          input.oninput=()=>set(k,def.type==='checkbox'?input.checked:input.value);
          widgets.set(k,{input,output,title});
        }
        sync(k);parent.append(block);
      }
    }
    const tabs=[...document.querySelectorAll('nav button')];
    for(const t of tabs)t.onclick=()=>{
      for(const item of tabs){
        item.setAttribute('aria-pressed',String(item===t));
        $(item.dataset.tab).hidden=item!==t;
      }
      $('panel').scrollTop=0;
    };
    $('reset').onclick=()=>set('reset');
    $('home').onclick=()=>set('home');
    $('save').onclick=()=>root.HelioEvents.save();
    $('open').onclick=()=>switchPanel(true);
    $('side').onclick=()=>{
      document.body.classList.toggle('move-left');
      languageButtons();
      if(panel)post({type:'side'});
    };
    $('done').onclick=$('close').onclick=()=>switchPanel(false);
    document.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
      if(e.code==='KeyS' && preview){e.preventDefault();switchPanel($('panel').hidden);}
      if(e.code==='Escape'&&!$('panel').hidden)switchPanel(false);
    });
    if(!panel)document.addEventListener('pointerdown',e=>{
      if(!$('panel').hidden && !$('panel').contains(e.target) && !$('open').contains(e.target))switchPanel(false);
    });
    if(panel){document.body.classList.add('native-panel');switchPanel(true);}
    else {
      const fit=()=>$('panel').style.setProperty('--panel-scale',Math.min(1,Math.max(.5,(innerHeight-32)/590)));
      root.addEventListener('resize',fit);fit();
    }
  }
  restore();
  if(!wall)buildPanel();
  else {
    // Native wallpaper sits below the desktop icon view and cannot receive mouse clicks.
    // The actual interactive button is in the separate Windows settings window.
    $('live').hidden=true;
    const tip=document.createElement('span');
    tip.id='returnHint';
    $('demo').append(tip);
  }
  $('live').onclick=()=>set('now',true);
  translate();
  root.HelioControls={cfg,clock,set,defaults,preview,wall,panel,text,stamp,get lang(){return lang;}};
  root.HelioEvents.property=(k,v)=>set(k,v,'host');
  for(const [k,v] of root.HelioEvents.pending)set(k,v,'host');
  root.HelioEvents.pending.length=0;
  if(native){
    function state(){
      post({type:'state',lang,cfg,rate:clock.rate,epoch:clock.read(Date.now(),performance.now()),
        saved:$('storageWarning').hidden,seq});
    }
    bridge.addEventListener('message',e=>{
      const msg=e.data;
      if(!msg||typeof msg!=='object')return;
      if(wall){
        if(msg.type==='pause')root.livelyWallpaperPlaybackChanged({IsPaused:!!msg.value});
        if(msg.type==='query') {seq=0;state();}
        if(msg.type==='edit' && typeof msg.key==='string'){
          if(Number.isSafeInteger(msg.seq))seq=msg.seq;
          set(msg.key,msg.value,'panel');state();
        }
      }else if(panel && msg.type==='state' && msg.seq>=seq){
        if(validLang(msg.lang) && lang!==msg.lang){lang=msg.lang;translate();}
        for(const k of fields)apply(k,msg.cfg[k]);
        clock.rate=msg.rate;clock.epoch=msg.epoch;clock.start=performance.now();
        $('storageWarning').hidden=msg.saved;
        updateSpeed();readClock();
      }
    });
    function readClock(){
      const d=new Date(clock.read(Date.now(),performance.now()));
      if(!Number.isFinite(+d)||d.getUTCFullYear()<1900||d.getUTCFullYear()>2100){
        $('localStamp').textContent=text().outside;$('utcStamp').textContent='';return;
      }
      $('localStamp').textContent=stamp(d);
      $('utcStamp').textContent='UTC  '+d.toISOString().slice(0,19).replace('T','  ');
    }
    if(panel){
      root.HelioEvents.language=readClock;
      readClock();setInterval(readClock,250);
      post({type:'panel'});
    }
    if(wall){
      root.HelioEvents.firstFrame=()=>{post({type:'ready'}); state();};
      root.HelioEvents.failed=message=>post({type:'error',message:String(message).slice(0,500)});
    }
  }
})(globalThis);
