"""Regression for cleared backgrounds on frame 2 and later in Chromium/ANGLE."""
from playwright.sync_api import sync_playwright
from web_env import APP, open_app, launch, wait, assert_ok
import sys

INIT = """{
  window.checks=[];
  const gl=WebGL2RenderingContext.prototype, draw=gl.drawArrays;
  gl.drawArrays=function(...args){
    draw.call(this,...args);
    if(args[0]===this.POINTS && window.checks.length<8){
      const b=new Uint8Array(4);
      this.readPixels(188,108,1,1,this.RGBA,this.UNSIGNED_BYTE,b);
      checks.push([...b,this.getError()]);
    }
  };
}"""

def check(browser,package):
    page=open_app(browser,960,540,package=package,init=INIT)
    wait(page,'window.checks?.length>=6')
    samples=page.evaluate("window.checks.slice(0,6)")
    print("Sky RGB, alpha, GL error by frame",samples,flush=True)
    assert len(samples)==6 and all(x[2]>5 and x[-1]==0 for x in samples), "Lost star field"
    assert_ok(page)
    page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=launch(pw)
        check(browser,sys.argv[1] if len(sys.argv)>1 else APP)
        browser.close()
