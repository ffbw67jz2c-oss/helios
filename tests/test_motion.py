"""Verify motion after long uptime without waiting or touching OS clocks."""
from pathlib import Path
import argparse
from playwright.sync_api import sync_playwright
from web_env import open_app,wait,assert_ok,launch,APP


def check(browser,package):
    p=open_app(browser,1024,576,package=package,init='Date.now=()=>Date.parse("2026-12-27T16:00:00Z");')
    wait(p)
    p.evaluate("""() => {
       const r=HelioRenderer.prototype.render;
       HelioRenderer.prototype.render=function(...args){
           window.testDraw=t=>r.call(this,...args.slice(0,4),t);
           return r.apply(this,args);
       };
    }""")
    wait(p,'!!window.testDraw')
    pairs=p.evaluate("""()=>{
        livelyWallpaperPlaybackChanged({IsPaused:true});
        const gl=document.querySelector('canvas').getContext('webgl2');
        const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
        function pixels(t){
            testDraw(t);
            const rgb=new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,rgb);
            return rgb;
        }
        const compare=(start,step)=>{
            const a=pixels(start),b=pixels(start+step);
            let changed=0,delta=0;
            for(let i=0;i<w*h;i++){
                const x=i%w-w/2,y=Math.floor(i/w)-h/2;
                if(Math.abs(x)<.2*w && Math.abs(y)<.3*h)continue;
                let diff=0;
                for(let k=4*i;k<4*i+3;k++)diff+=Math.abs(a[k]-b[k]);
                if(diff>0)changed++;
                delta+=diff;
            }
            return [changed,delta];
        };
        return {
            duplicate:compare(1234.125,0),
            firstMinute:compare(10,1/30),
            oneYear:compare(365*86400,1/30),
            longFrame:compare(365*86400,1/60),
            boundary:compare(4096-1/60,1/30),
            fiveYears:compare(5*365*86400-1/60,1/30),
            backward:compare(0,1/30)
        };
    }""")
    print("Decorative motion outside centre",pairs,flush=True)
    assert pairs['duplicate']==[0,0]
    for name,(changed,delta) in pairs.items():
        if name=='duplicate':continue
        assert changed>300 and delta>1000,name
        # A discontinuous phase reset or a huge jump moves most particles.
        assert delta<pairs['firstMinute'][1]*3,name
    assert_ok(p)
    p.close()

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--package',type=Path,default=APP)
    with sync_playwright() as pw:
        browser=launch(pw)
        check(browser,args.parse_args().package)
        browser.close()
