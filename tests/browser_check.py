"""Exercise the actual JavaScript entry points with local test inputs and no live network."""
import argparse
import datetime as dt
import json
from pathlib import Path
import math
import time
from playwright.sync_api import sync_playwright
from web_env import APP,ROOT,launch,open_app,wait,snapshot,set_properties,assert_ok,save_report
from test_sky import check as verify_sky
from test_motion import check as verify_motion

BASE="2026-12-27T16:00:00Z"
def millis(iso):
    return int(dt.datetime.fromisoformat(iso).timestamp()*1000)

INIT=f"""window.testUTC={millis(BASE)}; Date.now=()=>window.testUTC;"""
RESULTS=[]
def ok(description):
    RESULTS.append(description)
    print("OK",description,flush=True)

def current(page,iso):
    epoch=millis(iso)
    page.evaluate('(ms)=>{window.testUTC=ms}',epoch)
    wait(page,f"Helio.snapshot().epoch==={epoch}")
    state=snapshot(page)
    assert state['epoch']==epoch
    assert state['rate']==1 and len(state['planets'])==8
    ref=page.evaluate('ms=>HelioAstro.sample(ms).map(b=>b.p)',epoch)
    assert [b['p'] for b in state['planets']]==ref
    return state['planets']


def test_language(browser,package,preview):
    for src,locale,initial,selected in [(package,'ru-RU','ru','en'),
                                        (preview,'en-US','en','ru'),
                                        (package,'de-DE','en','ru')]:
        p=open_app(browser,1090,690,package=src,init=INIT,locale=locale)
        wait(p)
        assert snapshot(p)['lang']==initial
        previous=current(p,BASE)
        p.locator('#open').click()
        p.locator('#opt-labels').check()
        p.locator('#opt-tilt').fill('41')
        wait(p,'Helio.snapshot().settings.tilt===41 && !document.querySelector("#names").hidden')
        p.locator('#lang-'+selected).click()
        assert p.locator('html').get_attribute('lang')==selected
        assert snapshot(p)['settings']['tilt']==41
        assert p.locator('#names span').all_text_contents()[2]==('Earth' if selected=='en' else 'Земля')
        assert p.locator('#opt-tilt').get_attribute('aria-label')==('Tilt from overhead' if selected=='en' else 'Наклон от вида сверху')
        assert [b['p'] for b in snapshot(p)['planets']]==[b['p'] for b in previous]
        p.locator('[data-tab=timeOptions]').click()
        p.locator('#week').click()
        wait(p,'Helio.snapshot().rate===604800')
        p.locator('#lang-'+initial).click()
        assert snapshot(p)['rate']==604800
        p.locator('#lang-'+selected).click()
        p.reload()
        wait(p)
        state=snapshot(p)
        assert state['lang']==selected and state['rate']==1 and state['settings']['tilt']==41
        p.evaluate('testUTC=Date.UTC(2110,0,1)')
        wait(p,'Helio.snapshot().outside')
        for code,word in [('en','supported range'),('ru','эфемерид')]:
            if p.locator('#panel').is_hidden():p.locator('#open').click()
            p.locator('#lang-'+code).click()
            assert word in p.locator('#notice').text_content()
        p.evaluate('testUTC=Date.UTC(2026,11,27,16)')
        wait(p,'!Helio.snapshot().outside')
        assert_ok(p)
        p.close()
    ok('Helios detects the language, switches between English and Russian without moving the planets, remembers the selection and translates date warnings.')


