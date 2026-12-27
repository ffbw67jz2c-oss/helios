"""Verify the optional Windows .deskthemepack through an independent libarchive reader."""
from pathlib import Path
import configparser
import ctypes as C
import ctypes.util
import sys
import io


def read_cab(path):
    lib = C.CDLL(ctypes.util.find_library("archive"))
    def bind(name, result, *args):
        f=getattr(lib, name)
        f.restype=result
        f.argtypes=args
        return f
    obj=C.c_void_p
    r=bind("archive_read_new",obj)()
    error=bind("archive_error_string",C.c_char_p,obj)
    close=bind("archive_read_free",C.c_int,obj)
    support=bind("archive_read_support_format_cab",C.c_int,obj)
    open_file=bind("archive_read_open_filename",C.c_int,obj,C.c_char_p,C.c_size_t)
    next_item=bind("archive_read_next_header",C.c_int,obj,C.POINTER(obj))
    filename=bind("archive_entry_pathname",C.c_char_p,obj)
    size=bind("archive_entry_size",C.c_longlong,obj)
    read=bind("archive_read_data",C.c_ssize_t,obj,obj,C.c_size_t)
    members={}
    try:
        assert support(r)==0
        assert open_file(r,bytes(path),32768)==0,error(r)
        item=obj()
        while True:
            status=next_item(r,C.byref(item))
            if status==1:break
            assert status==0,error(r)
            name=filename(item).decode('ascii').replace('\\','/')
            count=size(item)
            assert 0<count<20000000
            buf=C.create_string_buffer(count)
            assert read(r,buf,count)==count,error(r)
            members[name]=buf.raw
    finally:
        close(r)
    return members


def check(path,expected):
    members=read_cab(path)
    assert sorted(members)==['DesktopBackground/Helios.jpg','Helios.theme']
    cfg=configparser.ConfigParser(interpolation=None)
    cfg.read_string(members['Helios.theme'].decode('utf-16'))
    desk=cfg[r'Control Panel\Desktop']
    wallpaper=desk.get('Wallpaper').replace('\\','/')
    assert members[wallpaper]==expected.read_bytes()
    assert desk.get('WallpaperStyle')=='6'
    assert cfg['VisualStyles']['ColorizationColor'].lower().endswith('d8953d')
    assert all(cfg['VisualStyles'][key]=='Dark' for key in ('AppMode','SystemMode'))
    assert cfg['MasterThemeSelector']['MTSM']=='DABJDKT'
    assert r'\\' not in members['Helios.theme'].decode('utf-16')
    print("CAB OK",list(members),len(members[wallpaper]),cfg['Theme']['DisplayName'])


if __name__=="__main__":
    check(Path(sys.argv[1]),Path(sys.argv[2]))
