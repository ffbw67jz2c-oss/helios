"""Capture actual live WebGL frames. No desktop wallpaper is installed by this script."""
import argparse
import datetime as dt
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from web_env import open_app,wait,launch,assert_ok,APP,ROOT,set_properties,snapshot,save_report


def capture(options):
    path=options.out
    path.mkdir(exist_ok=True,parents=True)
    still=ROOT/'still'
    still.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=launch(pw)
        p=open_app(browser,2560,1440,package=options.package)
        wait(p,'window.Helio?.snapshot().frames>12')
        p.evaluate('livelyWallpaperPlaybackChanged({IsPaused:true})')
        s=snapshot(p)
        assert s['width']==2560 and s['height']==1440 and s['rate']==1
        assert s['frames']>12
        date=dt.datetime.fromtimestamp(s['epoch']/1000,dt.timezone.utc)
        record={'iso':date.isoformat(timespec='milliseconds'),'chromium':browser.version,
                'canvas':[s['width'],s['height']],'settings':s['settings'],'frames':s['frames']}
        print(record,flush=True)
        p.screenshot(type='png',path=path/'Helios-2560x1440.png')
        p.screenshot(type='jpeg',quality=98,path=still/'fallback.jpg')
        save_report(record,still/'capture.json')
        set_properties(p,labels=True)
        p.evaluate('livelyWallpaperPlaybackChanged({IsPaused:false})')
        wait(p,"document.querySelector('#names span').offsetWidth>0")
        p.screenshot(type='png',path=path/'Helios-Labels.png')
        set_properties(p,labels=False)
        p.set_viewport_size({'width':800,'height':450})
        wait(p,'Helio.snapshot().width===800 && document.querySelector("#names").hidden')
        p.screenshot(type='jpeg',quality=94,path=APP/'thumbnail.jpg')
        assert_ok(p)
        p.close()
        p=open_app(browser,1600,900,package=options.package,preview=True)
        wait(p)
        p.keyboard.press('s')
        p.locator('#opt-labels').check()
        p.locator('[data-tab=timeOptions]').click()
        p.locator('#opt-clock').check()
        wait(p,'document.querySelector("#hours").offsetWidth>0')
        p.wait_for_timeout(600)
        p.screenshot(type='png',path=path/'Helios-Settings.png')
        assert_ok(p)
        browser.close()


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--out',type=Path,required=True)
    args.add_argument('--package',type=Path,default=APP)
    capture(args.parse_args())
