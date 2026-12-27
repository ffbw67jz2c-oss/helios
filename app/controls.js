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
    $('rate').textContent=clock.rate===86400?'Ускорение · сутки/с':'Ускорение · неделя/с';
    $('status').textContent=clock.rate===1?'Сейчас · 1:1':$('rate').textContent;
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
    if(isRate(name)){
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
    if(!isRate(name))store();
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
  function button(label,action,aria){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=action;
    if(aria)b.setAttribute('aria-label',aria);
    return b;
  }
  function buildPanel(){
    $('open').hidden=false;
    $('save').hidden=!preview;
    $('done').hidden=preview;
    $('disclosure').textContent=schema.about.value;
    for(const parent of document.querySelectorAll('[data-controls]')){
      for(const k of parent.dataset.controls.split(' ')){
        const def=schema[k];
        if(def.type==='button'){
          const b=button(def.value,()=>set(k,true));
          b.id=k;parent.append(b);continue;
        }
        const block=document.createElement(def.type==='checkbox'?'label':'div');
        block.className='control';
        const title=document.createElement('span');title.textContent=def.text;block.append(title);
        if(def.type==='dropdown'){
          const strip=document.createElement('div');
          strip.id='opt-'+k;strip.className='choices';strip.setAttribute('role','group');
          strip.setAttribute('aria-label',def.text);
          const choices=def.items.map((v,i)=>{
            const b=button(k==='quality'?['Эко','Баланс','Высокое'][i]:v,()=>set(k,i),v);
            b.id='choice-'+k+'-'+i;b.title=v;strip.append(b);return b;
          });
          block.append(strip); widgets.set(k,{choices});
        }else{
          const input=document.createElement('input');
          input.id='opt-'+k;
          input.setAttribute('aria-label',def.text);
          let output;
          if(def.type==='checkbox'){
            input.type='checkbox';block.append(input);
          }else{
            input.type='range';input.min=def.min;input.max=def.max;input.step=def.step;
            output=document.createElement('output');output.htmlFor=input.id;
            const rail=document.createElement('div');rail.className='rail';
            const less=button('−',()=>set(k,cfg[k]-def.step),'Уменьшить · '+def.text);
            const more=button('+',()=>set(k,cfg[k]+def.step),'Увеличить · '+def.text);
            rail.append(less,input,more);
            block.append(output,rail);
          }
          input.oninput=()=>set(k,def.type==='checkbox'?input.checked:input.value);
          widgets.set(k,{input,output});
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
      const left=document.body.classList.toggle('move-left');
      $('side').title=left?'Перенести панель вправо':'Перенести панель влево';
      $('side').setAttribute('aria-label',$('side').title);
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
    tip.textContent='Возврат через настройки';
    $('demo').append(tip);
  }
  $('live').onclick=()=>set('now',true);
  updateSpeed();
  root.HelioControls={cfg,clock,set,defaults,preview,wall,panel};
  root.HelioEvents.property=(k,v)=>set(k,v,'host');
  for(const [k,v] of root.HelioEvents.pending)set(k,v,'host');
  root.HelioEvents.pending.length=0;
  if(native){
    function state(){
      post({type:'state',cfg,rate:clock.rate,epoch:clock.read(Date.now(),performance.now()),
        saved:$('storageWarning').hidden,seq});
    }
    bridge.addEventListener('message',e=>{
      const msg=e.data;
      if(!msg||typeof msg!=='object')return;
      if(wall){
        if(msg.type==='pause')root.livelyWallpaperPlaybackChanged({IsPaused:!!msg.value});
        if(msg.type==='query') {seq=0;state();}
        if(msg.type==='edit' && typeof msg.key==='string'){
          seq=msg.seq;set(msg.key,msg.value,'panel');state();
        }
      }else if(panel && msg.type==='state' && msg.seq>=seq){
        for(const k of fields)apply(k,msg.cfg[k]);
        clock.rate=msg.rate;clock.epoch=msg.epoch;clock.start=performance.now();
        $('storageWarning').hidden=msg.saved;
        updateSpeed();readClock();
      }
    });
    function readClock(){
      const d=new Date(clock.read(Date.now(),performance.now()));
      if(!Number.isFinite(+d)||d.getUTCFullYear()<1900||d.getUTCFullYear()>2100){
        $('localStamp').textContent='Вне диапазона';$('utcStamp').textContent='';return;
      }
      $('localStamp').textContent=d.toLocaleString('ru-RU');
      $('utcStamp').textContent='UTC  '+d.toISOString().slice(0,19).replace('T','  ');
    }
    if(panel){
      readClock();setInterval(readClock,250);
      post({type:'panel'});
    }
    if(wall){
      root.HelioEvents.firstFrame=()=>{post({type:'ready'}); state();};
      root.HelioEvents.failed=message=>post({type:'error',message:String(message).slice(0,500)});
    }
  }
})(globalThis);
