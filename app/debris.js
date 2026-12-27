/* Decorative particulate matter. Seeded once, independently of ephemeris time. */
(function(root){
  'use strict';
  const M=HelioModel;
  const {base}=HelioShaders;
  const orbitVertex=base+`
layout(location=0) in vec4 data;
out float edge;
out float glow;
void main(){
  edge=data.z;
  glow=data.w;
  gl_Position=vec4(data.xy/halfView,0.,1.);
}`;
  const orbitFrag=base+`
in float edge;
in float glow;
uniform float strength;
out vec4 outColor;
void main(){
  float a=exp(-edge*edge*3.1)*glow*strength;
  outColor=vec4(vec3(.905,.713,.505)*a,0.);
}`;
  const particulate=base+`
uniform vec3 axisX,axisY,axisZ;
layout(location=0) in vec4 data;
layout(location=1) in vec4 seed;
layout(location=3) in vec4 anchor;
vec3 camera(vec3 p){
  return vec3(dot(axisX,p),dot(axisY,p),dot(axisZ,p));
}
vec3 path(){
  float a=data.x+anchor.x+time*seed.y;
  vec3 p=vec3(cos(a)*data.y,sin(a)*data.y,data.z);
  p.z+=sin(a*3.+data.y*.003)*data.y*.009;
  return camera(p);
}`;
  const particlesVertex=particulate+`
out vec3 hue;
void main(){
  vec3 p=path();
  float d=data.w/pixel;
  gl_PointSize=clamp(d,1.,14.);
  float strength=min(1.,d*d)*seed.x;
  vec3 tint=mix(vec3(1.,.51,.166),vec3(1.,.852,.643),seed.z);
  float twinkle=.925+.075*sin(anchor.y+time*seed.w+data.x*56.);
  hue=tint*fx*strength*twinkle*(.756+.244*brightness);
  gl_Position=vec4(p.xy/halfView,0.,1.);
}`;
  const particlesFrag=base+`
in vec3 hue;
out vec4 outColor;
void main(){
  vec2 q=gl_PointCoord-.5;
  float r=dot(q,q);
  outColor=vec4(hue*(exp(-r*22.)+.15*exp(-r*5.)),0.);
}`;
  const rocksVertex=particulate+`
layout(location=2) in vec3 corner;
out vec3 surface;
flat out vec3 light;
flat out vec2 hue;
mat2 mat(float angle){
  float c=cos(angle),s=sin(angle);return mat2(c,s,-s,c);
}
void main(){
  vec3 ctr=path();
  vec3 p=corner;
  p*=.91+.226*sin(11.*dot(corner,vec3(seed.x,seed.z,seed.w))+data.z);
  p.x*=.8+seed.z*.65;p.y*=.54+.43*seed.w;
  p.xy=mat(seed.z*TAU+anchor.y+time*seed.w*.035)*p.xy;
  p.yz=mat(seed.w*TAU+anchor.z+time*seed.x*.02)*p.yz;
  p.xz=mat(data.x*2.+anchor.w+time*seed.z*.024)*p.xz;
  surface=p;
  light=normalize(-ctr);
  hue=vec2(seed.x,seed.z);
  gl_Position=vec4((ctr.xy+p.xy*data.w)/halfView,-(ctr.z+p.z*data.w)/2400.,1.);
}`;
  const rocksFrag=base+`
in vec3 surface;
flat in vec3 light;
flat in vec2 hue;
out vec4 outColor;
void main(){
  vec3 normal=normalize(cross(dFdx(surface),dFdy(surface)));
  normal=normalize(mix(normal,normalize(surface),.24));
  vec3 tint=mix(vec3(.34,.225,.133),vec3(.797,.683,.51),hue.x);
  float lambert=max(0.,dot(normal,light));
  float rim=pow(1.-max(0.,normal.z),3.);
  vec3 color=vec3(.053,.038,.029)+tint*.086+tint*(lambert+.23*rim)*(.64+.36*hue.y)*brightness;
  float a=sat(fx*.84);
  outColor=vec4(color*a,a);
}`;

  function randomStream(seed){
    let state=seed;
    return function rand(){
      state|=0;state=state+0x6D2B79F5|0;
      let t=Math.imul(state^state>>>15,1|state);
      t=t+Math.imul(t^t>>>7,61|t)^t;
      return ((t^t>>>14)>>>0)/4294967296;
    };
  }
  function debris(count,rock){
    let rand=randomStream(rock?8481:54621);
    const bell=()=>rand()+rand()+rand()-1.5;
    const buf=new Float32Array(count*8);
    for(let i=0;i<count;i++){
      const zone=rand(), a=rand()*M.TAU;
      const cloud=Math.sin(a*7.+.7*Math.cos(a*15.))*.5+.5;
      const strand=rand();
      const broad=rand()<.16;
      let r=620+bell()*(broad?134:37+cloud*27)+(strand<.56?16:-19)+9*Math.sin(a*3);
      let h=bell()*(broad?49:17+cloud*6);
      if(zone<.24){
        r=1180+bell()*198;
        h=bell()*58;
      } else if(!rock && zone<.34){
        r=155+rand()*960;
        h=bell()*76;
      }
      let size=rock?.67+Math.pow(rand(),3.4)*4.37:.55+Math.pow(rand(),4.)*2.9;
      if(rock && zone<.24 && rand()<.13) size*=2.6;
      const brightness=rock?rand():(.109+1.08*Math.pow(rand(),2.3))*(zone<.24?.56:1.);
      const speed=(.00023+rand()*.00125)*Math.pow(625/r,1.2);
      buf.set([a,r,h,size,brightness,speed,rand(),rand()],i*8);
    }
    return buf;
  }
  function rockMesh(){
    const phi=(1+Math.sqrt(5))*.5;
    let v=[[-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],[0,-1,phi],[0,1,phi],
      [0,-1,-phi],[0,1,-phi],[phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1]].map(M.unit);
    const faces=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
      [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
    // Share the 42 perturbed vertices of the 80 triangles per instance.
    const indices=[], lookup=new Map();
    const mid=(a,b)=>{
      const key=Math.min(a,b)*12+Math.max(a,b);
      if(!lookup.has(key)){
        lookup.set(key,v.length);
        v.push(M.unit(M.add(v[a],v[b])));
      }
      return lookup.get(key);
    };
    for (const [i,j,k] of faces){
      const ab=mid(i,j),bc=mid(j,k),ca=mid(k,i);
      indices.push(i,ab,ca,j,bc,ab,k,ca,bc,ab,bc,ca);
    }
    return {points:new Float32Array(v.flat()),indices:new Uint16Array(indices)};
  }
  function tracks(bodies,view){
    const paths=[];
    bodies.forEach((b,i)=>{
      const points=M.orbit(b,i).map(p=>view.cam.apply(M.display(p)));
      const n=points.length;
      for(let j=0;j<=n;j++){
        const [x,y,z]=points[j%n];
        const p=points[(j+n-1)%n],q=points[(j+1)%n];
        const dx=q[0]-p[0],dy=q[1]-p[1];
        const k=1.46/(Math.hypot(dx,dy)*view.scale);
        const lum=(.298+.126*(x*.00072+z*.00042))*(i<4?1.:.77);
        for(let s of [-1,1])paths.push(x+s*k*dy,y-s*k*dx,s,lum);
      }
    });
    return new Float32Array(paths);
  }
  class Debris{
    constructor(gl,program){
      this.gl=gl;
      this.particles=program(particlesVertex,particlesFrag);
      this.rocks=program(rocksVertex,rocksFrag);
      this.orbits=program(orbitVertex,orbitFrag);
      const vao=()=>{
        let v=gl.createVertexArray();gl.bindVertexArray(v);
        return v;
      };
      const buffer=(data)=>{
        const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
        if(data)gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
        return b;
      };
      const attr=(loc,n,stride,offset,div)=>{
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc,n,gl.FLOAT,false,stride*4,offset*4);
        gl.vertexAttribDivisor(loc,div);
      };
      // Rebase angular phases roughly once an hour. Only the local part of
      // time reaches the float32 shader. Each anchor comes directly from
      // float64 uptime and the original angular speed (no integrated drift).
      this.anchors=[];
      this.baseTime=0;
      const motion=(count,rock)=>{
        const seeds=debris(count,rock);
        buffer(seeds);
        attr(0,4,8,0,+rock);attr(1,4,8,4,+rock);
        const components=rock?4:2;
        const phases=new Float32Array(count*components);
        const handle=buffer(null);
        gl.bufferData(gl.ARRAY_BUFFER,phases,gl.DYNAMIC_DRAW);
        attr(3,components,components,0,+rock);
        this.anchors.push({seeds,rock,phases,handle,components});
      };
      this.particleVAO=vao();
      motion(54000,false);
      this.rockVAO=vao();
      motion(1420,true);
      const mesh=rockMesh();
      this.meshCount=mesh.indices.length;
      buffer(mesh.points);attr(2,3,3,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
      this.trackVAO=vao();
      this.trackBuffer=buffer();
      attr(0,4,4,0,0);
      gl.bindVertexArray(null);
    }
    rebase(time){
      const gl=this.gl;
      this.baseTime=time;
      for(const {seeds,rock,phases,handle,components} of this.anchors){
        for(let i=0,j=0;i<seeds.length;i+=8,j+=components){
          phases[j]=time*seeds[i+5]%M.TAU;
          phases[j+1]=time*seeds[i+7]*(rock?.035:1)%M.TAU;
          if(rock){
            phases[j+2]=time*seeds[i+4]*.02%M.TAU;
            phases[j+3]=time*seeds[i+6]*.024%M.TAU;
          }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER,handle);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,phases);
      }
    }
    drawOrbits(bodies,view,shared,cfg,refresh){
      const gl=this.gl;
      if(cfg.orbits===0)return;
      gl.bindVertexArray(this.trackVAO);
      if(refresh || !this.n){
        const arr=tracks(bodies,view);
        this.n=arr.length/(4*bodies.length);
        gl.bindBuffer(gl.ARRAY_BUFFER,this.trackBuffer);
        gl.bufferData(gl.ARRAY_BUFFER,arr,gl.DYNAMIC_DRAW);
      }
      this.orbits({...shared,strength:cfg.orbits/100});
      for(let i=0;i<8;i++)gl.drawArrays(gl.TRIANGLE_STRIP,i*this.n,this.n);
      gl.bindVertexArray(null);
    }
    draw(shared,cfg){
      const gl=this.gl;
      if(cfg.effects===0)return;
      const baseTime=Math.floor(shared.time/4096)*4096;
      if(baseTime!==this.baseTime)this.rebase(baseTime);
      const local={...shared,time:shared.time-baseTime};
      gl.bindVertexArray(this.particleVAO);
      this.particles(local);
      gl.drawArrays(gl.POINTS,0,[10000,29000,54000][cfg.quality]);
      gl.bindVertexArray(this.rockVAO);
      this.rocks(local);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.drawElementsInstanced(gl.TRIANGLES,this.meshCount,gl.UNSIGNED_SHORT,0,[290,720,1420][cfg.quality]);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);
    }
  }
  root.HelioDebris=Debris;
})(globalThis);
