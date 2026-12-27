"""Offline integration test for the two Chromium documents and a mock WebView2 host."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright
from web_env import assert_ok, launch, save_report, snapshot, wait

ORIGIN = "https://helios.invalid/"
BASE = 1798387200000  # 2026-12-27 16:00:00 UTC
PANEL_JS = {"events.js", "settings.js", "model.js", "controls.js", "locales.js"}

# Serialize on postMessage: a queued state must not share the mutable JS settings object.
INIT = """
(() => {
  const bus = new EventTarget();
  const host = window.testHost = {
    queue: [], contexts: [], writes: [], denied: false,
    receive(data) { bus.dispatchEvent(new MessageEvent('message', {data})); },
    take() { return this.queue.splice(0); }
  };
  window.chrome ??= {};
  window.chrome.webview = {
    addEventListener: bus.addEventListener.bind(bus),
    postMessage(data) { host.queue.push(JSON.parse(JSON.stringify(data))); }
  };
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
    host.contexts.push([this.id,kind]);
    return context.call(this,kind,...args);
  };
  const write = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    host.writes.push(key);
    if (host.denied) throw new DOMException('Storage disabled','QuotaExceededError');
    return write.call(this,key,value);
  };
  host.utc = Date.UTC(2026,11,27,16);
  Date.now = () => host.utc;
})();
"""


class Desktop:
    """Deliver packets explicitly so that tests can delay state acknowledgements."""
    def __init__(self, browser, site):
        self.site = site.resolve(strict=True)
        self.errors = []
        self.context = browser.new_context(locale="ru-RU", timezone_id="Europe/Moscow",
                                           service_workers="block", device_scale_factor=1)
        self.context.route("**/*", self.serve)
        self.context.add_init_script(INIT)
        self.wall = self.page("index.html?lang=ru", 896, 504)
        self.panel = None
        self.starts = 0
        self.edits = 0

    def serve(self, route):
        url = route.request.url
        path = self.site / urlsplit(url).path.lstrip("/")
        mime = {".css": "text/css", ".js": "application/javascript", ".html": "text/html"}
        if (not url.startswith(ORIGIN) or not path.resolve().is_relative_to(self.site)
                or not path.is_file() or path.suffix not in mime):
            self.errors.append("Blocked unexpected request " + url[:200])
            return route.abort()
        route.fulfill(path=path, content_type=mime[path.suffix] + "; charset=utf-8")

    def page(self, name, width, height):
        page = self.context.new_page()
        page.errors = self.errors
        page.on("pageerror", lambda e: self.errors.append(f"{name} {e}"))
        page.on("console", lambda m: self.errors.append(f"{name} {m.text}")
                if m.type == "error" else None)
        page.set_viewport_size({"width": width, "height": height})
        page.goto(ORIGIN + name, timeout=60000)
        return page

    def start(self):
        assert self.panel is None  # Host.ReleaseWallpaper also disposes the panel.
        wall = self.wall
        wait(wall, "testHost.queue.some(m=>m.type==='ready') && Helio.snapshot().frames>=1")
        packets = wall.evaluate("testHost.take()")
        assert [m["type"] for m in packets] == ["ready", "state"], packets
        assert wall.evaluate("HelioControls.wall && !HelioControls.panel && !HelioControls.preview")
        assert wall.locator("#open").is_hidden() and wall.locator("#panel").is_hidden()
        assert wall.evaluate("testHost.contexts") == [["sky", "webgl2"]]
        assert snapshot(wall)["ready"] and snapshot(wall)["epoch"] == BASE
        assert len(snapshot(wall)["planets"]) == 8
        self.starts += 1
        return packets[1]

    def send(self, packet):
        return self.wall.evaluate("m=>{testHost.receive(m);return testHost.take()}", packet)

    def deliver(self, state):
        assert state["type"] == "state" and state["cfg"] == snapshot(self.wall)["settings"]
        self.panel.evaluate("m=>testHost.receive(m)", state)
        self.check_panel()

    def check_panel(self):
        p = self.panel
        assert not self.errors, self.errors
        values = p.evaluate("""() => {
          const out={};
          for (const key of Object.keys(HelioControls.cfg)) {
            const el=document.getElementById("opt-"+key);
            out[key]=el.type==="checkbox" ? el.checked : el.type==="range"
              ? Number(el.value) : [...el.children].findIndex(e=>e.getAttribute("aria-pressed")==="true");
          }
          return [out,HelioControls.clock.rate,testHost.contexts,testHost.writes];
        }""")
        state = snapshot(self.wall)
        assert values == [state["settings"], state["rate"], [], []], (values, state["settings"], state["rate"])
        assert p.evaluate('testHost.queue.length') == 0

    def open(self, height, reload=False):
        if reload:
            self.panel.reload()
        else:
            assert self.panel is None
            self.panel = self.page("controls.html?lang="+snapshot(self.wall)["lang"], 392, height)
        panel = self.panel
        assert panel.evaluate("HelioControls.panel && !HelioControls.wall && !window.Helio")
        assert panel.locator("#panel").is_visible() and panel.locator("main").is_hidden()
        assert panel.locator("#save").is_hidden() and panel.locator("#done").is_visible()
        scripts = panel.evaluate("[...document.scripts].map(e=>e.getAttribute('src'))")
        assert set(scripts) == PANEL_JS and len(scripts) == len(PANEL_JS), scripts
        assert panel.evaluate("testHost.take()") == [{"type": "panel"}]
        state, = self.send({"type": "query"})
        self.seq = 0
        assert state["seq"] == self.seq
        self.deliver(state)
        return panel

    def dismiss(self, button):
        self.check_panel()
        if button == "Escape":
            self.panel.keyboard.press(button)
        else:
            self.panel.locator(button).click()
        assert self.panel.evaluate("testHost.take()") == [{"type": "close"}]
        self.panel.close()
        self.panel = None

    def switch_side(self):
        side = self.panel.locator("#side")
        assert side.get_attribute("aria-label").endswith("влево")
        for moved, direction in [(True, "вправо"), (False, "влево")]:
            side.click()
            assert self.panel.evaluate("testHost.take()") == [{"type": "side"}]
            assert self.panel.evaluate("document.body.classList.contains('move-left')") == moved
            assert side.get_attribute("aria-label").endswith(direction)
            assert side.get_attribute("title") == side.get_attribute("aria-label")
            self.check_panel()

    def flush(self, *keys):
        messages = self.panel.evaluate("testHost.take()")
        assert [m["key"] for m in messages] == list(keys), messages
        for msg in messages:
            self.edits += 1
            self.seq += 1
            assert msg["type"] == "edit" and msg["seq"] == self.seq, msg
            state, = self.send(msg)
            assert state["seq"] == self.seq
            if msg is not messages[-1]:
                before = self.panel.evaluate("({...HelioControls.cfg})")
                self.panel.evaluate("m=>testHost.receive(m)", state)
                assert self.panel.evaluate("({...HelioControls.cfg})") == before, "stale state applied"
            else:
                self.deliver(state)
        return state


def tab(panel, name):
    button = panel.locator(f'nav [data-tab="{name}"]')
    button.click()
    assert button.get_attribute("aria-pressed") == "true"
    assert panel.locator(f"#{name}").is_visible()


def layout(panel, height, shots):
    rows = {}
    for name in ("graphics", "timeOptions", "look"):
        tab(panel, name)
        dims = panel.evaluate("""() => {
          const box=document.getElementById('panel'), r=box.getBoundingClientRect();
          const buttons=[...box.querySelectorAll("button,input")].filter(el=>el.offsetWidth);
          const issues=[];
          for(const el of buttons){
            const b=el.getBoundingClientRect();
            if(b.left<r.left || b.right>r.right || b.top<0 || b.bottom>box.scrollHeight ||
               el.scrollWidth>el.clientWidth+1) issues.push(el.id||el.textContent);
            for(const other of buttons){
              if(el===other)continue;
              const c=other.getBoundingClientRect();
              if(Math.min(b.right,c.right)>Math.max(b.left,c.left)+1 &&
                 Math.min(b.bottom,c.bottom)>Math.max(b.top,c.top)+1)issues.push('overlap: '+el.id);
            }
          }
          return {rect:[r.x,r.y,r.width,r.height], scrollX:box.scrollWidth-box.clientWidth,
                  scrollY:box.scrollHeight-box.clientHeight, issues};
        }""")
        print(height, name, dims, flush=True)
        if shots:
            lang=panel.locator("html").get_attribute("lang")
            panel.screenshot(path=shots/f"panel-{lang}-{height}-{name}.png", animations="disabled")
        assert dims["rect"] == [0, 0, 392, height], dims
        assert not dims["scrollX"] and not dims["scrollY"] and not dims["issues"], dims
        panel.locator("#done").click(trial=True)
        assert panel.evaluate("document.getElementById('panel').scrollLeft") == 0
        rows[name] = dims
    return rows


def run(d, shots):
    wall = d.wall
    first = d.start()
    defaults = first["cfg"]
    assert first["rate"] == 1 and first["epoch"] == BASE and first["saved"]
    initial = snapshot(wall)["planets"]
    panel = d.open(730)
    geometry = {730: layout(panel, 730, shots)}
    english = {}
    def switch(code):
        before=snapshot(wall)
        panel.locator("#lang-"+code).click()
        state=d.flush("lang")
        assert state['lang']==code and state['rate']==before['rate']
        assert state['cfg']==before['settings']
        for page in (wall,panel):
            assert page.locator("html").get_attribute('lang')==code
        if before["rate"]==1:
            assert snapshot(wall)['planets']==before['planets']
    switch("en")
    english[730]=layout(panel,730,shots)
    switch("ru")
    d.switch_side()

    # Burst input before the host acknowledges the first change.
    for _ in range(2):
        panel.locator("#opt-tilt").press("ArrowRight")
    panel.locator("#opt-labels").click()
    edited = d.flush("tilt", "tilt", "labels")["cfg"]
    assert edited == {**defaults, "tilt": defaults["tilt"] + 2, "labels": True}
    wait(wall, "document.querySelectorAll('#names:not([hidden]) span').length===8")
    assert snapshot(wall)["planets"][0]["center"] != initial[0]["center"]
    panel.locator("#home").click()
    assert d.flush("home")["cfg"] == {**defaults, "labels": True}

    tab(panel, "graphics")
    panel.locator("#choice-quality-0").click()
    panel.locator("#choice-fps-1").click()
    panel.locator("#opt-stats").click()
    edited = d.flush("quality", "fps", "stats")["cfg"]
    assert edited == {**defaults, "quality": 0, "fps": 1, "stats": True, "labels": True}
    wait(wall, "!document.querySelector('#meter').hidden")
    d.dismiss("#done")

    panel = d.open(600)
    geometry[600] = layout(panel, 600, shots)
    d.switch_side()
    tab(panel, "timeOptions")
    assert panel.locator("#utcStamp").text_content().split() == ["UTC", "2026-12-27", "16:00:00"]
    assert "19:00:00" in panel.locator("#localStamp").text_content()
    panel.locator("#opt-clock").click()
    persisted = d.flush("clock")["cfg"]
    assert persisted == {**edited, "clock": True}
    wait(wall, "document.querySelector('#hours').textContent==='19:00:00'")
    storage = "JSON.parse(localStorage.getItem('helios.native.v2'))"
    assert wall.evaluate(storage) == persisted

    switch("en")
    english[600]=layout(panel,600,shots)
    wait(wall,"document.querySelector('#meter').textContent.includes('fps')")
    assert wall.locator('#names span').nth(2).text_content()=='Earth'
    assert 'December' in wall.locator('#date').text_content()
    tab(panel,'timeOptions')

    for key, rate in [("day", 86400), ("week", 604800)]:
        panel.locator("#" + key).click()
        state = d.flush(key)
        assert state["rate"] == rate
        assert panel.locator("#" + key).get_attribute("aria-pressed") == "true"
        assert wall.locator("#demo").is_visible() and panel.locator("#demo").is_hidden()
        wait(wall, f"Helio.snapshot().epoch>{state['epoch'] + rate * 100}")
        assert snapshot(wall)["planets"][0]["p"] != initial[0]["p"]
        assert wall.locator("#hours").text_content() == "19:00:00"

    # Recreated settings document should learn even the temporary rate from the wall.
    panel = d.open(600, reload=True)
    assert panel.locator('#now').text_content()=='Now'
    assert 'Fast forward' in wall.locator('#rate').text_content()
    switch('ru')
    assert 'Ускорение' in wall.locator('#rate').text_content()
    tab(panel, "timeOptions")
    assert panel.locator("#week").get_attribute("aria-pressed") == "true"
    panel.locator("#now").click()
    state = d.flush("now")
    assert state["rate"] == 1 and state["epoch"] == BASE
    wait(wall, f"Helio.snapshot().epoch==={BASE}")
    assert wall.locator("#demo").is_hidden()
    assert snapshot(wall)["planets"][0]["p"] == initial[0]["p"]

    # Pausing stops only rendering. Edits must still be acknowledged and persisted.
    assert d.send({"type": "pause", "value": True}) == []
    paused = snapshot(wall)
    assert paused["blocked"]
    later = BASE + 86400000 + 5000
    for page in (wall, panel):
        page.evaluate("ms=>testHost.utc=ms", later)
    tab(panel, "look")
    panel.locator("#opt-zoom").press("ArrowLeft")
    persisted = d.flush("zoom")["cfg"]
    assert persisted["zoom"] == defaults["zoom"] - 1
    wall.wait_for_timeout(300)
    assert snapshot(wall)["frames"] == paused["frames"] and snapshot(wall)["epoch"] == BASE
    assert d.send({"type": "pause", "value": False}) == []
    wait(wall, f"Helio.snapshot().frames>{paused['frames']} && Helio.snapshot().epoch==={later}")
    assert not snapshot(wall)["blocked"] and wall.locator("#hours").text_content() == "19:00:05"
    assert snapshot(wall)["planets"][0]["p"] != initial[0]["p"]

    # A storage failure should be visible to the user. Retrying clears the warning.
    wall.evaluate("testHost.denied=true")
    panel.locator("#opt-zoom").press("ArrowLeft")
    assert not d.flush("zoom")["saved"] and panel.locator("#storageWarning").is_visible()
    assert wall.evaluate(storage) == persisted
    wall.evaluate("testHost.denied=false")
    panel.locator("#opt-zoom").press("ArrowRight")
    assert d.flush("zoom")["saved"] and panel.locator("#storageWarning").is_hidden()
    tab(panel, "timeOptions")
    panel.locator("#day").click()
    assert d.flush("day")["rate"] == 86400
    d.dismiss("Escape")
    assert wall.evaluate(storage) == persisted
    assert_ok(wall)

    # Restart in the same profile. Settings survive while demo speed is temporary.
    wall.reload(timeout=60000)
    restored = d.start()
    assert restored["cfg"] == persisted and restored["rate"] == 1
    # WindowsUI.PlacePanel requests 706 CSS pixels before working-area constraints.
    panel = d.open(706)
    geometry[706] = layout(panel, 706, shots)
    # Repeated installer requests have no panel sequence number.
    for code in ('en','ru'):
        packet,=d.send({'type':'edit','key':'lang','value':code})
        assert packet['lang']==code and packet['seq']==d.seq
        d.deliver(packet)
        if code=='en':english[706]=layout(panel,706,shots)
    d.switch_side()
    panel.locator("#reset").click()
    assert d.flush("reset")["cfg"] == defaults and wall.evaluate(storage) == defaults
    wait(wall, "['names','meter','localTime'].every(k=>document.getElementById(k).hidden)")
    d.dismiss("#close")
    assert_ok(wall)
    return {"mode": "Chromium, mock WebView2", "ready": d.starts, "edits": d.edits,
            "rates": [86400, 604800, 1], "layout": geometry, "englishLayout": english, "errors": d.errors,
            "verified": ["one WebGL2 context per scene, none in controls", "side button messages",
                         "delayed acknowledgements", "pause, edit, resume", "local time and UTC",
                         "RU/EN, labels, meter, date and installer override", "storage warning and recovery", "reopen and reload", "reset", "close"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, help="Packaged site directory with index.html and controls.html")
    parser.add_argument("--shots", type=Path, help="Save screenshots of the settings tabs")
    parser.add_argument("--report", type=Path, help="Save JSON test results")
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = launch(pw)
        try:
            desktop = Desktop(browser, args.site)
            result = run(desktop, args.shots)
            desktop.context.close()
        finally:
            browser.close()
    if args.report:
        save_report(result, args.report)
    print(f"Mock WebView2 OK, {result['ready']} launches, {result['edits']} edits")


if __name__ == "__main__":
    main()
