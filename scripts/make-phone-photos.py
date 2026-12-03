"""Makes camera-like photos of a textbook-style page, to test OCR the way a phone photo looks.

Each photo: a printed page on a table, with perspective tilt, uneven light or a shadow, blur,
sensor noise, JPEG compression and a phone resolution (3024 x 4032). One is saved sideways with an
EXIF "rotate 90" tag, the way many phones save portrait photos.
Usage: python3 scripts/make-phone-photos.py tests/fixtures/photos
"""
import io
import random
import sys
import textwrap

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else 'tests/fixtures/photos'
SERIF = '/usr/share/fonts/truetype/sand-box/google/Noto Serif/NotoSerif-VariableFont_wdth,wght.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'

PAGES = {
    'leaf': ('Chapter 1  Nutrition in Plants', 'How Plants Make Food', [
        'Green plants make their own food. This process is called photosynthesis. It takes place mainly in the leaves.',
        'Leaves contain a green pigment called chlorophyll. Chlorophyll traps the energy of sunlight. Plants take in carbon dioxide from the air through tiny pores called stomata.',
        'Water and minerals are absorbed by the roots and carried up to the leaves. Using sunlight, the leaves turn carbon dioxide and water into glucose. Oxygen is released into the air during this process.',
        'Some glucose is stored in the plant as starch. Animals and humans depend on plants for food and oxygen.',
    ], 'Fig. 1.1 A green leaf', 12),
    'soil': ('Chapter 9  Soil', 'How Soil is Formed', [
        'Soil is formed when rocks break down over a very long time. This breaking down of rocks is called weathering.',
        'The top layer of soil is called topsoil, and it is rich in humus. Humus is made from dead and decaying plants and animals.',
        'Black soil is good for growing cotton. Strong winds and running water can carry away the topsoil. This loss of soil is known as soil erosion.',
        'We can protect the soil by planting trees and grass. The roots of plants hold the soil together.',
    ], 'Fig. 9.2 Layers of soil', 104),
}


def render(key):
    header, title, paragraphs, caption, number = PAGES[key]
    W, H = 2480, 3508
    page = Image.new('RGB', (W, H), (247, 243, 232))
    d = ImageDraw.Draw(page)
    small = ImageFont.truetype(SERIF, 44)
    head = ImageFont.truetype(BOLD, 88)
    body = ImageFont.truetype(SERIF, 48)
    d.text((200, 150), header, font=small, fill=(110, 100, 90))
    d.line((200, 230, W - 200, 230), fill=(150, 140, 130), width=4)
    d.text((200, 320), title, font=head, fill=(20, 20, 20))
    y = 520
    for i, paragraph in enumerate(paragraphs):
        lines = textwrap.wrap(paragraph, width=70)
        for j, line in enumerate(lines):
            d.text((200 + (60 if j == 0 else 0), y), line, font=body, fill=(28, 28, 28))
            y += 78
        y += 40
        if i == 1:
            # A figure with a caption, like a real textbook.
            d.rectangle((600, y, W - 600, y + 520), outline=(60, 120, 60), width=6, fill=(214, 236, 210))
            d.ellipse((900, y + 90, W - 900, y + 430), fill=(90, 160, 80))
            d.text((780, y + 550), caption, font=small, fill=(70, 70, 70))
            y += 700
    d.text((W // 2 - 40, H - 220), str(number), font=small, fill=(90, 90, 90))
    return page, '\n'.join(paragraphs)


def perspective_coeffs(src, dst):
    matrix = []
    for (x, y), (u, v) in zip(dst, src):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(matrix, dtype=float)
    b = np.array([c for point in src for c in point], dtype=float)
    return np.linalg.solve(a, b).tolist()


def photograph(page, *, tilt, rotate, light, shadow, blur, noise, quality, dark=1.0, seed=1):
    rng = np.random.default_rng(seed)
    W, H = 3024, 4032
    table = Image.new('RGB', (W, H), (120, 92, 66))
    grain = (rng.normal(0, 10, (H, W, 1)) * np.ones((1, 1, 3))).astype(np.int16)
    table = Image.fromarray(np.clip(np.asarray(table, dtype=np.int16) + grain, 0, 255).astype(np.uint8))
    # Where the page corners land in the photo: a little tilted, like a hand-held phone.
    pw, ph = page.size
    cx, cy = W / 2, H / 2
    sw, sh = W * 0.86, H * 0.86
    corners = [(cx - sw / 2 + tilt, cy - sh / 2), (cx + sw / 2 - tilt, cy - sh / 2 + tilt * 0.3),
               (cx + sw / 2, cy + sh / 2), (cx - sw / 2, cy + sh / 2 - tilt * 0.2)]
    coeffs = perspective_coeffs([(0, 0), (pw, 0), (pw, ph), (0, ph)], corners)
    warped = page.transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=(0, 0, 0))
    mask = Image.new('L', page.size, 255).transform((W, H), Image.PERSPECTIVE, coeffs, Image.BICUBIC, fillcolor=0)
    photo = Image.composite(warped, table, mask).rotate(rotate, resample=Image.BICUBIC, fillcolor=(110, 85, 60))
    a = np.asarray(photo, dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    # Uneven light: brighter on one side, plus an optional soft shadow from a hand or phone.
    gain = 1 - light * (xx / W) * 0.6 - light * (yy / H) * 0.4
    if shadow:
        gain *= 1 - shadow * np.clip(1 - np.hypot(xx - W * 0.15, yy - H * 0.95) / (W * 0.75), 0, 1)
    a = a * (gain * dark)[..., None]
    a += rng.normal(0, noise, a.shape)
    photo = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    buffer = io.BytesIO()
    photo.save(buffer, 'JPEG', quality=quality)
    return Image.open(io.BytesIO(buffer.getvalue()))


SHOTS = [
    ('phone-leaf-good-light', 'leaf', dict(tilt=60, rotate=1.5, light=0.25, shadow=0, blur=1.2, noise=5, quality=85, seed=1)),
    ('phone-leaf-tilt-shadow', 'leaf', dict(tilt=260, rotate=-4, light=0.35, shadow=0.55, blur=1.8, noise=7, quality=80, seed=2)),
    ('phone-soil-dim-blurry', 'soil', dict(tilt=140, rotate=2.5, light=0.4, shadow=0.3, blur=2.6, noise=10, quality=72, dark=0.62, seed=3)),
    ('phone-soil-sideways-exif', 'soil', dict(tilt=90, rotate=-2, light=0.3, shadow=0.2, blur=1.5, noise=6, quality=82, seed=4)),
]

for name, key, options in SHOTS:
    page, truth = render(key)
    photo = photograph(page, **options)
    if name.endswith('exif'):
        # Saved sideways with EXIF orientation 6 ("rotate 90 clockwise to view"), like many phones.
        sideways = photo.transpose(Image.Transpose.ROTATE_90)
        exif = Image.Exif()
        exif[0x0112] = 6
        sideways.save(f'{OUT}/{name}.jpg', 'JPEG', quality=options['quality'], exif=exif.tobytes())
    else:
        photo.save(f'{OUT}/{name}.jpg', 'JPEG', quality=options['quality'])
    with open(f'{OUT}/{name}.txt', 'w') as out:
        out.write(truth + '\n')
    print(name)
