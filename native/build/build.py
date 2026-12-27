"""Compile the Windows .NET Framework 4.8 x64 host or bootstrapper via PowerShell's Roslyn."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

BUILD = Path(__file__).resolve().parent
NATIVE = BUILD.parent
FRAMEWORK = ("microsoft.netframework.referenceassemblies.net48", "1.0.3",
             "8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2")
WEBVIEW = ("microsoft.web.webview2", "1.0.4443.33",
           "a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b")
REFS = (
    "mscorlib", "System", "System.Core", "System.Data", "System.Drawing", "System.Windows.Forms",
    "System.Xml", "System.Xml.Linq", "System.Configuration", "System.Web", "System.Web.Extensions",
    "System.IO.Compression", "System.IO.Compression.FileSystem", "System.Runtime.Serialization",
    "System.Security", "System.Management", "Microsoft.CSharp", "System.Net.Http", "System.ServiceProcess"
)
WEBVIEW_FILES = {
    "Microsoft.Web.WebView2.Core.dll": "lib/net462/Microsoft.Web.WebView2.Core.dll",
    "Microsoft.Web.WebView2.WinForms.dll": "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
    "WebView2Loader.dll": "runtimes/win-x64/native/WebView2Loader.dll",
    "WebView2-LICENSE.txt": "LICENSE.txt",
    "WebView2-NOTICE.txt": "NOTICE.txt",
}


def package(cache, metadata):
    name, version, digest = metadata
    path = cache / f"{name}.{version}.nupkg"
    if not path.is_file():
        url = f"https://api.nuget.org/v3-flatcontainer/{name}/{version}/{path.name}"
        print("Downloading", url, flush=True)
        with urlopen(url, timeout=120) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Unexpected SHA-256 of NuGet download: " + path.name)
        cache.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=cache, delete=False) as staged:
            staged.write(data)
        Path(staged.name).replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError("Incorrect cached package SHA-256: " + str(path))
    return ZipFile(path)


def verify_pe(exe, payload=None):
    """Check x64 Windows GUI and managed metadata; resource data must survive bit-for-bit."""
    raw = Path(exe).read_bytes()

    def u32(i):
        return struct.unpack_from("<I", raw, i)[0]

    def u16(i):
        return struct.unpack_from("<H", raw, i)[0]

    pe = u32(60)
    hdr = pe + 24
    if (raw[:2] != b"MZ" or raw[pe:pe+4] != b"PE\0\0" or u16(pe+4) != 0x8664
            or u16(hdr) != 0x20b or u16(hdr+68) != 2):
        raise ValueError(f"{exe} is not an x64 Windows GUI executable")
    sections = hdr + u16(pe + 20)
    def offset(rva):
        for index in range(u16(pe + 6)):
            entry = sections + 40 * index
            pos = rva - u32(entry + 12)
            if 0 <= pos < u32(entry + 16):
                return pos + u32(entry + 20)
        raise ValueError(f"Invalid RVA in {exe}")
    offset(u32(hdr + 112 + 8 * 2))  # native resources (manifest, version and icon)
    clr = offset(u32(hdr + 112 + 8 * 14))
    md = offset(u32(clr+8))
    if raw[md:md+4] != b"BSJB":
        raise ValueError("Missing .NET metadata")
    if payload is not None:
        data = Path(payload).read_bytes()
        start = offset(u32(clr + 24))
        if (b"Helios.Payload\0" not in raw[md:md+u32(clr+12)] or
                u32(start) != len(data) or raw[start+4:start+4+len(data)] != data):
            raise ValueError("Embedded launcher payload failed comparison")


def build(target, out, payload, cache, pwsh):
    launcher = target == "launcher"
    if launcher != (payload is not None):
        raise ValueError("--payload is required for launcher and forbidden for host")
    sources = [NATIVE / "Launcher.cs"] if launcher else sorted(
        (p for p in NATIVE.glob("*.cs") if p.name != "Launcher.cs"), key=lambda p: p.name)
    icon = NATIVE / "Helios.ico"
    manifest = NATIVE / "app.manifest"
    exe_name = "Helios-Setup.exe" if launcher else "Helios.exe"
    if not sources:
        raise FileNotFoundError(f"No C# files in {NATIVE}")
    for path in (icon, manifest, *sources):
        if not path.is_file():
            raise FileNotFoundError(path)
    if launcher:
        payload = Path(payload).resolve()
        with ZipFile(payload) as z:
            if not z.namelist() or z.testzip() is not None:
                raise ValueError("Launcher requires a nonempty intact ZIP")
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="roslyn-", dir=out) as folder:
        work = Path(folder)
        refs = []
        with package(Path(cache), FRAMEWORK) as z:
            for ref in REFS:
                path = work / (ref + ".dll")
                path.write_bytes(z.read("build/.NETFramework/v4.8/" + path.name))
                refs.append(str(path))
        if not launcher:
            with package(Path(cache), WEBVIEW) as z:
                for name, entry in WEBVIEW_FILES.items():
                    path = work / name
                    path.write_bytes(z.read(entry))
                    if name.startswith("Microsoft.Web."):
                        refs.append(str(path))
        config = work / "compile.json"
        config.write_text(json.dumps({
            "sources": list(map(str, sources)), "refs": refs, "out": str(work / exe_name),
            "manifest": str(manifest), "icon": str(icon), "payload": str(payload) if launcher else None
        }), encoding="utf-8")
        subprocess.run([str(pwsh), "-NoLogo", "-NoProfile", "-NonInteractive", "-File",
                        str(BUILD / "compile.ps1"), str(config)], check=True)
        verify_pe(work / exe_name, payload)
        if not launcher:
            for name in WEBVIEW_FILES:
                (work / name).replace(out / name)
        exe = out / exe_name
        (work / exe_name).replace(exe)
        print(exe, exe.stat().st_size, "bytes SHA-256", hashlib.sha256(exe.read_bytes()).hexdigest())
        return exe


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=("host", "launcher"))
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--payload", type=Path)
    parser.add_argument("--cache", type=Path, default=os.environ.get(
        "HELIOS_NUGET_CACHE", Path.home()/".cache"/"helios"/"nuget"))
    parser.add_argument("--pwsh", default=os.environ.get("HELIOS_PWSH") or shutil.which("pwsh"))
    args = parser.parse_args()
    if not args.pwsh:
        parser.error("Install PowerShell 7.4 or newer or specify --pwsh PATH")
    build(args.target, args.out, args.payload, args.cache, args.pwsh)
