(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const {cfg,clock,text,stamp}=HelioControls;
  const events=HelioEvents;
  const canvas=$('sky');
  const labelNodes=HelioModel.names.map(()=>{
    const span=document.createElement('span');
    $('names').appendChild(span);return span;
  });
  const stat={ready:false,frames:0,measured:0,epoch:null,zone:null,blocked:false,lastError:''};
  let renderer,frame=0,due=0,stopped=true,dirty=true,lost=false;
  let previousMono=0,frameStart=0,frameCount=0,visualTime=0;
  let bodies,view,lastSecond=null,lastLabel=0,deviceRatio=0,outside=false;
  let wantSave=false;
  const pad=n=>String(n).padStart(2,'0');
  const time=d=>[d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join(':');
  function updateTime(utc,wall){
    const d=new Date(utc);
    $('localTime').hidden=!cfg.clock;
    if(cfg.clock){
      const real=new Date(wall);
      $('hours').textContent=time(real);
      $('date').textContent=real.toLocaleDateString(text().locale,{weekday:'long',day:'numeric', month:'long', year:'numeric'});
    }
    stat.zone=d.getTimezoneOffset();
    $('modelTime').textContent=stamp(d);
    if(!HelioControls.wall){
      $('localStamp').textContent=stamp(d);
      $('utcStamp').textContent='UTC  '+d.toISOString().slice(0,19).replace('T','  ');
    }
  }

  function placeLabels(scene){
    $('names').hidden=!cfg.labels;
    if(!cfg.labels)return;
    const sx=innerWidth/scene.width,sy=innerHeight/scene.height;
    const boxes=scene.planets.map(p=>({
      x:innerWidth*.5+p.center[0]*scene.scale*sx,
      y:innerHeight*.5-p.center[1]*scene.scale*sy,
      rx:p.ex*p.size*scene.scale*sx+3,ry:p.ey*p.size*scene.scale*sy+3
    }));
    const r=scene.sun*scene.scale*sx*1.12;
    const exclude=[...boxes,{x:innerWidth/2,y:innerHeight/2,rx:r,ry:r}];
    for(const node of [$('localTime'),$('meter'),$('demo')]){
      if(!node.hidden){
        const {x,y,width,height}=node.getBoundingClientRect();
        exclude.push({x:x+width/2,y:y+height/2,rx:width/2,ry:height/2});
      }
    }
    const dims=labelNodes.map(node=>({rx:node.offsetWidth/2+3,ry:node.offsetHeight/2+2}));
    boxes.forEach((b,i)=>{
      const {rx,ry}=dims[i];
      let best,score=Infinity;
      const gap=Math.min(13,Math.max(4,innerWidth/210));
      const tries=[[0,1],[0,-1],[1,0],[-1,0],[.85,.9],[-.85,.9],[-.85,-.9],[.85,-.9],[0,2],[0,-2],[1.5,0],[-1.5,0]];
      for(let j=0;j<tries.length;j++){
        const [u,v]=tries[j];
        const cx=b.x+u*(b.rx+rx+gap),cy=b.y+v*(b.ry+ry+gap);
        const x=HelioModel.clamp(cx,rx+4,innerWidth-rx-4);
        const y=HelioModel.clamp(cy,ry+5,innerHeight*.954-ry);
        let penalty=j*.15+Math.hypot(x-cx,y-cy);
        for(const q of exclude){
          const dx=Math.abs(q.x-x),dy=Math.abs(q.y-y);
          penalty+=Math.max(0,rx+q.rx+1-dx)*Math.max(0,ry+q.ry+1-dy);
        }
        if(penalty<score){score=penalty;best={x,y,rx,ry};}
        if(score===0)break;
      }
      exclude.push(best);
      labelNodes[i].style.left=best.x.toFixed(2)+'px';
      labelNodes[i].style.top=best.y.toFixed(2)+'px';
    });
  }
  function notice(msg=''){
    $('notice').textContent=msg;
    $('notice').hidden=!msg;
  }
  function invalidate(){
    dirty=true; lastSecond=null; due=0;
  }
  function visibility(){
    const next=events.paused||document.hidden||lost||!stat.ready||Boolean(stat.lastError);
    stat.blocked=next;
    if(next){
      cancelAnimationFrame(frame);frame=0;stopped=true;
    }else if(stopped){
      stopped=false;
      previousMono=frameCount=frameStart=0;
      invalidate();frame=requestAnimationFrame(tick);
    }else invalidate();
  }
  function error(e){
    stat.lastError=String(e?.message||e);
    console.error(e);events.failed?.(stat.lastError);
    lastFailure=e;refreshLanguage();
    visibility();
  }
  function saveFrame(utc){
    wantSave=false;
    const name='Helios-'+new Date(utc).toISOString().slice(0,19).replaceAll(':','-')+'Z.png';
    canvas.toBlob(blob=>{
      if(!blob)return;
      const href=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=href;a.download=name;a.click();
      setTimeout(()=>URL.revokeObjectURL(href),8000);
    });
  }
  function started(){
    if(events.firstFrame){events.firstFrame();events.firstFrame=null;}
  }
  function draw(mono){
    const wall=Date.now();
    const epoch=clock.read(wall,mono);
    if(epoch<HelioAstro.minMs||epoch>HelioAstro.maxMs||!Number.isFinite(epoch)){
      if(!outside){
        canvas.hidden=$('names').hidden=$('localTime').hidden=$('meter').hidden=true;
        outside=true;started();
        bodies=view=null;stat.epoch=null;stat.outside=true;
        showRange();
      }
      return;
    }
    if(outside){
      outside=false;stat.outside=false;canvas.hidden=false;notice();invalidate();
    }
    if(!innerWidth||!innerHeight)return;
    if(deviceRatio!==devicePixelRatio)dirty=true;
    if(dirty){
      deviceRatio=devicePixelRatio;
      renderer.resize(innerWidth,innerHeight,deviceRatio,cfg.quality);
      $('meter').hidden=!cfg.stats;
      frameCount=0;frameStart=mono;
    }
    const second=Math.floor(epoch/1000);
    if(second!==lastSecond||dirty||clock.rate!==1){
      // A fresh absolute UTC sample each second. No integrated orbital state.
      bodies=HelioAstro.sample(epoch);stat.epoch=epoch;
      view=HelioModel.layout(bodies,cfg,canvas.width,canvas.height);
      if(second!==lastSecond||dirty)updateTime(epoch,wall);
      lastSecond=second;
      if(dirty||clock.rate===1||mono-lastLabel>=62){
        placeLabels(view);
        lastLabel=mono;
      }
    }
    const delta=previousMono?Math.min(.25,Math.max(0,(mono-previousMono)*.001)):0;
    previousMono=mono;
    visualTime+=delta;
    renderer.render(bodies,view,cfg,stat.epoch,visualTime);
    if(wantSave)saveFrame(stat.epoch);
    if(!frameStart)frameStart=mono;
    if(frameCount && mono-frameStart>=1000){
      stat.measured=1000*frameCount/(mono-frameStart);
      frameStart=mono;frameCount=0;
    }
    if(cfg.stats && (!frameCount||dirty)){
      $('meter').textContent=(stat.measured?stat.measured.toFixed(1):'…')+' '+text().fpsUnit+'   ·   '+canvas.width+' × '+canvas.height;
    }
    stat.frames++;frameCount++;dirty=false;started();
  }
  function tick(timestamp){
    if(stopped)return;
    const interval=outside?250:1000/(cfg.fps?60:30);
    if(timestamp>=due-.5){
      if(!due||timestamp-due>interval)due=timestamp;
      due+=interval;
      try{draw(performance.now());}catch(e){error(e);return;}
    }
    frame=requestAnimationFrame(tick);
  }
  async function start(){
    stat.ready=false;stat.lastError='';lost=false;lastFailure=null;
    try{
      renderer=new HelioRenderer(canvas);
      await renderer.ready;
      if(lost)return;
      stat.ready=true;notice();visibility();
    }catch(e){if(!lost)error(e);}
  }
  let lastFailure=null;
  function showRange(){
    notice(text().range);
    $('modelTime').textContent=$('localStamp').textContent=text().outside;
    $('utcStamp').textContent='';
  }
  function refreshLanguage(){
    const t=text(),names=t.planets||HelioModel.names;
    labelNodes.forEach((label,i)=>{label.textContent=names[i];});
    if(lastFailure){
      stat.lastError=lastFailure.localized?.()||String(lastFailure.message||lastFailure);
      notice([t.fail,stat.lastError,t.fallback].join('\n'));
    }else if(lost)notice(t.restart);
    else if(outside)showRange();
    else if(stat.epoch!==null)updateTime(stat.epoch,Date.now());
    invalidate();
  }
  events.language=refreshLanguage;
  refreshLanguage();
  events.change=invalidate;
  events.playback=visibility;
  events.save=()=>{wantSave=true;invalidate();};
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pageshow',visibility);
  window.addEventListener('resize',invalidate);
  window.addEventListener('focus',invalidate);
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();lost=true;stat.ready=false;visibility();
    notice(text().restart);
  });
  canvas.addEventListener('webglcontextrestored',start);
  // Read-only diagnostic snapshot. No time, location or network permissions.
  root.Helio=Object.freeze({
    snapshot(){
      return { ...stat, lang:HelioControls.lang, rate:clock.rate, settings:{...cfg},
        width:canvas.width,height:canvas.height,
        planets:bodies?.map((b,i)=>({name:b.name,p:[...b.p],center:[...view.planets[i].center],size:view.planets[i].size})),
        scale:view?.scale,sun:view?.sun };
    }
  });
  start();
})(globalThis);
