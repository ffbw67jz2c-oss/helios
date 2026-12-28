"""Check the self-contained numerical report and the quick-start page."""
import argparse
import re
from pathlib import Path
import mimetypes
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from web_env import URL,launch,ROOT

def run(folder,shots):
    if shots:shots.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=launch(pw)
        p=browser.new_page(viewport={'width':1366,'height':940}, locale='ru-RU')
        errors=[]
        def local(route):
            txt=route.request.url
            name=urlsplit(txt).path[1:]
            if txt.startswith(URL) and name in ('START.html','START.en.html','fallback.jpg','Helios-Report.html','Helios-Report.en.html'):
                return route.fulfill(body=(folder/name).read_bytes(),content_type=mimetypes.guess_type(name)[0])
            errors.append(txt)
            route.abort()
        p.route('**/*',local)
        p.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
        p.on('pageerror',lambda e:errors.append(str(e)))
        for name in ('START.html','START.en.html','Helios-Report.html','Helios-Report.en.html'):
            english='.en.' in name
            p.goto(URL+name)
            assert p.locator('html').get_attribute('lang')==('en' if english else 'ru')
            assert not errors,errors
            if name.startswith('START.'):
                assert p.locator('header img').evaluate('e=>e.naturalWidth')==2560
                links=p.locator('a[href]').evaluate_all('(links)=>links.map(e=>e.getAttribute("href"))')
                assert ('Helios-Report.en.html' if english else 'Helios-Report.html') in links and 'Helios-Preview.html' in links
                for item in links:
                    assert item.startswith('https://') or (folder/item).is_file()
            else:
                if english:
                    assert not re.search(r'[А-Яа-яЁё]',p.locator('body').inner_text())
                    assert not re.search(r'[А-Яа-яЁё]',p.locator('#groups').text_content())
                decimal='.' if english else ','
                saturn='Saturn' if english else 'Сатурн'
                assert p.locator('#total').inner_text()=='144'
                assert p.locator('#ang').inner_text()==f'21{decimal}536″'
                assert p.locator('#radial').inner_text().startswith(f'0{decimal}005439')
                assert p.locator('#profile tr').count()==5
                assert p.locator('#epoch option').count()==18
                assert p.locator('#diagram [data-body]').count()==8
                assert p.locator('#diagram [data-track]').count()==8
                for i in range(18):
                    p.select_option('#epoch',index=i)
                    assert p.locator('#positions tbody tr').count()==8
                    assert 'NaN' not in p.locator('#positions').inner_text()
                    assert 'NaN' not in p.locator('#diagram').inner_html()
                p.get_by_role('button',name='Four months later' if english else 'Через четыре месяца').click()
                assert p.locator('#epoch').input_value()=='2027-04-27T16:00:00Z'
                assert p.locator('#positions tbody tr:first-child td').nth(1).inner_text()==f'0{decimal}005439'
                p.get_by_role('button',name=saturn).click()
                assert p.locator('#focus').inner_text().startswith(saturn)
                assert p.locator('#diagram [data-body="5"] .selected').get_attribute('visibility')=='visible'
            for width in (1366,800,412,320):
                p.set_viewport_size({'width':width,'height':940})
                extras=p.evaluate('document.documentElement.scrollWidth-innerWidth')
                assert extras<=0,(name,width,extras)
                if width in (1366,412) and shots:
                    p.screenshot(path=shots/(name.rsplit('.',1)[0]+str(width)+'.png'),full_page=True)
            p.evaluate('document.querySelectorAll("details").forEach(d=>d.open=true)')
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),name
            assert not errors,errors
            print(name,'OK, no external requests, desktop and narrow widths')
        browser.close()

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('folder',type=Path,nargs='?',default=ROOT/'dist')
    args.add_argument('--shots',type=Path)
    opts=args.parse_args()
    run(opts.folder,opts.shots)
