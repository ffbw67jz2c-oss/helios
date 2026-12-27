"""Profile the entire isolated Chromium tree. Does not claim hardware GPU timing."""
import argparse
import ctypes
import os
import platform
import statistics
import time
import psutil
from playwright.sync_api import sync_playwright
from web_env import ROOT, APP, launch, wait, snapshot, set_properties, assert_ok, open_app, save_report

def sample(tree):
    pss=0
    values={}
    for proc in tree.children(recursive=True):
        try:
            with proc.oneshot():
                t=proc.cpu_times()
                values[proc.pid]=t.user+t.system
                pss+=proc.memory_full_info().pss
        except (psutil.NoSuchProcess,psutil.AccessDenied):
            pass
    return values,pss/1048576

def measure(tree,page,seconds):
    start=time.monotonic()
    first=snapshot(page)['frames']
    old,mem=sample(tree)
    tick=start
    cpu=[]
    ram=[mem]
    while time.monotonic()-start<seconds:
        page.wait_for_timeout(1000)
        new,mem=sample(tree)
        now=time.monotonic()
        cpu.append(100*sum(new[k]-old[k] for k in new.keys()&old.keys())/(now-tick))
        tick=now
        old=new
        ram.append(mem)
    end=snapshot(page)['frames']
    delta=time.monotonic()-start
    return {'interval_seconds':round(delta,2),'frames':end-first,'frame_rate':round((end-first)/delta,2),
            'avg_percent_of_one_core':round(statistics.mean(cpu),1),'mean_pss_MiB':round(statistics.mean(ram),1),
            'max_sample_pss_MiB':round(max(ram),1)}

def run(opts):
    if platform.system()!='Linux':
        raise RuntimeError('For Windows use windows/03-Measure.cmd')
    report={'host':platform.platform(),'method':'Chromium tree, including GPU process and Playwright Node driver, PSS and CPU delta. 100% CPU = one core.'}
    tree=psutil.Process(os.getpid())
    with sync_playwright() as pw:
        browser=launch(pw)
        report['chromium']=browser.version
        page=open_app(browser,2560,1440,package=opts.package)
        wait(page)
        report['renderer']=page.evaluate('''() => {
          const g=sky.getContext('webgl2'), d=g.getExtension('WEBGL_debug_renderer_info');
          return g.getParameter(d.UNMASKED_RENDERER_WEBGL)
        }''')
        page.wait_for_timeout(2800)
        for q,f in [(2,0),(2,1),(1,0),(0,0),(-1,0)]:
            if q>=0:
                set_properties(page,quality=q,fps=f)
                wait(page,'Helio.snapshot().frames>'+str(snapshot(page)['frames']+3))
            else:
                page.evaluate('livelyWallpaperPlaybackChanged({IsPaused:true})')
            page.wait_for_timeout(2000)
            row=measure(tree,page,opts.seconds)
            row.update({'pixel_width':snapshot(page)['width'],'pixel_height':snapshot(page)['height']})
            report['paused' if q==-1 else 'quality%d_%d'%(q,30+30*f)]=row
            print(q,f,row,flush=True)
            assert_ok(page)
        browser.close()
    save_report(report,opts.report)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--seconds',type=int,default=12)
    p.add_argument('--package',default=APP)
    p.add_argument('--report',default=ROOT/'docs'/'profile-linux.json')
    run(p.parse_args())
