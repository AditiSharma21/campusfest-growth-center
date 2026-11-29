# Usage: NAME="Your Name" python3 render.py   -> RISA_Growth_APM_Slides.pdf
import os
from playwright.sync_api import sync_playwright
name = os.environ.get('NAME', 'Aditi Sharma')
html = open('slides.html', encoding='utf-8').read().replace('__NAME__', name)
open('_render.html', 'w', encoding='utf-8').write(html)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1280, 'height': 720})
    pg.goto('file://' + os.path.abspath('_render.html')); pg.wait_for_timeout(300)
    pg.pdf(path='RISA_Growth_APM_Slides.pdf', width='1280px', height='720px', print_background=True)
    for i in range(3):
        pg.screenshot(path=f'slide{i+1}.png', clip={'x': 0, 'y': i * 720, 'width': 1280, 'height': 720}, full_page=True)
    b.close()
print('ok', name)
