/* GLSL ES 3.00 · All computations use an orthographic camera with +Z toward us.
   Textures use north at v=0. Fragment outputs use premultiplied alpha. */
(function(root){
  'use strict';
  const base=`#version 300 es
precision highp float;
precision highp int;
#define PI 3.14159265359
#define TAU 6.28318530718
float sat(float f) {return clamp(f,0.,1.);}
float sq(float f) {return f*f;}
uniform float pixel, time, fx, brightness;
uniform vec2 halfView;
uniform sampler2D flow;
`;
  const quad=base+`
out vec2 pos;
out vec2 local;
uniform vec2 center;
uniform vec2 extent;
void main(){
  local=vec2(ivec2(gl_VertexID & 1,gl_VertexID >> 1))*2.-1.;
  pos=center+local*extent;
  gl_Position=vec4(pos/halfView,0.,1.);
}`;
  const planes=base+`
in vec2 pos;
in vec2 local;
out vec4 outColor;
uniform float size;
`;
  const space=planes+`
uniform sampler2D stars;
uniform vec3 axisX,axisY,axisZ;
uniform float starGain;

float grain(vec2 x){
  return fract(52.982*fract(dot(x,vec2(.06711056,.00583715))))-.5;
}
void main(){
  vec2 tex=.5+vec2(pos.x,-pos.y)/max(halfView.x*.5625,halfView.y)*vec2(.28125,.5);
  vec3 sky=texture(stars,tex).rgb*starGain;
  float r=length(pos), n=r/size;
  vec3 q=axisX*pos.x+axisY*pos.y;
  vec2 e=q.xy-axisZ.xy*q.z/axisZ.z;
  float dist=length(e);
  float a=atan(e.y,e.x)/TAU;
  // A warm layer of interplanetary light lies IN the ecliptic, seen edge-on
  // as the camera tilts. The particle belt is drawn separately, in 3D.
  
  float fog=texture(flow,e*.00065+.21).g;
  vec3 gold=vec3(1.,.51,.19);
  vec3 light=vec3(1.,.38,.078)*.35*exp(-n*.67);
  light+=vec3(1.,.50,.19)*.056*exp(-n*.26);
  light+=gold*pow(max(0.,1.-dist/1280.),1.8)*(.066+.15*fog)*fx;
  if (dist<1310. && fx>.0001){
    vec3 caustic=textureLod(flow,vec2(a,dist*.00079),.75).rgb;
    float w=(dist-621.)/56.;
    vec2 polar=vec2(a*2.,dist*.0023);
    vec3 low=textureLod(flow,polar+caustic.rg*.067,1.).rgb;
    vec3 high=textureLod(flow,vec2(2.*a,dist*.007)+.15*low.rg,1.).rgb;
    float irregular=low.r*.43+caustic.g*.31+high.b*.26;
    float ribbon=exp(-sq(w*.83+.37*(caustic.g-.5)));
    float sheet=exp(-sq(w*.31));
    float filaments=sq(.39+high.b*.69)*(.41+low.g*1.07);
    float warm=(.125*sheet+.83*ribbon)*pow(irregular,2.48)*(.40+caustic.r*1.79)*filaments;
    warm+=exp(-sq(w*.57))*.044*filaments;
    float outer=exp(-sq((dist-1190.)/93.))*.077;
    warm+=outer*sq(irregular)*(1.-smoothstep(1190.,1310.,dist));
    light+=mix(vec3(.914,.379,.078),vec3(1.,.749,.399),high.g)*warm*fx;
  }
  if(n>1.18 && n<3.25){
    // Bake the broad, soft outer halo. Narrow streamers and loops are live.
    float d=n-1.,theta=atan(pos.y,pos.x)/TAU;
    vec3 bands=textureLod(flow,vec2(theta,d*.13+.014),1.5).rgb;
    float ray=textureLod(flow,vec2(theta*2.+bands.g*.031,d*.116-.025),1.3).r;
    float bloom=.35+.64*bands.g+1.3*sq(bands.r);
    vec3 halo=vec3(1.,.485,.095)*(.356*exp(-d*1.67)+.14*exp(-d*.65))*bloom*.85;
    halo+=vec3(1.,.665,.242)*exp(-d*2.35)*(1.48*pow(ray,3.)+.11*ray)*fx;
    light+=halo*smoothstep(1.18,1.66,n)*(1.-smoothstep(2.1,3.25,n));
  }
  sky+=light*brightness;
  sky+=vec3(grain(gl_FragCoord.xy)/340.);
  outColor=vec4(sky,1.);
}`;
  const sun=planes+`
uniform vec3 axisX,axisY,axisZ;
uniform vec3 solarPole,solarEast,solarPrime;
uniform float phase;
vec3 pat(vec2 p,float m){return textureLod(flow,p,m).rgb;}
float arcs(float a,float r,float seed,float k,float height, float sweep){
  // Coronal loops anchored on both sides, with an envelope along the arch.
  float ang=sin((a-seed)*PI)*2./k;
  float bell=1.-ang*ang;
  float width=.004+.005*(1.+bell);
  float path=height*sqrt(max(0.,bell))*(.92+.40*sweep+.21*sin(seed*239.)*ang);
  float d=r-path;
  float glow=exp(-abs(d)*29.)*.11;
  float ray=exp(-sq((d+sweep*.015)/width))*.46;
  float strand=exp(-sq((d-.014-sweep*.009)*165.))*.45;
  return (glow*.63+ray*.89+strand*.75)*smoothstep(-.075,.07,bell)*smoothstep(-.41,.4,sweep+.21*ang+.11);
}
float granulation(vec2 uv,float mip,float u,float v,float depth){
    vec3 broad=pat(uv+.012*vec2(u,v),.6+mip);
    vec3 flow2=pat(uv*2.-.014*vec2(v,u)+.25,mip+.24);
    vec2 drift=.022*broad.rg+.011*flow2.gr*vec2(u,v);
    vec3 convection=pat(uv+drift+vec2(.319,.147),mip+.25);
    vec3 granules=pat(uv*2.+drift+.024*convection.rg,mip+.38);
    float f=.31*convection.b+.20*granules.b+.21*broad.b+.12*flow2.r+.16*convection.g;
    float patches=smoothstep(.57,.98,broad.g)*smoothstep(.42,.91,convection.r);
    float crack=pat(uv+.016*flow2.gr,.34+mip).r;
    float threads=exp(-abs(crack-.52)*22.)*convection.b;
    return sat(.119+.97*f+.20*depth-.53*patches+.18*threads-.155*pow(1.-depth,2.));
}
void main(){
  vec2 p=pos/size;
  float r=length(p);
  float aa=pixel/size;
  float d=max(0.,r-1.);
  float a=atan(p.y,p.x)/TAU;
  float t=phase;
  float u=sin(t), v=cos(t);
  vec3 tint=vec3(1.,.485,.095);
  vec3 corona=vec3(0.);
  if(r>1.-aa){
    if(d>.66){outColor=vec4(0.);return;}
    vec3 bands=pat(vec2(a,d*.13-.052*u)+.014*vec2(u,v),1.5);
    float stretch=exp(-d*1.67);
    float ray=pat(vec2(a*2.+bands.g*.031,d*.116-.025*v),1.3).r;
    float edge=pat(vec2(a,.33-d*.35+t/TAU),1.15).b;
    vec2 finePos=vec2(a+bands.r*.042*min(d,.65), d*.23-t/TAU);
    float needle=pat(finePos,.38).b;
    float bloom=(.35+.64*bands.g+1.3*sq(bands.r));
    corona=tint*(.356*stretch+.14*exp(-d*.65))*bloom*.85;
    corona+=vec3(1.,.665,.242)*exp(-d*2.35)*(1.48*pow(ray,3.)+.22*needle*ray)*fx;
    corona+=vec3(1.,.30,.036)*(.83*pow(needle,2.)+.40*edge)*exp(-d*(7.+14.*bands.r))*fx;
    corona+=vec3(1.,.51,.10)*(.38+sq(edge)*1.34)*exp(-d*28.);
    if(d<.32){
    float sweep=pat(vec2(2.*a,d*.31)+.03*vec2(v,u),.3).r-.5;
    float loop=arcs(a,d,.345,.148,.137+.018*u,sweep)
      +arcs(a,d,-.076,.22,.193+.014*v,sweep)+arcs(a,d,.102,.093,.092+.014*v,sweep)
      +arcs(a,d,-.343,.13,.10-.013*u,sweep)+arcs(a,d,.47,.12,.064-.012*v,sweep);
    corona+=vec3(1.,.45,.09)*loop*(.67+.5*needle)*fx;
    }
    corona*=1.-smoothstep(1.18,1.66,r);
  }
  float cover=1.-smoothstep(1.-aa*.63,1.+aa*.63,r);
  vec3 col=vec3(0.);
  if(cover>0.){
    vec3 n=vec3(p,sqrt(max(0.,1.-dot(p,p))));
    vec3 scene=axisX*p.x+axisY*p.y+axisZ*n.z;
    vec3 sp=vec3(dot(scene,solarPrime),dot(scene,solarEast),dot(scene,solarPole));
    vec2 uv=vec2(atan(sp.y,sp.x)/TAU,asin(clamp(sp.z,-1.,1.))/TAU);
    float mip=clamp(log2(1.7*aa*112.)-n.z,0.,2.);
    float power=granulation(uv,mip,u,v,n.z);
    // Blend a second polar chart into the cap to avoid pinched longitudes.
    if(abs(sp.z)>.55){
      vec2 poleUv=vec2(atan(sp.z,sp.y)/TAU,asin(clamp(sp.x,-1.,1.))/TAU);
      power=mix(power,granulation(poleUv,mip,v,-u,n.z),smoothstep(.55,.79,abs(sp.z)));
    }
    col=mix(vec3(.61,.072,.013),vec3(1.,.345,.023),smoothstep(.14,.55,power));
    col=mix(col,vec3(1.,.798,.222),smoothstep(.51,.89,power));
    col=mix(col,vec3(1.,.997,.805),smoothstep(.76,1.,power));
    col+=vec3(.11,.38,.26)*pow(1.-n.z,9.);
    col*=vec3(1.,.927,.852);
  }
  col*=vec3(pow(brightness,.48),pow(brightness,.73),brightness);
  outColor=vec4(col*cover+corona*brightness*(1.-cover),cover);
}`;
  const planet=planes+`
uniform sampler2D albedo,clouds,night;
uniform vec3 pole,prime,east,light,scatter;
uniform int id;
uniform float oblate,meridian,cloudPhase;
const vec3 sunColor=vec3(1.,.957,.878);
const vec3 fill=vec3(.031,.042,.063);
float band(float r,float lo,float hi,float width){
  return smoothstep(lo-width,lo+width,r)*(1.-smoothstep(hi-width,hi+width,r));
}
// Broad A/B/C ring optical depths, Cassini division, Encke gap and F ring.
float rings(float r,float width){
  float f=band(r,1.235,1.529,width)*.23+band(r,1.528,1.947,width)*.87
          +band(r,1.948,2.025,width)*.095+band(r,2.028,2.268,width)*.66
          +band(r,2.319,2.327,width)*.38;
  float gap=1.-.74*band(r,2.202,2.215,width);
  float s=sin(r*157.)*.07+sin(r*62.+sin(r*59.))*.055;
  float t=sin(r*371.)*.14+sin(r*543.)*.074;
  return sat(f*(.965+s*(1.-smoothstep(.006,.021,width))+t*(1.-smoothstep(.002,.008,width)))*gap);
}
vec3 unpackMap(vec2 tc) {
  // Avoid the longitude seam in derivative-based mip selection.
  vec2 dx=dFdx(tc),dy=dFdy(tc);
  dx.x-=round(dx.x);
  dy.x-=round(dy.x);
  vec3 c=textureGrad(albedo,tc,dx*.68,dy*.68).rgb;
  if(id==0)c=mix(c,vec3(dot(c,vec3(.333))),.83)*vec3(2.55,2.33,2.12);
  if(id==1)c=c*vec3(1.02,.872,.667);
  if(id==3)c=pow(c,vec3(1.16))*vec3(1.21,.95,.8);
  if(id==4)c=pow(c,vec3(1.62))*vec3(1.135,1.073,1.023);
  if(id==5)c=pow(c,vec3(1.34))*vec3(1.03,1.,.94);
  if(id==6)c=c*vec3(.73,1.,1.06);
  if(id==7)c=c*vec3(.82,.93,1.2);
  return c;
}
void main(){
  vec2 p=local*size;
  float aa=pixel;
  // Analytic ray/oblate ellipsoid intersection. Normal from the gradient.
  float k=1./sq(1.-oblate)-1., np=dot(p,pole.xy);
  float A=1.+k*sq(pole.z), B=k*np*pole.z, C=dot(p,p)+k*np*np-1.;
  float discr=B*B-A*C;
  float zz=(-B+sqrt(max(0.,discr)))/A;
  float cover=smoothstep(-aa*A*1.24,aa*A*1.24,discr);
  vec3 point=vec3(p,zz);
  vec3 n=normalize(point+pole*k*dot(point,pole));
  float nd=dot(n,light);
  float lit=smoothstep(-.085,.102,nd);
  float diffuse=pow(max(0.,nd),.58);
  float mu=max(0.,n.z);
  float longitude=atan(dot(point,east),dot(point,prime));
  float latitude=asin(clamp(dot(id==2?n:normalize(point),pole),-1.,1.));
  vec2 uv=vec2(longitude/TAU+meridian,.5-latitude/PI);
  vec3 base=unpackMap(uv);
  vec3 spec=vec3(0.),emission=vec3(0.);
  vec3 rim=scatter;
  if(id==2){
    float ocean=smoothstep(.019,.065,base.b-max(base.r,base.g));
    float cloud=textureLod(clouds,vec2(uv.x+cloudPhase,uv.y),clamp(log2(aa*230.),.2,5.)).r;
    cloud=pow(cloud,.79);
    base=mix(base*vec3(1.24,1.35,1.17),vec3(.022,.174,.391)+base*.59,ocean);
    base=mix(base,vec3(.99,.994,1.),cloud*.97);
    vec3 H=normalize(light+vec3(0,0,1.));
    spec=vec3(.89,.969,1.)*pow(max(0.,dot(H,n)),53.)*ocean*(1.-cloud)*.76*smoothstep(0.,.08,nd);
    emission=textureLod(night,uv,clamp(log2(aa*185.),.1,5.)).rgb*(1.-lit)*(1.-cloud*.77)*vec3(1.7,1.19,.66);
  }
  float ringLight=0.,shadow=0.;
  float den=dot(pole,light);
  if(id==5 && abs(den)>.0001){
    float h=-dot(point,pole)/den;
    float radius=length(point+h*light);
    float filterWidth=clamp(.8*fwidth(radius),aa*1.45,.24);
    if(h>0.)shadow=rings(radius,filterWidth)*.74;
    ringLight=.12*max(0.,1.-4.*abs(dot(point,pole)));
  }
  vec3 col=base*vec3(.129,.143,.179)+fill*.21;
  if(id==0)col+=base*vec3(.083,.068,.054);
  col+=(base*sunColor*(.135*lit+.925*diffuse)+spec)*(.76+.24*brightness)*(1.-shadow);
  col+=base*ringLight*vec3(1.,.87,.65);
  col+=rim*(.06+.60*lit+.35*diffuse)*pow(1.-min(mu,1.),2.7);
  col+=emission;
  col*=.864+.136*mu;
  // Soft shoulder avoids clipped highlights in gas-giant clouds.
  vec3 shoulder=max(col-.78,vec3(0.));
  col=min(col,vec3(.78))+.22*(1.-exp(-shoulder/.22));
  float edge=sqrt(max(0.,1.-discr/A))-1.;
  vec3 haze=rim*(.15+.73*sat(nd+.2))*exp(-max(0.,edge)*35.);
  haze+=rim*.072*exp(-max(0.,edge)*7.)*(.25+.75*lit);
  col=col*cover+haze*(1.-cover);
  if(id==5 && abs(pole.z)>.002){
    float z=-np/pole.z;
    vec3 q=vec3(p,z);
    float r=length(q);
    float width=clamp(.88*fwidth(r),.001,.13);
    float alpha=rings(r,width)*((z<zz)?(1.-cover):1.);
    float behind=dot(q,light);
    float pen=length(q-light*behind);
    float sha=(1.-smoothstep(.91,1.015,pen))*(1.-step(0.,behind));
    float variation=.5+.5*sin(r*92.+sin(r*41.))*(1.-smoothstep(.012,.036,width));
    vec3 ring=mix(vec3(.92,.805,.665),vec3(.64,.532,.414),variation*.47);
    ring*=1.-.77*sha;
    ring*=.88+.12*sat(den*sign(pole.z)*3.);
    col=mix(col,ring,alpha);
    cover=cover+alpha*(1.-cover);
  }
  outColor=vec4(col,cover);
}`;
  const composite=planes+`
uniform sampler2D cached;
uniform vec2 origin;
void main(){
  outColor=texelFetch(cached,ivec2(gl_FragCoord.xy-origin),0);
}`;
  root.HelioShaders={base,quad,space,sun,planet,composite};
})(globalThis);
