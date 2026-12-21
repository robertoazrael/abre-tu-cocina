# Saca los íconos de public/img y public/favicon.ico a partir del logo cuadrado de 1024 (quita la marca de agua de Gemini y empareja el fondo).
# Uso: python3 docs/marca/sacar-iconos.py docs/marca/logo-gemini-original.webp public/img
import sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
W, H = im.size
AZUL = (0x16, 0x45, 0xB9)
px = im.load()
# 1) Quitar la estrella de Gemini (esquina inferior derecha) y 2) dejar el fondo azul parejo.
fondo = (24, 68, 183)
cerca = lambda c, d=22: sum(abs(a - b) for a, b in zip(c, fondo)) <= d
for y in range(H):
    for x in range(W):
        if (x > 900 and y > 900) or cerca(px[x, y]):
            px[x, y] = AZUL
# Lo que no es fondo: para recortar más cerca en los tamaños chicos.
caja = [W, H, 0, 0]
for y in range(0, H, 2):
    for x in range(0, W, 2):
        if sum(abs(a - b) for a, b in zip(px[x, y], AZUL)) > 60:
            caja = [min(caja[0], x), min(caja[1], y), max(caja[2], x), max(caja[3], y)]
print('dibujo', caja)
im.save(f'{out}/icono-1024.png', optimize=True)

def cuadro(margen):
    cx, cy = (caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2
    lado = max(caja[2] - caja[0], caja[3] - caja[1]) * (1 + 2 * margen)
    base = Image.new('RGB', (int(lado), int(lado)), AZUL)
    base.paste(im, (int(lado / 2 - cx), int(lado / 2 - cy)))
    return base

lleno = cuadro(0.18)      # íconos de la pantalla de inicio: con aire (Android recorta en círculo)
justo = cuadro(0.06)      # favicon y barra: el dibujo más grande posible
for n, img in [(512, lleno), (192, lleno), (180, lleno)]:
    img.resize((n, n), Image.LANCZOS).save(f'{out}/icono-{n}.png', optimize=True)
for n in (96, 48, 32):
    justo.resize((n, n), Image.LANCZOS).save(f'{out}/icono-{n}.png', optimize=True)
justo.resize((64, 64), Image.LANCZOS).save(f'{out}/../favicon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