def test_gear(browser,package):
    p=open_app(browser,1280,720,init=INIT,package=package)
    wait(p)
    card=dict(sun=98,fps=0,labels=False,tilt=53)
    set_properties(p,**card)
    gear=p.locator('#open')
    box=gear.bounding_box()
    assert box['x']>1200 and box['y']<40 and 30<=box['width']<=45,box
    gear.click()
    p.locator('#side').click()
    assert p.locator('#panel').bounding_box()['x']<50
    p.locator('#opt-labels').check()
    p.locator('#opt-tilt + button').click()
    p.locator('[data-tab=graphics]').click()
    p.locator('#opt-sun').fill('75')
    p.locator('#choice-fps-1').click()
    p.locator('#done').click()
    assert gear.is_visible() and p.locator('#panel').is_hidden()
    edited=dict(sun=75,fps=1,labels=True,tilt=54)
    assert edited.items()<=snapshot(p)['settings'].items()
    p.reload()
    wait(p)
    set_properties(p,**card)
    assert edited.items()<=snapshot(p)['settings'].items()
    set_properties(p,sun=90)
    assert snapshot(p)['settings']['sun']==90
    gear.click()
    p.locator('#reset').click()
    assert card.items()<=snapshot(p)['settings'].items()
    p.locator('#close').click()
    assert_ok(p)
    p.close()
    ok('The gear opens the settings panel. The panel can switch sides, edits apply immediately and persist when Lively replays its settings, and reset restores the defaults.')


def test_clock(browser,package):
    p=open_app(browser,1024,576,init=INIT,package=package)
    wait(p)
    assert p.locator('#open').is_visible() and p.locator('#panel').is_hidden()
    assert all('.test/' not in path and 'http:' not in path for path in p.actions)
    first=current(p,BASE)
    ok("The first launch works without an address, geolocation or a network connection.")
    for date in ['2026-12-28','2027-01-27','2027-04-27','2027-06-27',
                 '2027-12-27','2028-02-29','2028-03-01']:
        assert first!=current(p,date+'T16:00:00Z')
    ok("Planetary positions update after one day, one month, four months, six months and a year, including across leap day.")
    assert current(p,BASE)==first
    ok("The model recalculates positions when the input clock moves backward.")
    for suspend,resume in [('{"IsPaused":true}',{'IsPaused':False}),({'IsPaused':True},'{"IsPaused":false}')]:
        p.evaluate('payload=>livelyWallpaperPlaybackChanged(payload)',suspend)
        assert snapshot(p)['blocked']
        before=snapshot(p)['frames']
        p.evaluate('window.testUTC=Date.parse("2032-11-18T21:37:40Z")')
        p.wait_for_timeout(340)
        assert snapshot(p)['frames']==before
        p.evaluate('payload=>livelyWallpaperPlaybackChanged(payload)',resume)
        wait(p,'Helio.snapshot().frames>'+str(before))
        assert snapshot(p)['epoch']==millis("2032-11-18T21:37:40Z")
        current(p,BASE)
    ok("Lively can pause and resume playback using either an object or a JSON string.")
    p.evaluate('''() => {
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    }''')
    before=snapshot(p)['frames']
    p.evaluate('window.testUTC=Date.parse("2039-10-18T21:37:40Z")')
    p.wait_for_timeout(230)
    assert snapshot(p)['frames']==before
    p.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))")
    wait(p,'Helio.snapshot().frames>'+str(before))
    assert snapshot(p)['epoch']==millis("2039-10-18T21:37:40Z")
    ok("The scene catches up to the current time after the window has been hidden for a long interval.")
    for iso in ['1899-12-31T23:59:59Z','2101-01-01T00:00:00Z']:
        p.evaluate('(ms)=>window.testUTC=ms',millis(iso))
        wait(p,'Helio.snapshot().outside && document.querySelector("#sky").hidden')
        assert '1900–2100' in p.locator('#notice').inner_text()
        assert snapshot(p)['epoch'] is None
        current(p,BASE)
        assert p.locator('#notice').is_hidden() and p.locator('canvas').is_visible()
    ok("Dates outside either end of the ephemeris range hide the outdated scene. A valid date restores it.")
    set_properties(p,week=True)
    wait(p,'Helio.snapshot().epoch>window.testUTC+20000000 && !document.querySelector("#demo").hidden')
    assert snapshot(p)['rate']==604800
    set_properties(p,day=True)
    wait(p,'Helio.snapshot().rate===86400')
    set_properties(p,now=True)
    assert current(p,BASE)==first
    assert p.locator('#demo').is_hidden()
    ok("Fast forward shows the simulated time at one week or one day per second. Choosing Now restores the exact real-time positions.")
    set_properties(p,clock=True,labels=True)
    wait(p,'document.querySelector("#hours").textContent==="16:00:00"')
    assert len(p.locator('#names span:visible').all())==8
    assert not p.locator('video,audio').count()
    for q,fraction in [(0,.63),(1,.84),(2,1.)]:
        set_properties(p,quality=q,fps=1,stats=True)
        wait(p,f"Helio.snapshot().width==={round(1024*fraction)}")
    assert '1024' in p.locator('#meter').inner_text()
    ok("Russian labels, the clock, all three graphics presets and the frame rate display work.")
    for w,h in [(1920,1080),(1024,768),(1280,540),(480,854),(2560,1440)]:
        p.set_viewport_size({'width':w,'height':h})
        wait(p,f"Helio.snapshot().width==={w} && Helio.snapshot().height==={h}")
        state=snapshot(p)
        for planet in state['planets']:
            x,y,z=planet['center']
            assert (abs(x)+planet['size'])*state['scale'] < w*.49
            assert (abs(y)+planet['size'])*state['scale'] < h*.49
        for rect in p.locator('#names span').evaluate_all('(nodes)=>nodes.map(n=>n.getBoundingClientRect().toJSON())'):
            assert 0<rect['top']<rect['bottom']<h and 0<rect['left']<rect['right']<w
    ok("Planets and labels fit five window sizes, including 2560 × 1440 and a portrait display.")
    p.set_viewport_size({'width':768,'height':432})
    wait(p,'Helio.snapshot().width===768')
    before=snapshot(p)['frames']
    ext=p.evaluate("""()=>{window.loss=document.querySelector('#sky').getContext('webgl2').getExtension('WEBGL_lose_context');
     if(!loss)return false; loss.loseContext();return true;}""")
    if ext:
        wait(p,'!Helio.snapshot().ready')
        p.wait_for_timeout(200)
        p.evaluate('window.loss.restoreContext()')
        wait(p,f'Helio.snapshot().ready && Helio.snapshot().frames>{before}')
        assert_ok(p)
        ok("The renderer restores the WebGL context and reloads materials.")
    set_properties(p,week=True)
    p.reload()
    wait(p)
    assert current(p,BASE)==first
    ok("Relaunching after fast forward restores real time at 1∶1.")
    assert_ok(p)
    p.close()

