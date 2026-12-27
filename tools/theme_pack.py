"""Write a minimal single-folder, uncompressed Microsoft Cabinet archive.
The .theme only references the built-in system style and its own wallpaper.
See https://learn.microsoft.com/windows/win32/controls/themesfileformat-overview
"""
from struct import pack, iter_unpack
from pathlib import Path

TEMPLATE = r"""[Theme]
DisplayName=Гелиос

[Control Panel\Desktop]
Wallpaper=DesktopBackground\Helios.jpg
TileWallpaper=0
WallpaperStyle=6
Pattern=

[VisualStyles]
Path=%ResourceDir%\Themes\Aero\Aero.msstyles
ColorStyle=NormalColor
Size=NormalSize
AutoColorization=0
ColorizationColor=0xFFD8953D
SystemMode=Dark
AppMode=Dark

[MasterThemeSelector]
MTSM=DABJDKT
"""

def checksum(data):
    # The final partial word uses the byte order specified by MS-CAB.
    split=len(data) & ~3
    x=int.from_bytes(data[split:],'big')
    for word, in iter_unpack('<I',data[:split]):x ^= word
    return x


def create_theme(jpeg,output):
    theme=b'\xff\xfe'+TEMPLATE.replace('\n','\r\n').encode('utf-16le')
    files=[('Helios.theme',theme),(r'DesktopBackground\Helios.jpg',Path(jpeg).read_bytes())]
    data=bytearray()
    listing=bytearray()
    for name,payload in files:
        listing+=pack('<IIHHHH',len(payload),len(data),0,((2026-1980)<<9)+(12<<5)+27,0,32)
        listing+=name.encode('ascii')+b'\0'
        data+=payload
    blocks=bytearray()
    for n in range(0,len(data),32768):
        chunk=data[n:n+32768]
        size=pack('<HH',len(chunk),len(chunk))
        blocks+=pack('<I',checksum(size+chunk))+size+chunk
    first=44+len(listing)
    header=pack('<4sIIIIIBBHHHHH',b'MSCF',0,first+len(blocks),0,44,0,3,1,1,len(files),0,1,0)
    folder=pack('<IHH',first,(len(data)+32767)//32768,0)
    Path(output).write_bytes(header+folder+listing+blocks)


if __name__=='__main__':
    import sys
    create_theme(sys.argv[1],sys.argv[2])
