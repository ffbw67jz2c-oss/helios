const test=require("node:test");
const assert=require("node:assert/strict");
globalThis.Astronomy=require("../app/vendor/astronomy.browser.min.js");
require("../app/astro.js");require("../app/model.js");
const M=HelioModel;
const defs=require("../app/LivelyProperties.json");
const cfg=Object.fromEntries(Object.entries(defs).map(([k,v])=>[k,v.value]));
const dates=["2026-12-27T16:00:00Z","2026-12-28T16:00:00Z","2027-01-27T16:00:00Z",
  "2027-04-27T16:00:00Z","2027-06-27T16:00:00Z","2027-12-27T16:00:00Z"];
const ms=s=>Date.parse(s);
const near=(x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<tol, x+" ≠ "+y);
const states=t=>HelioAstro.sample(t);
test("Calendar day, month, 4 and 6 months, and 1 year at the same UTC second",()=>{
  const base=ms(dates[0]);
  const c=new M.Clock();
  const elapsed=[0,1,31,121,182,365];
  let prev;
  for(const [i,d] of dates.entries()){
    const epoch=ms(d);assert.equal((epoch-base)/86400000,elapsed[i]);
    const absolute=c.read(epoch,7);
    assert.equal(absolute,epoch);
    const current=states(absolute);
    assert.deepEqual(current,states(new M.Clock().read(epoch,3900000*i)));
    if(prev)for(let k=0;k<8;k++)assert.notDeepEqual(prev[k].p,current[k].p);
    prev=current;
  }
});
test("Leap day, midnight, century, corrected clock and an intermittent machine",()=>{
  const c=new M.Clock();
  for(const [a,b] of [
    ["2028-02-28T23:59:59Z","2028-02-29T00:00:00Z"],
    ["2028-02-29T23:59:59Z","2028-03-01T00:00:00Z"],
    ["2100-02-28T23:59:59Z","2100-03-01T00:00:00Z"],
    ["2026-12-31T23:59:59Z","2027-01-01T00:00:00Z"]
  ]){
    const t=c.read(ms(a),78);assert.equal(c.read(ms(b),78)-t,1000);
  }
  for(const s of [...dates,...dates.toReversed()]){
    const moment=ms(s)+492;
    assert.equal(c.read(moment,1e9),moment);
  }
});
test("Only explicit acceleration uses elapsed time. Returning to now forgets the simulation",()=>{
  const c=new M.Clock(),t=ms(dates[0]);
  c.set(86400,t,0);assert.equal(c.read(t+10000,1000),ms(dates[1]));
  c.set(604800,t+1000,1000);
  assert.equal(c.read(t+3000,3000),t+15*86400000);
  c.now();
  assert.equal(c.rate,1);
  assert.equal(c.read(t+4567,445677),t+4567);
  assert.deepEqual(states(c.read(t,222)),states(t));
  assert.equal(new M.Clock().read(t,0),t);
});
test("Same UTC, different time zones and DST, identical positions and axes",()=>{
  const saved=process.env.TZ;
  try {
    const t=ms(dates[3]),ref=states(t),hours=new Set();
    for(const z of ["Etc/UTC","Pacific/Kiritimati","Pacific/Honolulu","Europe/Paris","America/New_York","Asia/Kathmandu"]){
      process.env.TZ=z;hours.add(new Date(t).getHours());
      assert.deepEqual(states(t),ref);
    }
    assert.ok(hours.size>=5);
    process.env.TZ="America/New_York";
    const a=ms("2027-03-14T06:59:59Z");
    assert.equal(new Date(a).getHours(),1);
    assert.equal(new Date(a+1000).getHours(),3);
    const b=ms("2027-11-07T05:59:59Z");
    assert.equal(new Date(b).getTimezoneOffset(),240);
    assert.equal(new Date(b+1000).getTimezoneOffset(),300);
  } finally {
    if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved;
  }
});
test("The radial map is increasing, with no axis reflection or orbital discontinuity",()=>{
  let last=-1;
  for(let n=0;n<4400;n++){let r=M.radius(n*.01);assert.ok(r>last);last=r;}
  for(const d of dates){
    const bodies=states(ms(d)),cam=M.camera(cfg);
    near(M.dot(M.cross(cam.x,cam.y),cam.z),1);
    for(const [id,b] of bodies.entries()){
      const path=M.orbit(b,id,400);
      for(let j=0;j<3;j++)near(path[0][j],b.p[j]);
      assert.ok(M.dot(M.add(path[1],M.mul(path[0],-1)),b.v)>0);
      for(const q of path){
        near(M.dot(M.unit(M.display(q)),M.unit(q)),1);
        near(M.length(cam.apply(q)),M.length(q));
      }
    }
  }
});
test("All discs, Saturn rings and Sun fit in the viewport at 5 aspect ratios",t=>{
  let count=0,minGap=Infinity,minSize=Infinity,maxX=0,maxY=0;
  const screens=[[2560,1440],[3840,2160],[3440,1440],[1280,1024],[1080,1920]];
  for(let j=0;j<804;j++){
    const utc=Date.UTC(1900+Math.floor(j/4),3*(j%4),1,12),bodies=states(utc);
    for(const [w,h] of screens){
      for(const angles of [cfg,{...cfg,zoom:120,tilt:67,roll:43,azimuth:j%360-180},{...cfg,zoom:120,tilt:0,roll:-45}]){
        const {planets,sun,scale}=M.layout(bodies,angles,w,h);
        assert.ok(sun>0 && scale>0);
        for(const p of planets){
          const x=(Math.abs(p.center[0])+p.ex*p.size)*scale/w;
          const y=(Math.abs(p.center[1])+p.ey*p.size)*scale/h;
          maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
          assert.ok(x<.463 && y<.452 && p.size>0);
          const gap=Math.hypot(...p.center.slice(0,2))-sun-p.size;
          assert.ok(gap>=0);
          if(w===2560 && angles===cfg){
            minGap=Math.min(minGap,gap*scale);
            minSize=Math.min(minSize,p.size*scale);
          }
        }
        count++;
      }
    }
  }
  t.diagnostic(JSON.stringify({views:count,maxX,maxY,minGap,minSize}));
});
test("Daily layouts stay finite for a decade, including calendar examples",t=>{
  let closest=Infinity,minSize=Infinity,when;
  for(let i=0;i<3653;i++){
    const utc=ms(dates[0])+i*86400000,b=states(utc);
    const {planets,scale}=M.layout(b,cfg,2560,1440);
    for(const [k,p] of planets.entries()){
      minSize=Math.min(minSize,p.size*scale);
      for(let l=0;l<k;l++){
        const q=planets[l];
        const gap=(Math.hypot(q.center[0]-p.center[0],q.center[1]-p.center[1])-p.size-q.size)*scale;
        if(gap<closest){closest=gap;when=[new Date(utc).toISOString(),k,l];}
      }
    }
  }
  t.diagnostic(JSON.stringify({closest,minSize,when}));
  assert.ok(closest>0 && minSize>0);
});
