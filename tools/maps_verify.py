#!/usr/bin/env python3
"""Проверка карт планет без записи на диск. Сеть используется только с ключом --sources."""

import argparse
import io
from pathlib import Path
import re
from statistics import mean
from urllib.parse import urlparse
from urllib.request import urlopen
from zipfile import ZipFile


MAPS = Path(__file__).resolve().parents[1] / "app" / "assets" / "maps"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def check_sources():
    """Compare local bytes with the cited files without downloading to disk."""
    credits = (MAPS / "CREDITS.md").read_text(encoding="utf-8")
    entries = re.findall(
        r"^- `([a-z-]+\.jpg)` .*?\[(JPEG|USDZ)\]\((https://[^)]+)\)", credits, re.M
    )
    check(sorted(row[0] for row in entries) == sorted(p.name for p in MAPS.glob("*.jpg")),
          "Список источников расходится с комплектом карт")
    hosts = {"assets.science.nasa.gov", "sos.noaa.gov", "planetary.s3.amazonaws.com",
             "raw.githubusercontent.com"}
    for name, kind, url in entries:
        check(urlparse(url).hostname in hosts, url)
        with urlopen(url, timeout=30) as response:
            data = response.read(2_000_000)
        if kind == "USDZ":
            with ZipFile(io.BytesIO(data)) as archive:
                check(archive.getinfo("0/image0.jpg").file_size < 1_000_000, name)
                data = archive.read("0/image0.jpg")
        check(data == (MAPS / name).read_bytes(), f"Байты не совпадают для {name} ({url})")
        print(f"{name} — совпадает с источником ({kind})")


def check_pixels():
    """Decode originals and check independent landmarks without saving images."""
    from PIL import Image

    def region(image, lon, lat, offset=0.5):
        x = round(((lon / 360 + offset) % 1) * image.width - 0.5)
        y = round((0.5 - lat / 180) * image.height - 0.5)
        return [image.getpixel((x + i, y + j)) for i in range(-2, 3) for j in range(-2, 3)]

    for path in sorted(MAPS.glob("*.jpg")):
        with Image.open(path) as image:
            image.load()
            check(image.format == "JPEG" and image.mode == "RGB", path.name)
            check(image.getexif().get(274, 1) == 1, f"Ориентация EXIF в {path.name}")
            w, h = image.size
            check(w == 2 * h, f"Пропорции {path.name}")
            seam = mean(abs(a - b) for y in range(h)
                        for a, b in zip(image.getpixel((0, y)), image.getpixel((w - 1, y))))
            check(seam < 20, f"Проверьте стык карты {path.name}")
            print(f"{path.name} — {w} × {h}, средний перепад на стыке {seam:.2f} из 255")
            if path.stem == "earth-day":
                check(mean(r for r, _, _ in region(image, 0, -83)) > 200, "Антарктида")
                check(mean(r - b for r, _, b in region(image, 10, 24)) > 40, "Сахара")
                check(mean(b - r for r, _, b in region(image, -145, 0)) > 10, "Тихий океан")
            elif path.stem == "earth-night":
                cities = [(37.62, 55.75), (2.35, 48.86), (139.69, 35.67),
                          (-74.01, 40.71), (-58.38, -34.60), (31.24, 30.04)]
                for lon, lat in cities:
                    check(max(r for r, _, _ in region(image, lon, lat)) > 160,
                          f"Проверьте огни города у {lon}°, {lat}°")
                check(max(r for r, _, _ in region(image, -145, 0)) < 10, "Огни в океане")
            elif path.stem == "mars":
                syrtis = mean(r for r, _, _ in region(image, 75, 6, 0))
                hellas = mean(r for r, _, _ in region(image, 68, -41.6, 0))
                check(hellas > syrtis + 60, "Марс — Большой Сирт и Эллада")
            elif path.stem == "jupiter":
                # This checks the location in this mosaic, not a present-day longitude.
                spot = region(image, (0.849 - 0.5) * 360, -22.3)
                check(mean(r - b for r, _, b in spot) > 60, "Большое красное пятно")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", action="store_true", help="сверить карты по сети")
    parser.add_argument("--pixels", action="store_true", help="проверить ориентиры локально через Pillow")
    args = parser.parse_args()
    if args.pixels or args.sources:
        check(len(list(MAPS.glob("*.jpg"))) == 10, "В комплекте должно быть 10 карт")
    if args.pixels:
        check_pixels()
    if args.sources:
        check_sources()
    if not (args.pixels or args.sources):
        parser.print_help()
