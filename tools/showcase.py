"""Record the actual app using virtual input clocks for deterministic video frames.
No frame-count-based time is used by the wallpaper. No sound is recorded."""
from pathlib import Path
import sys
import argparse
import subprocess
import datetime as dt
import time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from playwright.sync_api import sync_playwright
from web_env import open_app, wait, launch, assert_ok, APP

TEST_INPUT="""{
  let mono=10000, nextId=0;
  let queue=new Map();
  performance.now=()=>mono;
  window.requestAnimationFrame=fn=>{queue.set(++nextId,fn);return nextId};
  window.cancelAnimationFrame=key=>queue.delete(key);
  Date.now=()=>Date.parse("2026-12-27T15:59:57Z")+Math.round(mono-10000);
  window.sampleFrame=([t,command])=>{
    mono=10000+t;
    if(command)livelyPropertyListener(command,true);
    const old=queue;queue=new Map();
    for(const fn of old.values())fn(mono);
    const s=Helio.snapshot();
    return [s.frames,s.epoch,s.rate];
  };
}"""

def record(opts):
    folder=opts.frames
    folder.mkdir(exist_ok=True,parents=True)
    total=opts.frames_count or 22*opts.fps
    home=round((3+121/7)*opts.fps)+1
    package=opts.package
    with sync_playwright() as pw:
        browser=launch(pw)
        p=open_app(browser,opts.width,opts.width*9//16,package=package,init=TEST_INPUT)
        wait(p,'window.Helio?.snapshot().ready')
        p.evaluate("livelyPropertyListener('fps',1)")
        start=time.monotonic()
        for i in range(total):
            cmd='week' if i==3*opts.fps else 'now' if i==home else None
            frames,epoch,rate=p.evaluate('params=>sampleFrame(params)',[i*1000/opts.fps,cmd])
            assert frames==i+1,(i,frames,epoch,rate)
            if 3*opts.fps<=i<home:
                target=dt.datetime(2026,12,27,16,tzinfo=dt.timezone.utc).timestamp()*1000
                assert rate==604800 and abs(epoch-(target+(i/opts.fps-3)*604800000))<1
            else:
                assert rate==1
            p.screenshot(type='jpeg',quality=97,path=folder/f'{i:05d}.jpg')
            if i%60==0 or i+1==total:
                print(i+1,total,round(time.monotonic()-start,2),dt.datetime.fromtimestamp(epoch/1000,dt.timezone.utc),flush=True)
        assert_ok(p)
        browser.close()
    if opts.target:
        subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-framerate',str(opts.fps),
          '-i',str(folder/'%05d.jpg'),'-frames:v',str(total),'-an','-c:v','libx264','-preset','medium',
          '-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(opts.target)],check=True)

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--package',type=Path,default=APP)
    args.add_argument('--frames',type=Path,required=True)
    args.add_argument('--target',type=Path)
    args.add_argument('--fps',type=int,default=60)
    args.add_argument('--width',type=int,default=1600)
    args.add_argument('--frames-count',type=int)
    record(args.parse_args())
