/* WebGL 2 renderer. Opaque background cached separately from 3D objects.
   No network, external libraries, pre-rendered planet positions or audio. */
(function(root){
  'use strict';
  const M=HelioModel, S=HelioShaders;
  const albedos=['mercury','venus','earth-day','mars','jupiter','saturn','uranus','neptune'];
  const textures=['flow','space',...albedos,'earth-clouds','earth-night'];
  const scatter=[[.31,.239,.158],[1,.65,.27],[.22,.575,1.], [.665,.295,.13],
    [.637,.483,.357],[.801,.61,.397],[.232,.662,.80],[.204,.387,.91]];
  const flattening=[0,0,.0033528,.00589,.06487,.09796,.02293,.0171];
  // Longitude of the texture centre depends on the map's original projection.
  const meridian=[.5,.5,.5,0,.5,.5,.5,.5];
  const widthFactor=[1.36,1.36,1.42,1.36,1.32,2.38,1.4,1.4];
  function sceneError(key,detail=''){
    const localized=()=>HelioControls.text()[key]+(detail?' — '+detail:'');
    return Object.assign(new Error(localized()),{localized});
  }
  function createProgram(gl,vsrc,fsrc){
    const p=gl.createProgram();
    function compile(type,src){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,src);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
        throw Error(gl.getShaderInfoLog(shader));
      }
      gl.attachShader(p,shader);gl.deleteShader(shader);
    }
    compile(gl.VERTEX_SHADER,vsrc);compile(gl.FRAGMENT_SHADER,fsrc);
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    const bindings=[];
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const {type,name}=gl.getActiveUniform(p,i);
      const loc=gl.getUniformLocation(p,name);
      switch(type){
        case gl.SAMPLER_2D:
        case gl.INT: bindings.push([name,v=>gl.uniform1i(loc,v)]);break;
        case gl.FLOAT: bindings.push([name,v=>gl.uniform1f(loc,v)]);break;
        case gl.FLOAT_VEC2: bindings.push([name,v=>gl.uniform2fv(loc,v)]);break;
        case gl.FLOAT_VEC3: bindings.push([name,v=>gl.uniform3fv(loc,v)]);break;
        default: throw Error('Unknown uniform '+name);
      }
    }
    return uniforms=>{
      gl.useProgram(p);
      for(const [name,set] of bindings){
        if(uniforms[name]===undefined) throw Error('Missing uniform '+name);
        set(uniforms[name]);
      }
    };
  }
  async function loadTexture(gl,key,unit){
    const image=new Image();
    const isSpace=key==='space', isField=key==='flow';
    const path=(isSpace||isField?'assets/'+key+'.png':'assets/maps/'+key+'.jpg');
    image.src=root.HelioAssets?.[key]||path;
    try{ await image.decode(); }catch(e){ throw sceneError('resource',path); }
    // A 2K map oversamples even the largest planet, so cap GPU allocation.
    let src=image;
    const maxWidth=isSpace?3840:2048;
    if(image.width>maxWidth && root.createImageBitmap){
      src=await createImageBitmap(image,{resizeWidth:maxWidth,resizeHeight:Math.round(maxWidth*image.height/image.width),resizeQuality:'high'});
    }
    const tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,isSpace?gl.CLAMP_TO_EDGE:gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,isField?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
    gl.generateMipmap(gl.TEXTURE_2D);
    if(src!==image)src.close();
    return tex;
  }

  // IAU solar spin, equatorial J2000 to ecliptic J2000. Turbulence rides on
  // this frame, while all real planets use the frames supplied by HelioAstro.
  function sunOrientation(utcMs){
    const a=286.13*M.RAD,b=63.87*M.RAD, eps=-23.439291111*M.RAD;
    const w=((84.176+14.1844*HelioAstro.ttDays(utcMs))%360)*M.RAD;
    const c=Math.cos,s=Math.sin;
    const rot=([x,y,z])=>[x,y*c(eps)-z*s(eps),z*c(eps)+y*s(eps)];
    const solarPole=rot([c(a)*c(b),s(a)*c(b),s(b)]), asc=rot([-s(a),c(a),0]);
    const solarPrime=M.add(M.mul(asc,c(w)),M.mul(M.cross(solarPole,asc),s(w)));
    return {solarPole,solarPrime,solarEast:M.cross(solarPole,solarPrime)};
  }
  class Renderer {
    constructor(canvas){
      this.canvas=canvas;
      const gl=this.gl=canvas.getContext('webgl2',{
        alpha:false,antialias:false,premultipliedAlpha:true,depth:true,stencil:false,
        preserveDrawingBuffer:false,powerPreference:'default'
      });
      if(!gl)throw sceneError('webgl');
      const program=(v,f)=>createProgram(gl,v,f);
      this.space=program(S.quad,S.space);
      this.sun=program(S.quad,S.sun);
      this.planet=program(S.quad,S.planet);
      this.composite=program(S.quad,S.composite);
      this.layerFBO=gl.createFramebuffer();
      this.layers=albedos.map(()=>({texture:gl.createTexture(),w:0,h:0,stamp:null}));
      this.debris=new HelioDebris(gl,program);
      this.fbo=gl.createFramebuffer();
      this.sky=gl.createTexture();
      this.unit=Object.fromEntries(textures.map((k,i)=>[k,i]));
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
      // Load two at a time to keep the startup decode peak bounded.
      this.ready=(async()=>{
        for(let i=0;i<textures.length;i+=2)
          await Promise.all(textures.slice(i,i+2).map(key=>loadTexture(gl,key,this.unit[key])));
      })();
    }
    resize(width,height,dpr,quality){
      const gl=this.gl;
      const factor=Math.min(dpr*[.63,.84,1][quality],
        gl.getParameter(gl.MAX_TEXTURE_SIZE)/Math.max(width,height),
        Math.sqrt([2304000,4147200,8847360][quality]/(width*height)));
      const w=Math.max(2,Math.round(width*factor)), h=Math.max(2,Math.round(height*factor));
      if(this.w===w && this.h===h)return;
      this.w=this.canvas.width=w;
      this.h=this.canvas.height=h;
      gl.viewport(0,0,w,h);
      gl.activeTexture(gl.TEXTURE0+textures.length);
      gl.bindTexture(gl.TEXTURE_2D,this.sky);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.sky,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw sceneError('memory');
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      this.cacheKey=null;this.solarTime=null;
      for(const layer of this.layers)layer.stamp=null;
    }
    render(bodies,view,cfg,utcMs,seconds){
      const gl=this.gl;
      const {cam,half,scale,sun}=view;
      const common={
        pixel:1/scale, halfView:half, time:seconds, phase:(seconds*.135)%M.TAU,
        axisX:cam.x,axisY:cam.y,axisZ:cam.z,center:[0,0],
        brightness:cfg.sun/100,fx:cfg.effects/100,
        flow:this.unit.flow, stars:this.unit.space, clouds:this.unit['earth-clouds'], night:this.unit['earth-night']
      };
      // The sky and broad dust use a framebuffer. In "now" the orbit mesh
      // is refreshed hourly or when the view changes. The live bodies are separate.
      const key=[cfg.tilt,cfg.azimuth,cfg.roll,cfg.zoom,cfg.sun,cfg.effects,cfg.orbits,
        scale.toFixed(5),sun.toFixed(3)].join(',');
      const refresh=this.cacheKey!==key;
      if(refresh){
        gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);
        gl.disable(gl.BLEND);
        this.space({...common,extent:half,size:sun,starGain:1.11});
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        this.cacheKey=key;
      }
      // With preserveDrawingBuffer=false, begin the new default buffer
      // before blitting. A late clear on ANGLE may discard the sky blit.
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      this.composite({...common,extent:half,cached:textures.length,origin:[0,0]});
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      gl.enable(gl.BLEND);
      const updateTracks=refresh || !this.orbitTime || Math.abs(utcMs-this.orbitTime)>3600000;
      this.debris.drawOrbits(bodies,view,common,cfg,updateTracks);
      if(updateTracks)this.orbitTime=utcMs;
      this.debris.draw(common,cfg);
      if(this.solarTime!==utcMs){this.solar=sunOrientation(utcMs);this.solarTime=utcMs;}
      this.sun({...common,...this.solar,size:sun,extent:[sun*1.66,sun*1.66]});
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      for(const p of [...view.planets].sort((a,b)=>a.center[2]-b.center[2])){
        const id=p.id, f=widthFactor[id], edge=f*p.size;
        const layer=this.layers[id];
        const stamp=key+'|'+utcMs;
        const unit=textures.length+1;
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,layer.texture);
        if(layer.stamp!==stamp){
          // Rasterise each textured, lit body only once per ephemeris sample.
          // Keep the subpixel phase in the original viewport. No resampling.
          const radius=Math.ceil(edge*scale)+2, dim=radius*2;
          const x=Math.floor(this.w*.5+p.center[0]*scale)-radius;
          const y=Math.floor(this.h*.5+p.center[1]*scale)-radius;
          if(layer.w!==dim){
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,dim,dim,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
            layer.w=dim;
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER,this.layerFBO);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,layer.texture,0);
          gl.viewport(-x,-y,this.w,this.h);
          gl.disable(gl.BLEND);
          gl.clear(gl.COLOR_BUFFER_BIT);
          this.planet({...common,center:p.center.slice(0,2),extent:[edge,edge],
            pixel:common.pixel/p.size,size:f,pole:p.pole,prime:p.prime,east:p.east,light:p.light,id,
            scatter:scatter[id], oblate:flattening[id],meridian:meridian[id],albedo:this.unit[albedos[id]],
            cloudPhase:((utcMs/86400000)*.048)%1});
          gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);
          gl.viewport(0,0,this.w,this.h);
          gl.enable(gl.BLEND);
          layer.origin=[x,y];
          layer.center=[(x+radius-this.w*.5)/scale,(y+radius-this.h*.5)/scale];
          layer.extent=[radius/scale,radius/scale];
          layer.stamp=stamp;
        }
        this.composite({...common,center:layer.center,extent:layer.extent,cached:unit,origin:layer.origin});
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }
      gl.disable(gl.BLEND);
    }
  }
  root.HelioRenderer=Renderer;
})(globalThis);
