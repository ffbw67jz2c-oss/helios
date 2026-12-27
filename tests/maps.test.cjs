const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const dir = resolve(__dirname, "../app/assets/maps");
const read = name => readFileSync(resolve(dir, name));
const digest = data => createHash("sha256").update(data).digest("hex");
const credits = read("CREDITS.md").toString("utf8");
const nasa = "assets.science.nasa.gov";
// Published JPEG width, source host, original image fingerprint.
const files = {
  mercury:        [2048, nasa, "358813f7e5b386deae37193ea4d799b2715195460cc36a44dd7a3ed50f9e1d1f"],
  venus:          [1440, nasa, "a557e7fbebbd9649df37b99d9e00976c4b285aa37ee4dcddd4778bd0c9569092"],
  "earth-day":    [2048, nasa, "d036a560d16d1be9b2eb18673d5f7dadb5b345d612108c7b8012e7b45feab52a"],
  "earth-clouds": [2048, nasa, "daddaad84d7a33bbbc86cdda3f591099f57cee8607b7bcf3b67eb7e4f7a1c793"],
  "earth-night":  [2048, nasa, "997034ceb56bbdb8c37964e658414509e56660a2233e98689d6f634c95627aed"],
  mars:           [2048, "sos.noaa.gov", "32d10ff85c3887069d048d824a4b86dcb415696667f443a74b8de41579f803b9"],
  jupiter:        [2400, "planetary.s3.amazonaws.com", "88680069e540d31e7580a422e06b41a2d3ed7b5e071ff70d23196509ba155dfc"],
  saturn:         [4096, "raw.githubusercontent.com", "09086aa5cb7ff38a41a31477ad967e4fb0e9703b2cb7a23f2c0c0a78381f27c4"],
  uranus:         [1024, nasa, "f4ee3119956f4c7eb2ccc1b31966e1e4b268ef7824b8b038f5e95b4a643b683e"],
  neptune:        [1024, nasa, "87823cd0f65148d9b9cf845a2838d06ece42fefdb872b28433527b37e2a788ee"]
};

// Inspect the primary baseline/progressive frame, skipping any EXIF thumbnails.
function jpegFrame(data) {
  assert.equal(data.readUInt16BE(0), 0xffd8);
  assert.equal(data.readUInt16BE(data.length - 2), 0xffd9);
  for (let p = 2; p + 10 < data.length;) {
    assert.equal(data[p], 0xff);
    const marker = data[p + 1];
    const size = data.readUInt16BE(p + 2);
    assert.ok(size >= 2 && p + 2 + size <= data.length);
    if (marker === 0xc0 || marker === 0xc2) {
      return [data.readUInt16BE(p + 7), data.readUInt16BE(p + 5), data[p + 4], data[p + 9]];
    }
    if (marker === 0xda) break;
    p += 2 + size;
  }
  assert.fail("No JPEG frame header");
}

for (const [name, [width, host, sha]] of Object.entries(files)) {
  test(name + " • JPEG 2∶1, источник и контрольная сумма", () => {
    const file = name + ".jpg";
    const data = read(file);
    assert.deepEqual(jpegFrame(data), [width, width / 2, 8, 3]);
    assert.equal(digest(data), sha);
    const rows = credits.split("\n").filter(row => row.startsWith("- `" + file + "`"));
    assert.equal(rows.length, 1);
    const asset = rows[0].match(/\[(?:JPEG|USDZ)\]\((https:\/\/[^)]+)\)/);
    assert.ok(asset);
    assert.equal(new URL(asset[1]).hostname, host);
    if (name === "saturn" || name === "jupiter") {
      assert.match(rows[0], /Björn Jónsson/);
      assert.match(rows[0], /CC BY 3\.0/);
    } else {
      assert.match(rows[0], /NASA/);
    }
  });
}

test("Комплект карт и условия распространения", () => {
  const expected = Object.keys(files).map(name => name + ".jpg").sort();
  assert.deepEqual(readdirSync(dir).filter(name => /\.(?:png|webp|jpe?g)$/i.test(name)).sort(), expected);
  for (const required of [
    "https://www.nasa.gov/nasa-brand-center/images-and-media/",
    "https://sos.noaa.gov/copyright/",
    "David Himes", "NASA Earth Observatory", "NASA Visualization Technology Applications and Development",
    "Askaniy Anpilogov", "saturn.jpg.license", "https://creativecommons.org/licenses/by/3.0/",
    "(CC-BY-3.0.txt)"
  ]) assert.ok(credits.includes(required), required);
  // Compare the Creative Commons plain-text license across LF/CRLF checkouts.
  const license = read("CC-BY-3.0.txt").toString("utf8").replace(/\r\n/g, "\n");
  assert.equal(digest(license), "e6bc9e9c474700b708f568bac9e5a8a9bcb2b1dad53442f5ba449fcb848b8e76");
});

const bundle = resolve(dir, "../../resources.js");
if (existsSync(bundle)) {
  test("В автономной сборке сохранены исходные JPEG", () => {
    const source = readFileSync(bundle, "utf8");
    const assets = JSON.parse(source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1));
    for (const [name, [, , sha]] of Object.entries(files)) {
      const prefix = "data:image/jpeg;base64,";
      assert.ok(assets[name]?.startsWith(prefix), name);
      assert.equal(digest(Buffer.from(assets[name].slice(prefix.length), "base64")), sha, name);
    }
  });
}