def test_zones(browser,package):
    coords=[]
    for zone,hour in [('Asia/Kathmandu','21:45:00'),('Pacific/Kiritimati','06:00:00'),('America/New_York','11:00:00')]:
        p=open_app(browser,768,432,zone=zone,package=package,init=INIT)
        wait(p)
        set_properties(p,clock=True)
        wait(p,f'document.querySelector("#hours").textContent==="{hour}"')
        coords.append(snapshot(p)['planets'])
        if zone=='America/New_York':
            for date,expected in [('2027-03-14T06:59:59Z','01:59:59'),('2027-03-14T07:00:00Z','03:00:00'),
                                  ('2027-11-07T05:59:59Z','01:59:59'),('2027-11-07T06:00:00Z','01:00:00')]:
                current(p,date)
                assert p.locator('#hours').inner_text()==expected
        assert_ok(p)
        p.close()
    assert coords[0]==coords[1]==coords[2]
    ok("The same UTC instant produces the same planetary positions in three time zones. Clock checks cover a fractional offset, a date change and both daylight saving transitions.")

def test_preview(browser,package):
    p=open_app(browser,1280,720,preview=True,zone='Asia/Kathmandu',package=package,init=INIT)
    wait(p)
    p.keyboard.press("s")
    p.locator('#opt-labels').check()
    p.locator('#opt-roll').fill('13')
    p.locator('#opt-tilt').fill('44')
    p.locator('[data-tab=graphics]').click()
    p.locator('#choice-fps-1').click()
    p.locator('#choice-quality-1').click()
    p.locator('#opt-effects').fill('84')
    p.locator('[data-tab=timeOptions]').click()
    p.locator('#week').click()
    wait(p,'Helio.snapshot().rate===604800 && Helio.snapshot().epoch>window.testUTC && !!document.querySelector("#modelTime").offsetWidth')
    assert p.locator('#modelTime').is_visible()
    p.reload()
    wait(p)
    state=snapshot(p)
    assert state['rate']==1
    for key,value in dict(labels=True,tilt=44,roll=13,quality=1,fps=1,effects=84).items():
        assert state['settings'][key]==value,(key,state)
    ok("The HTML preview restores the saved view and returns to real time after a restart.")
    p.keyboard.press('s')
    p.locator('#home').click()
    assert snapshot(p)['settings']['tilt']==53
    p.locator('#reset').click()
    assert not snapshot(p)['settings']['labels']
    wait(p,'Helio.snapshot().width===1280')
    with p.expect_download(timeout=12000) as item:p.locator('#save').click()
    shot=item.value.path().read_bytes()
    assert shot[:8]==b'\x89PNG\r\n\x1a\n' and len(shot)>200000
    ok("The original camera view and default settings can be restored, and PNG export works.")
    p.keyboard.press('Escape')
    assert p.locator('#panel').is_hidden()
    assert_ok(p)
    p.close()

