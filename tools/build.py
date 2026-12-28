"""Build offline Lively, Windows theme, preview and portable bundles with Python >=3.11."""
from pathlib import Path
import argparse
import hashlib
from html import escape
import json
import re
import shutil
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED, ZIP_STORED
from pack_resources import root, write_resources, write_settings
from theme_pack import create_theme

app=root/'app'
maps=app/'assets'/'maps'
docs=root/'docs'
runtime='SolarSystem-Lively.zip'
english_runtime='SolarSystem-Lively-EN.zip'
source='Helios-Source.zip'
portable='Helios-Windows.zip'
theme='Helios.deskthemepack'
preview='Helios-Preview.html'
report='Helios-Report.html'
english_report='Helios-Report.en.html'


def content(value):
    if isinstance(value,bytes):return value
    if isinstance(value,Path):return value.read_bytes()
    return value.encode('utf-8')


def archive(target,files):
    with ZipFile(target,'w') as package:
        for name,value in sorted(files.items()):
            info=ZipInfo(str(name).replace('\\','/'),date_time=(2026,12,27,0,0,0))
            info.create_system=0
            info.external_attr=0x20
            info.compress_type=ZIP_STORED if name.endswith(('.zip','.jpg','.png','.mp4')) else ZIP_DEFLATED
            package.writestr(info,content(value),compresslevel=7)
    with ZipFile(target) as package:
        assert package.testzip() is None
    print(target.name,target.stat().st_size,flush=True)


def standalone():
    page=(app/'index.html').read_text(encoding='utf-8')
    css=(app/'scene.css').read_text(encoding='utf-8')
    page=page.replace('<link rel="stylesheet" href="scene.css">','<style>\n'+css+'\n</style>')
    page=page.replace('<head>', '<head>\n  <script>globalThis.HelioPreview=true;</script>')
    def script(match):
        source=(app/match.group(1)).read_text(encoding='utf-8')
        assert '</script' not in source.lower()
        return '<script>\n'+source+'\n</script>'
    page=re.sub(r'<script src="([^"]+)"></script>',script,page)
    credits=(maps/'CREDITS.md').read_text(encoding='utf-8')
    conditions=(maps/'CC-BY-3.0.txt').read_text(encoding='utf-8')
    page=page.replace('</body>','<pre id="credits" hidden>'+escape(credits+'\n'+conditions)+'</pre>\n</body>')
    assert 'script src=' not in page
    return page


def report_page(*,english=False):
    template='Report.en.in.html' if english else 'Report.in.html'
    html=(root/'guide'/template).read_text(encoding='utf-8')
    panels={
        'reference':root/'tests'/'astro-horizons.json',
        'schema':app/'LivelyProperties.json',
        'profile':docs/'profile-linux.json',
        'browser':docs/'browser-tests.json',
    }
    data={name:json.loads(path.read_text(encoding='utf-8')) for name,path in panels.items()}
    if not english:
        labels=json.loads((docs/'browser-tests.ru.json').read_text(encoding='utf-8'))
        data['browser']['groups']=[labels.get(group,group) for group in data['browser']['groups']]
    for key,path in [('ENGINE','vendor/astronomy.browser.min.js'),('ASTRO','astro.js'),('MODEL','model.js')]:
        js=(app/path).read_text(encoding='utf-8')
        assert '</script' not in js.lower()
        html=html.replace('/*['+key+']*/',js)
    return html.replace('/*[DATA]*/',json.dumps(data,ensure_ascii=False).replace('<',r'\u003c'))


def english_card(assets):
    # Lively reads its own metadata at import. Both ZIPs carry the same bilingual scene.
    locales=(app/'locales.js').read_text(encoding='utf-8').strip()
    copy=json.loads(locales.removeprefix('globalThis.HelioCopy=').removesuffix(';'))['en']
    schema=json.loads(assets['LivelyProperties.json'].read_text(encoding='utf-8'))
    info=json.loads(assets['LivelyInfo.json'].read_text(encoding='utf-8'))
    assert schema.keys()==copy['properties'].keys()
    for key,translation in copy['properties'].items():
        prop=schema[key]
        assert set(translation)=={k for k,v in prop.items() if k in ('text','items','value') and isinstance(v,(str,list))}
        if 'items' in prop:assert len(prop['items'])==len(translation['items'])
        prop.update(translation)
    info.update(copy['info'])
    return {**assets,'LivelyProperties.json':json.dumps(schema,indent=2,ensure_ascii=False),
            'LivelyInfo.json':json.dumps(info,indent=2,ensure_ascii=False)}


