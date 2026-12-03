"""Renders a textbook-like page to PNG so the OCR path can be tested with a real image.
Usage: python3 scripts/make-test-page.py tests/fixtures/textbook-page.png"""
import random
import sys
import textwrap
from PIL import Image, ImageDraw, ImageFilter, ImageFont

random.seed(7)
W, H = 1240, 1650
page = Image.new('RGB', (W, H), (246, 241, 228))
draw = ImageDraw.Draw(page)
serif = '/usr/share/fonts/truetype/sand-box/google/Noto Serif/NotoSerif-VariableFont_wdth,wght.ttf'
body = ImageFont.truetype(serif, 34)
head = ImageFont.truetype(serif, 52)
small = ImageFont.truetype(serif, 26)

draw.text((90, 70), 'Chapter 6  |  Science  |  Class 7', font=small, fill=(90, 80, 70))
draw.text((90, 150), 'The Human Heart', font=head, fill=(25, 25, 25))
paragraphs = [
    'The heart is a muscular organ about the size of your fist. It lies in the chest, slightly towards the left side. '
    'The heart pumps blood to every part of the body.',
    'The heart has four chambers. The two upper chambers are called atria. The two lower chambers are called ventricles. '
    'Blood that is rich in oxygen is carried away from the heart by arteries. Veins bring blood back to the heart.',
    'A doctor listens to the heartbeat with an instrument called a stethoscope. A healthy adult heart beats about 72 times '
    'in a minute. Regular exercise keeps the heart strong.',
]
y = 260
for paragraph in paragraphs:
    for line in textwrap.wrap(paragraph, width=58):
        draw.text((90, y), line, font=body, fill=(30, 30, 30))
        y += 52
    y += 30
draw.text((90, H - 110), '78', font=small, fill=(90, 80, 70))

# Make it look like a phone photo: slight tilt, blur, uneven light and noise.
page = page.rotate(1.2, resample=Image.BICUBIC, expand=True, fillcolor=(120, 110, 95))
shade = Image.linear_gradient('L').resize(page.size).point(lambda v: 200 + v // 5)
page = Image.composite(page, Image.new('RGB', page.size, (205, 195, 175)), shade)
page = page.filter(ImageFilter.GaussianBlur(0.8))
pixels = page.load()
for _ in range(25000):
    x, yy = random.randrange(page.width), random.randrange(page.height)
    r, g, b = pixels[x, yy]
    d = random.randint(-30, 30)
    pixels[x, yy] = (max(0, min(255, r + d)), max(0, min(255, g + d)), max(0, min(255, b + d)))
page.save(sys.argv[1] if len(sys.argv) > 1 else 'textbook-page.png')
