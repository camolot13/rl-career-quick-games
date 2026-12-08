"""Draws icon.ico: a stopwatch showing 3."""
import sys
from PIL import Image, ImageDraw, ImageFont
N = 1024
im = Image.new("RGBA", (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle((24, 24, N - 24, N - 24), 210, fill=(17, 24, 33, 255))
LIME, WHITE = (201, 242, 60, 255), (244, 247, 250, 255)
cx, cy, r = 512, 568, 318
d.rounded_rectangle((cx - 62, 116, cx + 62, 190), 22, fill=LIME)
d.rectangle((cx - 28, 170, cx + 28, 260), fill=LIME)
d.line((cx + 232, cy - 262, cx + 292, cy - 322), fill=LIME, width=64)
d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=LIME)
d.ellipse((cx - r + 62, cy - r + 62, cx + r - 62, cy + r - 62), fill=(17, 24, 33, 255))
f = ImageFont.truetype(sys.argv[1], 420)
b = d.textbbox((0, 0), "3", font=f)
d.text((cx - (b[0] + b[2]) / 2, cy - (b[1] + b[3]) / 2), "3", font=f, fill=WHITE)
sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
im.resize((256, 256), Image.LANCZOS).save("icon.png")
im.save("icon.ico", sizes=[(s, s) for s in sizes])
