"""Capture the real HTML controls in Chromium, using a visible presentation pointer."""
import sys
from pathlib import Path
import argparse, subprocess
from playwright.sync_api import sync_playwright
from showcase import TEST_INPUT
from web_env import open_app, launch, wait, assert_ok, snapshot

def record(kit, folder):
    folder.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        b=launch(pw)
        still=open_app(b,2560,1440,package=kit/'SolarSystem-Lively.zip')
        wait(still,'window.Helio?.snapshot().frames>8')
        still.screenshot(path=kit/'Helios-Gear.png')
        still.locator('#open').click()
        still.locator('#side').click()
        still.locator('#opt-labels').check()
        wait(still,'!document.querySelector("#names").hidden')
        still.screenshot(path=kit/'Helios-Panel.png')
        still.locator('#lang-en').click()
        wait(still,"document.querySelector('#names span').textContent==='Mercury'")
        still.screenshot(path=kit/'Helios-Panel-EN.png',animations='disabled')
        assert_ok(still)
        still.close()
        p=open_app(b,1600,900,package=kit/'SolarSystem-Lively.zip',init=TEST_INPUT)
        wait(p,'window.Helio?.snapshot().ready')
        p.emulate_media(reduced_motion='reduce')
        p.evaluate("""()=>{
          let cursor=document.createElement('div');
          cursor.id='demoCursor';
          cursor.style.cssText='position:fixed;left:0;top:0;pointer-events:none;z-index:9999;filter:drop-shadow(0 2px 2px #0009);';
          cursor.innerHTML='<svg viewBox="0 0 26 32" style="width:26px;height:32px;stroke:#111;fill:white;stroke-width:1.5"><path d="M1 1v25l6-6 5 10 5-3-5-9 10-.5Z"/></svg>';
          document.body.append(cursor);
          window.addEventListener('pointermove',e=>cursor.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)');
          window.addEventListener('pointerdown',()=>cursor.style.filter='drop-shadow(0 0 7px #ffb538) brightness(.74)');
          window.addEventListener('pointerup',()=>cursor.style.filter='drop-shadow(0 2px 2px #0009)');
        }""")
        xy=[1220,112]
        index=0
        def frame(n):
            nonlocal index
            for j in range(n):
                s=p.evaluate('t=>sampleFrame([t,null])',index*1000/30)
                assert s[0]==index+1,s
                p.screenshot(path=folder/f'{index:04d}.jpg',type='jpeg',quality=96)
                index+=1
        def move(sel,n=14,x=.5):
            nonlocal xy
            if isinstance(sel,str):
                r=p.locator(sel).bounding_box()
                dest=(r['x']+x*r['width'],r['y']+r['height']*.5)
            else:dest=sel
            for i in range(1,n+1):
                t=i/n
                t=t*t*(3-2*t)
                p.mouse.move(*(a+(q-a)*t for a,q in zip(xy,dest)))
                frame(1)
            xy=dest
        def click(sel,hold=14):
            move(sel,16);frame(3)
            p.mouse.down();frame(3);p.mouse.up();frame(hold)
        p.mouse.move(*xy);frame(13)
        click('#open',20)
        click('#side')
        click('#opt-labels',22)
        click('#lang-en',32)
        assert p.locator('#names span').first.text_content()=='Mercury'
        move('#opt-tilt',14,.787);p.mouse.down()
        move('#opt-tilt',34,.49);p.mouse.up();frame(12)
        click('#home',10)
        click('[data-tab=graphics]',12)
        move('#opt-sun',13,.68);p.mouse.down()
        move('#opt-sun',24,.32);p.mouse.up();frame(10)
        click('[data-tab=timeOptions]',20)
        click('#week',36)
        click('#now',14)
        click('#lang-ru',18)
        click('#reset',9)
        click('#done',10)
        move((1460,915),22);frame(28)
        assert snapshot(p)['rate']==1 and p.locator('#panel').is_hidden()
        assert_ok(p)
        b.close()
    print('Frames recorded:',index,flush=True)
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-framerate','30','-i',str(folder/'%04d.jpg'),
              '-frames:v',str(index),'-an','-c:v','libx264','-preset','fast','-crf','16','-pix_fmt','yuv420p',
              '-movflags','+faststart',str(kit/'Helios-Gear.mp4')],check=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('kit',type=Path)
    parser.add_argument('folder',type=Path)
    opt=parser.parse_args()
    record(opt.kit,opt.folder)