def test_cadence(browser,package):
    # Control refresh timestamps in the test document only. The driver still
    # executes the real WebGL renderer; this is a limiter test, not a benchmark.
    p=open_app(browser,320,180,zone=None,package=package,init=INIT+"""
        let next=0,pending=new Map(),sample=10000;
        performance.now=()=>sample;
        window.requestAnimationFrame=fn=>{pending.set(++next,fn);return next};
        window.cancelAnimationFrame=key=>pending.delete(key);
        window.advance=(hz)=>{
          const begin=sample, start=Helio.snapshot().frames;
          for(let n=0;n<hz;n++){
            sample=begin+1000*n/hz;
            const callbacks=pending;pending=new Map();
            for(const callback of callbacks.values())callback(sample);
          }
          sample=begin+1000;
          return Helio.snapshot().frames-start;
        };
        """)
    wait(p,'window.Helio?.snapshot().ready')
    set_properties(p,quality=0,effects=0)
    for hz in [60,120,144]:
        for choice,expected in [(0,30),(1,60)]:
            set_properties(p,fps=choice)
            actual=p.evaluate('hz=>advance(hz)',hz)
            assert actual==expected,(hz,expected,actual)
            assert snapshot(p)['epoch']==millis(BASE)
    set_properties(p,clock=True)
    p.evaluate('advance(1)')
    before=snapshot(p)['planets']
    dev=p.context.new_cdp_session(p)
    for zone,hour in [('Asia/Kathmandu','21:45:00'),('America/New_York','11:00:00')]:
        dev.send('Emulation.setTimezoneOverride',{'timezoneId':zone})
        p.evaluate('window.dispatchEvent(new Event("focus"));advance(1)')
        assert p.locator('#hours').inner_text()==hour
        assert snapshot(p)['planets']==before
    dev.detach()
    assert_ok(p)
    p.close()
    ok("The 30 and 60 fps limits hold at simulated refresh rates of 60, 120 and 144 Hz.")
    ok("Changing the time zone while the page is open updates local time at a fixed UTC instant.")

    p=open_app(browser,2048,1152,package=package,dpr=1.25,init=INIT)
    wait(p)
    s=snapshot(p)
    assert (s['width'],s['height'])==(2560,1440)
    assert_ok(p)
    p.close()
    ok("The interface scales to 125% at a physical resolution of 2560 × 1440.")

def run(options):
    with sync_playwright() as pw:
        browser=launch(pw)
        verify_sky(browser,options.package)
        ok("The star field stays visible between frames.")
        verify_motion(browser,options.package)
        ok("Dust and asteroids move continuously across animation intervals and at simulated uptimes of up to five years.")
        test_gear(browser,options.package)
        test_language(browser,options.package,options.preview or options.package)
        test_clock(browser,options.package)
        test_zones(browser,options.package)
        test_cadence(browser,options.package)
        test_preview(browser,options.preview or options.package)
        version=browser.version
        browser.close()
    save_report({'chromium':version,'groups':RESULTS},options.report)

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--package',type=Path,default=APP)
    args.add_argument('--preview',type=Path)
    args.add_argument('--report',type=Path,default=ROOT/'docs'/'browser-tests.json')
    run(args.parse_args())