def build_player(out):
    write_settings(app/'settings.js')
    write_resources(app/'resources.js')
    assets={p.relative_to(app).as_posix():p for p in app.rglob('*') if p.is_file()
            and p.suffix in {'.css','.html','.js','.json'} and not p.name.startswith('.')}
    assets['thumbnail.jpg']=app/'thumbnail.jpg'
    assets['CREDITS.md']=maps/'CREDITS.md'
    assets['CC-BY-3.0.txt']=maps/'CC-BY-3.0.txt'
    assert json.loads(assets['LivelyInfo.json'].read_text(encoding='utf-8'))['FileName'] in assets
    archive(out/runtime,assets)
    archive(out/english_runtime,english_card(assets))
    (out/preview).write_text(standalone(),encoding='utf-8')
    shutil.copyfile(root/'still'/'fallback.jpg',out/'fallback.jpg')
    create_theme(out/'fallback.jpg',out/theme)


def source_paths():
    for path in sorted(root.rglob('*')):
        if not path.is_file():continue
        rel=path.relative_to(root)
        if rel.parts[0] not in {'app','docs','tools','windows','native','tests','still','guide','README.md','README.ru.md','LICENSE.md','CHANGELOG.md'}:continue
        if '__pycache__' in rel.parts or rel.name.startswith('.') or rel.as_posix()=='app/resources.js':continue
        yield rel.as_posix(),path


def readme(name):
    return (root/'guide'/name).read_text(encoding='utf-8').replace('\n','\r\n').encode('utf-8-sig')


def build_distribution(out,desktop=False):
    archive(out/source,{'Helios/'+name:path for name,path in source_paths()})
    (out/report).write_bytes(report_page().encode('utf-8'))
    (out/english_report).write_bytes(report_page(english=True).encode('utf-8'))
    bundle={n:out/n for n in (runtime,english_runtime,preview,report,english_report,theme,source,'fallback.jpg')}
    bundle['START.html']=root/'guide'/'START.html'
    bundle['START.en.html']=root/'guide'/'START.en.html'
    for name in ('README.txt','README.en.txt'):bundle[name]=readme(name)
    for folder in (docs,root/'windows'):
        for p in folder.iterdir():
            if p.is_file() and not p.name.startswith('.'):bundle[p.relative_to(root).as_posix()]=p
    for name in ('CREDITS.md','CC-BY-3.0.txt'):
        bundle['app/assets/maps/'+name]=maps/name
    for p in sorted((root/'tests').glob('astro-*.json')):
        bundle['tests/'+p.name]=p
    bundle['LICENSE.md']=root/'LICENSE.md'
    # Standalone credit sheet travels with exported PNG, JPEG and MP4 files.
    attribution=(maps/'CREDITS.md').read_text(encoding='utf-8')
    attribution=attribution.replace('](CC-BY-3.0.txt)','](https://creativecommons.org/licenses/by/3.0/legalcode)')
    (out/'CREDITS.md').write_bytes(attribution.encode('utf-8'))
    if desktop:
        setup={n:out/n for n in ('Helios-Setup.exe','WebView2-LICENSE.txt','WebView2-NOTICE.txt')}
        bundle.update(setup)
        archive(out/'Helios-Install.zip',{**setup,'README.txt':readme('INSTALL.txt'),
                'README.en.txt':readme('INSTALL.en.txt'),
                'CREDITS.md':maps/'CREDITS.md','CC-BY-3.0.txt':maps/'CC-BY-3.0.txt'})
    bundle['SHA256SUMS.txt']=''.join(hashlib.sha256(content(v)).hexdigest()+'  '+k+'\r\n' for k,v in sorted(bundle.items()))
    archive(out/portable,bundle)
    for name,path in bundle.items():
        if name in ('START.html','START.en.html','README.txt','README.en.txt'):(out/name).write_bytes(content(path))
    with (out/'SHA256SUMS.txt').open('w',encoding='utf-8') as f:
        for p in sorted(out.iterdir()):
            if p.is_file() and p.name!='SHA256SUMS.txt':
                f.write(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n')


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--out',type=Path,default=root/'dist')
    args.add_argument('--player-only',action='store_true')
    args.add_argument('--desktop',action='store_true',help='Also compile the Windows 11 x64 app and installer.')
    options=args.parse_args()
    options.out.mkdir(parents=True,exist_ok=True)
    build_player(options.out)
    if options.desktop:
        from desktop import build_native
        build_native(options.out,options.out/runtime)
    if not options.player_only:build_distribution(options.out,options.desktop)
