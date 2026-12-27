/* Installed before Lively can send asynchronous property/playback callbacks. */
(function(root){
  'use strict';
  const events=root.HelioEvents={
    pending:[], paused:false, change(){},save(){},playback(){},
    property(k,v){this.pending.push([k,v]);}
  };
  root.livelyPropertyListener=(key,value)=>events.property(key,value);
  root.livelyWallpaperPlaybackChanged=(data)=>{
    try{
      const payload=typeof data==='string'?JSON.parse(data):data;
      const next=payload?.IsPaused??payload?.isPaused;
      if(typeof next!=='boolean')return;
      events.paused=next;
      events.playback();
    }catch{ /* Ignore incomplete messages from a host. */ }
  };
})(globalThis);
