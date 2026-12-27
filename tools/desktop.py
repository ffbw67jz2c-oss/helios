"""Pack the two local views and the native Windows 11 binaries."""
import argparse
import re
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]
TOOL=ROOT/'native'/'build'/'build.py'
HOST_FILES=('Helios.exe','WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll',
            'Microsoft.Web.WebView2.WinForms.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt')

def site_payload(player):
    with ZipFile(player) as z:
        files={'site/'+name:z.read(name) for name in z.namelist()
                if name.endswith(('.js','.html','.css','.md','.txt'))}
    html=files['site/index.html'].decode('utf-8')
    keep={'controls.js','model.js','events.js','settings.js','locales.js'}
    controls=re.sub(r'<script src="([^"]+)"></script>',
                    lambda m:m.group(0) if m.group(1) in keep else '',html)
    assert set(re.findall(r'<script src="([^"]+)">',controls))==keep
    files['site/controls.html']=controls.encode('utf-8')
    return files

def unpack_site(player,out):
    for key,value in site_payload(player).items():
        p=out/key
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_bytes(value)

def build_native(out,player):
    from build import archive
    with tempfile.TemporaryDirectory(prefix='build-',dir=out) as t:
        path=Path(t).resolve()
        builder=[sys.executable,str(TOOL)]
        subprocess.run(builder+['host','--out',str(path)],check=True)
        payload=path/'payload.zip'
        files={name:path/name for name in HOST_FILES}
        files.update(site_payload(player))
        archive(payload,files)
        subprocess.run(builder+['launcher','--out',str(out.resolve()),'--payload',str(payload)],check=True)
        # A portable copy uses identical executable files without an installation dialog.
        (out/'Helios-Portable-x64.zip').write_bytes(payload.read_bytes())
        for name in ('WebView2-LICENSE.txt','WebView2-NOTICE.txt'):
            (out/name).write_bytes((path/name).read_bytes())

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('player',type=Path)
    parser.add_argument('out',type=Path)
    parser.add_argument('--site-only',action='store_true')
    args=parser.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    if args.site_only:unpack_site(args.player,args.out)
    else:build_native(args.out,args.player)
