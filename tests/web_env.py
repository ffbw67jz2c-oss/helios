"""Local-only Chromium host for WebGL integration tests and sample captures."""
import json
import mimetypes
import os
from pathlib import Path
import shutil
import time
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'app'
URL = 'https://helios.test/'


def launch(pw):
    return pw.chromium.launch(
        executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
        args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage']
    )


def open_app(browser, width=1280, height=720, *, zone='UTC', preview=False, package=APP,
             init=None, dpr=1, locale='ru-RU'):
    """Supply precisely the files in the release through an intercepted test origin.
    Neither a local server nor a connection to helios.test is used."""
    package=Path(package)
    if package.is_dir():
        read=lambda name: (package / name).read_bytes()
    elif package.suffix=='.zip':
        with ZipFile(package) as z:
            files={name:z.read(name) for name in z.namelist()}
        read=files.__getitem__
    else:
        html=package.read_bytes()
        read={'index.html':html}.__getitem__
    page=browser.new_page(viewport={'width':width,'height':height}, device_scale_factor=dpr,
                          timezone_id=zone, locale=locale,accept_downloads=True)
    page.errors=[]
    page.actions=[]
    def route(req):
        url=req.request.url
        name=unquote(urlsplit(url).path[1:])
        if not url.startswith(URL) or '..' in name or ':' in name or '\\' in name or name.startswith('/'):
            page.errors.append('external request '+url)
            return req.abort()
        try:
            page.actions.append(name)
            mime=mimetypes.guess_type(name)[0] or 'application/octet-stream'
            if name.endswith('.js'): mime='application/javascript'
            req.fulfill(body=read(name),content_type=mime)
        except (OSError,KeyError):
            page.errors.append('no asset '+name)
            req.fulfill(status=404,body='missing')
    page.route('**/*',route)
    page.on('console',lambda msg:page.errors.append(msg.text) if msg.type=='error' else None)
    page.on('pageerror',lambda e:page.errors.append(str(e)))
    if init:page.add_init_script(init)
    page.goto(URL+'index.html'+('?preview' if preview else ''),timeout=60000)
    return page


def wait(page,expression='window.Helio?.snapshot().frames>=2',timeout=40):
    """Do not enable unsafe-eval in the app to run browser wait helpers."""
    start=time.monotonic()
    while time.monotonic()-start<timeout:
        if page.errors:raise AssertionError(page.errors)
        if page.evaluate(expression):return
        page.wait_for_timeout(60)
    raise AssertionError((expression,page.evaluate('window.Helio?.snapshot()'),page.errors))


def snapshot(page):
    return page.evaluate('Helio.snapshot()')


def set_properties(page, **props):
    page.evaluate('(items)=>{for(const [k,v] of Object.entries(items))livelyPropertyListener(k,v)}',props)


def assert_ok(page):
    assert not page.errors,page.errors
    state=snapshot(page)
    assert state['ready'] and not state['lastError'],state
    assert page.evaluate('document.querySelector("canvas").getContext("webgl2").getError()')==0


def save_report(report,path):
    path=Path(path)
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(path,flush=True)
