/* Right-handed J2000 ecliptic scene. No DOM or GL dependencies. */
(function(root) {
  'use strict';
  const RAD = Math.PI / 180;
  const TAU = Math.PI * 2;
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const mul = (a,s) => [a[0]*s,a[1]*s,a[2]*s];
  const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const length = a => Math.sqrt(dot(a,a));
  const unit = a => mul(a,1/length(a));
  const clamp = (x,l,h) => Math.min(h,Math.max(l,x));
  const radii = [24,35,44,29,92,70,48,46];
  const names = ['Меркурий','Венера','Земля','Марс','Юпитер','Сатурн','Уран','Нептун'];
  // One monotone cubic transformation for ALL points of all orbits.
  const distances = [0,.24,.387,.723,1,1.524,2.77,5.203,9.54,19.19,30.07,42.0];
  const visual = [0,244,291,381,462,552,624,720,844,976,1095,1190];
  const slopes = visual.slice(1).map((v,i)=>(v-visual[i])/(distances[i+1]-distances[i]));
  const tangent = visual.map((v,i)=>{
    const a=slopes[i-1], b=slopes[i];
    return !a ? b : !b ? a : 2*a*b/(a+b);
  });
  function radius(au) {
    let i=0;
    while (i<distances.length-1 && distances[i+1]<au) i++;
    if (i===distances.length-1) return visual[i]+(au-distances[i])*tangent[i];
    const d=distances[i+1]-distances[i], t=(au-distances[i])/d;
    return visual[i]+(visual[i+1]-visual[i])*t*t*(3-2*t)
      +d*t*(1-t)*((1-t)*tangent[i]-t*tangent[i+1]);
  }
  function display(p){
    const r=length(p);
    return r ? mul(p,radius(r)/r) : [0,0,0];
  }
  function camera(cfg) {
    const a=cfg.azimuth*RAD, b=cfg.tilt*RAD, t=cfg.roll*RAD;
    const c=Math.cos, s=Math.sin;
    const right=[c(a),s(a),0], up=[-s(a)*c(b),c(a)*c(b),s(b)];
    const x=add(mul(right,c(t)),mul(up,-s(t)));
    const y=add(mul(right,s(t)),mul(up,c(t)));
    const z=cross(x,y);
    const apply=p=>[dot(x,p),dot(y,p),dot(z,p)];
    return {x,y,z,apply};
  }

  // Osculating conics pass through the state vector at the chosen epoch.
  // Compute polar radii starting exactly at the current, measured position.
  const gm = 0.0002959122082855911; // Sun, AU^3/day^2
  const gmFractions=[1.6601e-7,2.4478e-6,3.0035e-6,3.2272e-7,.00095479,.00028589,.00004366,.00005151];
  function orbit(body,i,samples=384) {
    const {p,v}=body,h=cross(p,v),u=unit(p),w=unit(cross(h,u));
    const mu=gm*(1+gmFractions[i]), semi=dot(h,h)/mu;
    const e=add(mul(cross(v,h),1/mu),mul(u,-1));
    const points=[];
    for (let k=0;k<samples;k++) {
      const t=TAU*k/samples,dir=add(mul(u,Math.cos(t)),mul(w,Math.sin(t)));
      points.push(mul(dir,semi/(1+dot(e,dir))));
    }
    return points;
  }

  function layout(bodies,cfg,width,height) {
    const cam=camera(cfg);
    const planets=bodies.map((body,id)=>{
      const center=cam.apply(display(body.p));
      const pole=cam.apply(body.north);
      const ringExtent=(component)=>id===5?Math.max(1,2.34*Math.sqrt(1-pole[component]**2)):1;
      return {id, center, size:radii[id], light:mul(unit(cam.apply(body.p)),-1),
        pole,prime:cam.apply(body.prime),east:cam.apply(body.east),
        ex:ringExtent(0),ey:ringExtent(1)};
    });
    let sun=124;
    // Maintain actual directions during conjunctions, shrinking silhouettes
    // locally rather than shifting their centres (including Saturn's rings).
    for(let i=0;i<8;i++){
      const p=planets[i];
      const d=Math.hypot(p.center[0],p.center[1]);
      if(d<sun+p.size+10){
        sun=Math.min(sun,d*.76);
        p.size=Math.min(p.size,d*.18);
      }
      for(let j=0;j<i;j++){
        const q=planets[j];
        const d=Math.hypot(q.center[0]-p.center[0],q.center[1]-p.center[1]);
        const ratio=(d-7)/((i===5?2.34:1)*p.size+(j===5?2.34:1)*q.size);
        if(ratio<1){
          p.size*=Math.max(.15,ratio);
          q.size*=Math.max(.15,ratio);
        }
      }
    }
    const bx=1095*Math.hypot(cam.x[0],cam.x[1])+65;
    const by=1095*Math.hypot(cam.y[0],cam.y[1])+64;
    let scale=Math.min(width*.463/bx,height*.465/by)*cfg.zoom/100;
    for(const p of planets){
      scale=Math.min(scale,width*.463/(Math.abs(p.center[0])+p.size*p.ex+12),
                          height*.452/(Math.abs(p.center[1])+p.size*p.ey+12));
    }
    const half=[width*.5/scale,height*.5/scale];
    return {cam,sun,planets,scale,half,width,height};
  }
  // The wall clock is the only input to "now". Only the explicitly selected
  // demonstration mode is anchored to monotonic elapsed time. Never persist it.
  class Clock {
    constructor(){this.now();}
    now(){ this.rate=1; this.epoch=0; this.start=0; }
    set(rate,utc,mono){
      if(rate===1) return this.now();
      this.epoch=this.read(utc,mono);
      this.start=mono; this.rate=rate;
    }
    read(utc,mono){return this.rate===1?utc:this.epoch+(mono-this.start)*this.rate;}
  }
  root.HelioModel=Object.freeze({RAD,TAU,dot,mul,add,cross,length,unit,clamp,names,radius,display,camera,orbit,layout,Clock});
})(globalThis);
