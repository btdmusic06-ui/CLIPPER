"""Generate the static landing-page QR. Requires local OpenCV and NumPy.

No network service, tracking URL, or runtime dependency.
Run: python web/scripts/generate-site-qr.py
"""
from pathlib import Path
import cv2
import numpy as np

URL = "https://clipper.chaseros.eu/"
DEST = Path(__file__).resolve().parents[1] / "public" / "brand" / "clipex-site-qr.png"

# Standard byte-mode QR. Preserve all modules and a four-module quiet zone.
raw = cv2.QRCodeEncoder_create().encode(URL)
y, x = np.where(raw == 0)
code = raw[y.min():y.max() + 1, x.min():x.max() + 1]
assert code.shape[0] == code.shape[1], "Invalid QR symbol"
matrix = np.pad(code, 4, mode="constant", constant_values=255)
pixels = cv2.resize(matrix, None, fx=10, fy=10, interpolation=cv2.INTER_NEAREST)
ok, png = cv2.imencode(".png", pixels, [cv2.IMWRITE_PNG_COMPRESSION, 9])
assert ok, "PNG encoding failed"
# Decode the actual raster and its intended CSS size (165px), not the input URL.
for size in (132, 165, pixels.shape[0]):
    sample = cv2.resize(pixels, (size, size), interpolation=cv2.INTER_NEAREST)
    decoded, _, _ = cv2.QRCodeDetector().detectAndDecode(sample)
    assert decoded == URL, f"QR scan mismatch at {size}px: {decoded!r}"
DEST.write_bytes(png.tobytes())
decoded, _, _ = cv2.QRCodeDetector().detectAndDecode(cv2.imread(str(DEST)))
assert decoded == URL, "Saved QR scan mismatch"
print(f"Verified {DEST.name}: {pixels.shape[0]}px, four-module quiet zone, {decoded}")
