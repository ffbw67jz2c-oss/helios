"""Inspect a Helios distribution using only Python 3.11+ standard library."""
from argparse import ArgumentParser
import base64
import hashlib
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


def validate_archive(z):
    names=z.namelist()
    assert len(set(n.casefold() for n in names))==len(names)
    assert z.testzip() is None
    for name in names:
        path=PurePosixPath(name)
        assert not path.is_absolute() and '..' not in path.parts
        assert not (':' in name or '\\' in name)
        assert path.as_posix()==name
        assert not name.endswith(('.pyc','.pyo')) and '__pycache__' not in name
    return set(names)


def verify_digest(data,entries):
    expected=set()
    for line in data.decode('utf-8-sig').splitlines():
        digest,name=line.split('  ',1)
        assert name in entries and name not in expected
        assert hashlib.sha256(entries[name]).hexdigest()==digest,name
        expected.add(name)
    assert expected==entries.keys()


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.files=[]
    def handle_starttag(self,tag,attrs):
        for key,value in attrs:
            if key not in ('href','src') or value.startswith(('https://','data:','#')):continue
            self.files.append(value)
    def check(self,html,files):
        self.feed(html.decode('utf-8'))
        assert set(self.files)<=set(files),(self.files,files)


def check(folder):
    main='Helios-Windows.zip'
    source='Helios-Source.zip'
    player='SolarSystem-Lively.zip'
    english='SolarSystem-Lively-EN.zip'
    preview='Helios-Preview.html'
    native='Helios.deskthemepack'
    checksums='SHA256SUMS.txt'
    with ZipFile(folder/main) as kit:
        files=validate_archive(kit)
        required={'README.txt','START.html','START.en.html','LICENSE.md','docs/windows.md','docs/verification.md','Helios-Report.html','Helios-Report.en.html',
                  source,player,english,'README.en.txt',preview,native,'fallback.jpg',checksums}
        assert required <= files
        verify_digest(kit.read(checksums),{f:kit.read(f) for f in files if f!=checksums})
        Links().check(kit.read('START.html'),files)
        Links().check(kit.read('START.en.html'),files)
        for f in [source,player,english,preview,native,'fallback.jpg','START.html','README.txt','README.en.txt','Helios-Report.html','Helios-Report.en.html']:
            assert kit.read(f)==(folder/f).read_bytes(),f
        for name in ('Helios-Report.html','Helios-Report.en.html'):
            Links().check(kit.read(name),())
        assert kit.read('README.txt').startswith(b'\xef\xbb\xbf')
        assert kit.read(native).startswith(b'MSCF')
        assert kit.read('fallback.jpg').startswith(b'\xff\xd8')
        standalone=kit.read(preview)
        Links().check(standalone,())
        for n in range(1,5):
            assert sum(k.startswith(f'windows/{n:02}-') and k.endswith('.cmd') for k in files)==1
        print('Distribution OK',len(files),'entries')
        with ZipFile(BytesIO(kit.read(player))) as app, ZipFile(BytesIO(kit.read(source))) as src:
            assets=validate_archive(app)
            srcfiles=validate_archive(src)
            assert {'Helios/README.md','Helios/README.ru.md'} <= srcfiles
            assert b'[Russian guide](README.ru.md)' in src.read('Helios/README.md')
            assert b'[English](README.md)' in src.read('Helios/README.ru.md')
            with ZipFile(BytesIO(kit.read(english))) as en:
                assert validate_archive(en)==assets
                for name in assets-{'LivelyInfo.json','LivelyProperties.json'}:
                    assert app.read(name)==en.read(name),name
                for name in ['LivelyProperties.json','LivelyInfo.json']:
                    assert not any('\u0400'<=c<='\u04ff' for c in en.read(name).decode('utf8'))
                enprops=json.loads(en.read('LivelyProperties.json'))
                for key,prop in json.loads(app.read('LivelyProperties.json')).items():
                    for field,value in prop.items():
                        if isinstance(value,(int,float,bool)) or field=='type':
                            assert enprops[key][field]==value,(key,field)
                assert enprops['now']['value']=='Now'
            assert {'Helios/native/Host.cs','Helios/native/WindowsUI.cs','Helios/native/Launcher.cs',
                    'Helios/native/DesktopLayer.cs','Helios/tools/desktop.py'}<=srcfiles
            if 'Helios-Setup.exe' in files:
                portable=folder/'Helios-Portable-x64.zip'
                with ZipFile(folder/'Helios-Install.zip') as setup, ZipFile(portable) as payload:
                    assert {'README.txt','README.en.txt','CREDITS.md','CC-BY-3.0.txt'}<=validate_archive(setup)
                    for name in ('Helios-Setup.exe','WebView2-LICENSE.txt','WebView2-NOTICE.txt'):
                        assert setup.read(name)==kit.read(name)==(folder/name).read_bytes()
                    assert setup.read('README.txt').startswith(bytes.fromhex('efbbbf'))
                    assert portable.read_bytes() in setup.read('Helios-Setup.exe')
                    assert {'Helios.exe','site/index.html','site/controls.html','WebView2Loader.dll'}<=validate_archive(payload)
                    for name in payload.namelist():
                        if name.startswith('site/') and name!='site/controls.html':
                            assert payload.read(name)==app.read(name[5:])
                    print('Desktop installer and embedded portable app OK')
            assert all(f.startswith('Helios/') for f in srcfiles)
            assert {'Helios/tools/build.py','Helios/app/index.html','Helios/tests/release_check.py'}<=srcfiles
            assert 'Helios/app/resources.js' not in srcfiles
            info=json.loads(app.read('LivelyInfo.json'))
            assert info['FileName']=='index.html' and info['Type']==1
            assert info['Arguments']=='--pause-event true' and not info['IsAbsolutePath']
            assert info['Thumbnail'] in assets
            Links().check(app.read('index.html'),assets)
            for name in assets-{'resources.js','CREDITS.md','CC-BY-3.0.txt'}:
                assert app.read(name)==src.read('Helios/app/'+name),name
            for name in ('CREDITS.md','CC-BY-3.0.txt'):
                assert app.read(name)==kit.read('app/assets/maps/'+name)==src.read('Helios/app/assets/maps/'+name)
            for name in ('resources.js','settings.js','locales.js','vendor/astronomy.browser.min.js'):
                assert app.read(name).replace(b'\r\n',b'\n') in standalone.replace(b'\r\n',b'\n')
            def assignment(filename,binding):
                text=app.read(filename).decode('utf-8').strip()
                assert text.startswith('globalThis.'+binding+'=') and text.endswith(';')
                return json.loads(text.split('=',1)[1][:-1])
            assert assignment('settings.js','HelioProperties')==json.loads(app.read('LivelyProperties.json'))
            images=assignment('resources.js','HelioAssets')
            assert len(images)==12
            for key,uri in images.items():
                meta,data=uri.split(',',1)
                assert meta in ['data:image/jpeg;base64','data:image/png;base64']
                ext='.jpg' if 'jpeg' in meta else '.png'
                name='Helios/app/assets/'+('maps/' if ext=='.jpg' else '')+key+ext
                assert base64.b64decode(data,validate=True)==src.read(name)
            print('Source, player, standalone OK',len(srcfiles),len(assets),len(images),'images')
    verify_digest((folder/checksums).read_bytes(),
                  {p.name:p.read_bytes() for p in folder.iterdir() if p.is_file() and p.name!=checksums})
    print('SHA-256 OK')


if __name__=='__main__':
    args=ArgumentParser()
    args.add_argument('folder',type=Path,nargs='?',default=Path(__file__).resolve().parents[1]/'dist')
    check(args.parse_args().folder)
