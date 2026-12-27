"""Refresh development-only astronomy fixtures. Never invoked by the wallpaper."""
import argparse
import csv
import hashlib
import json
import re
import tempfile
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

TESTS = Path(__file__).resolve().parents[1] / "tests"
NAMES = "Mercury Venus Earth Mars Jupiter Saturn Uranus Neptune".split()
TIMES = [
    "1900-01-01T00:00:00Z", "1949-11-06T10:27:00Z", "1972-01-01T00:00:00Z",
    "2000-01-01T12:00:00Z", "2004-02-29T01:23:45Z", "2016-12-31T23:59:59Z",
    "2017-01-01T00:00:00Z", "2024-04-08T18:17:00Z", "2026-03-20T14:46:00Z",
    "2026-06-21T08:24:00Z", "2026-09-23T00:05:00Z", "2026-12-27T16:00:00Z",
    "2027-01-27T16:00:00Z", "2027-04-27T16:00:00Z", "2030-07-24T11:07:45Z",
    "2050-06-01T12:00:00Z", "2099-12-31T23:59:00Z", "2100-12-31T23:59:59Z",
]
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
PARAMS = {
    "CENTER": "500@10", "MAKE_EPHEM": "YES", "OBJ_DATA": "NO",
    "EPHEM_TYPE": "VECTORS", "TLIST_TYPE": "CAL", "TIME_TYPE": "UT",
    "OUT_UNITS": "AU-D", "REF_PLANE": "ECLIPTIC", "REF_SYSTEM": "ICRF",
    "VEC_CORR": "NONE", "VEC_TABLE": "2", "CSV_FORMAT": "YES",
}
KERNELS = {
    "pck/pck00011.tpc": "3dff7b1dbeceaa01f25467767d3fa25816051c85d162d1edf04acb310ee28bb1",
    "lsk/naif0012.tls": "678e32bdb5a744117a467cd9601cd6b373f0e9bc9bbde1371d5eee39600a039b",
}


def save(filename, metadata, times, states):
    # One row per body per epoch. Kept legible and small for offline checks.
    lines = [json.dumps(metadata, indent=2)[:-1].rstrip() + ',', '  "data": {']
    for i, t in enumerate(times):
        lines.append('    "' + t + '": {')
        for j, name in enumerate(NAMES):
            suffix = ',' if j < len(NAMES) - 1 else ''
            lines.append('      "' + name + '": ' + json.dumps(states[t][name], allow_nan=False) + suffix)
        lines.append('    },' if i < len(times) - 1 else '    }')
    lines.extend(["  }", "}", ""])
    (TESTS / filename).write_text("\n".join(lines), encoding="utf-8")


def horizons():
    params = {k: "'" + v + "'" for k, v in PARAMS.items()}
    params["format"] = "json"
    params["TLIST"] = " ".join("'" + t[:-1].replace("T", " ") + "'" for t in TIMES)
    states = {t: {} for t in TIMES}
    sources = {}
    # JPL's API requires serial requests. One discrete time list per target.
    for number, name in enumerate(NAMES, 1):
        target = 100 * number + 99
        print("Horizons", target, name, flush=True)
        params["COMMAND"] = f"'{target}'"
        with urlopen(HORIZONS + "?" + urlencode(params), timeout=60) as response:
            result = json.load(response)
        raw = result.get("result", "")
        if "error" in result or "$$SOE" not in raw or "$$EOE" not in raw:
            raise RuntimeError(result.get("error", raw[:1024]))
        header, raw = raw.split("$$SOE")
        match = re.search(rf"Target body name:\s+{name} \({target}\)\s+{{source: ([^}}]+)}}", header)
        if not match or not re.search(r"Center body name:\s+Sun \(10\)", header):
            raise ValueError(header)
        sources[name] = match.group(1)
        for tag in ("BODY CENTER", "AU-D", "GEOMETRIC cartesian states", "Ecliptic of J2000.0", "JDUT"):
            if tag not in header:
                raise ValueError(header)
        rows = list(csv.reader(raw.split("$$EOE")[0].strip().splitlines()))
        if len(rows) != len(TIMES):
            raise ValueError(f"{name}: got {len(rows)} epochs")
        for t, row in zip(TIMES, rows):
            instant = datetime.fromisoformat(t.replace("Z", "+00:00"))
            expected_jd = 2440587.5 + instant.timestamp() / 86400
            if abs(float(row[0]) - expected_jd) > 1e-8:
                raise ValueError(f"{name} {t}: unexpected JD {row[0]}")
            states[t][name] = [float(x) for x in row[2:8]]
    meta = {"source": HORIZONS, "parameters": PARAMS, "targetSources": sources,
            "columns": ["x", "y", "z", "vx", "vy", "vz"]}
    save("astro-horizons.json", meta, TIMES, states)


def axes():
    import erfa
    import spiceypy as spice

    times = [t for t in TIMES if t >= "1972"]
    states = {t: {} for t in times}
    with tempfile.TemporaryDirectory() as tmp:
        for path, digest in KERNELS.items():
            url = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/" + path
            with urlopen(url, timeout=60) as response:
                data = response.read()
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError(f"Unexpected kernel SHA-256: {path}")
            dest = Path(tmp, Path(path).name)
            dest.write_bytes(data)
            spice.furnsh(str(dest))
        try:
            for t in times:
                et = spice.str2et(t[:-1])
                # TT from NAIF, UT1 approximated by UTC, polar motion omitted.
                tt = spice.unitim(et, "ET", "TDT") / 86400.0
                dt = datetime.fromisoformat(t[:-1])
                ut = (dt - datetime(2000, 1, 1, 12)).total_seconds() / 86400.0
                for name in NAMES:
                    if name == "Earth":
                        c2t = erfa.c2t06a(2451545.0, tt, 2451545.0, ut, 0.0, 0.0)
                        basis = spice.pxform("J2000", "ECLIPJ2000", et) @ c2t.T
                    else:
                        basis = spice.pxform("IAU_" + name.upper(), "ECLIPJ2000", et)
                    states[t][name] = [round(float(component), 13)
                                       for column in (0, 2) for component in basis[:, column]]
        finally:
            spice.kclear()
    meta = {"source": "NAIF SPICE IAU_* to ECLIPJ2000. Earth uses ERFA c2t06a, UT1=UTC.",
            "kernelsSHA256": KERNELS, "columns": ["primeX", "primeY", "primeZ", "northX", "northY", "northZ"]}
    save("astro-axes.json", meta, times, states)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--axes", action="store_true", help="Refresh rotation fixtures instead (requires spiceypy, pyerfa)")
    if parser.parse_args().axes:
        axes()
    else:
        horizons()
