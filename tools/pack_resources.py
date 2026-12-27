"""Generate offline resources for file://, CEF and WebView2 without a server."""
from pathlib import Path
import base64, json
root = Path(__file__).resolve().parents[1]
def write_resources(target):
    assets = root/'app'/'assets'
    images = {}
    for file in sorted(assets.rglob('*')):
        if file.suffix not in {'.png', '.jpg'}: continue
        mime = 'jpeg' if file.suffix == '.jpg' else 'png'
        images[file.stem] = f'data:image/{mime};base64,'+base64.b64encode(file.read_bytes()).decode('ascii')
    assert len(images)==12, list(images)
    target.write_text('globalThis.HelioAssets='+json.dumps(images, separators=(',',':'))+';\n',encoding='utf-8')
def write_settings(target):
    raw = json.loads((root/'app'/'LivelyProperties.json').read_text(encoding='utf-8'))
    target.write_text('globalThis.HelioProperties='+json.dumps(raw, ensure_ascii=False, indent=2)+';\n',encoding='utf-8')
if __name__ == '__main__':
    write_settings(root/'app'/'settings.js')
    write_resources(root/'app'/'resources.js')
