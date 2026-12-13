#!/usr/bin/env python3
"""Turn the ChatGPT art from docs/art-requests.md into game-ready files.

    python3 -I tools/import-art.py <folder with the card-named files>

Each file is looked up by its card name (dash-ground.webp, giri.webp ...).
Missing files are listed and skipped, so the script can be run again when
more art arrives. For each file it:

  * trims the empty transparent margin,
  * for strips that repeat sideways (or up and down), finds the pair of
    columns (rows) that match best and cuts there, then cross-fades a few
    pixels across the join, so the tile repeats with no visible seam,
  * shrinks to the size the game draws it at (x2 for sharp phones),
  * writes WebP (JPEG for the Dino Dash sky) into assets/.

Needs Pillow and numpy.
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# card name -> (output path, kind, size)
#   kind: 'sprite'  trimmed, fitted into size=(max w, max h)
#         'hstrip'  repeats sideways; size = output height
#         'vstrip'  repeats top to bottom; size = output width
#         'paint'   opaque painting; size = output height
WORD_CARDS = ("""sun map dog fan leg bug pig top net web cat bus hop bed can mud jet fox pen bag hat bat mat man pan wig dig big van kit yak jam
wet him log bud zip run pet red ten hen tap rat sit cup pot win hot bit mop nut pin lip fix box crab flag frog ship chip fish duck nest
hand gift pond shop shed bath chin stamp stump cake lake gate kite bike rose bone nose rain boat coat goat road moon seed leaf feet""").split()

JOBS = {
    # Runner assets preserve the legacy box and content footprint.
    'dino-minion.webp': ('assets/sprites/dino-minion.webp', 'matchframe', ((427, 640), (37, 126, 390, 572))),
    'spiny-dino.webp': ('assets/sprites/spiny-dino.webp', 'matchframe', ((512, 512), (0, 31, 483, 450))),
    'shell-dino.webp': ('assets/sprites/shell-dino.webp', 'matchframe', ((512, 512), (18, 104, 478, 468))),
    'shell-dino-shell.webp': ('assets/sprites/shell-dino-shell.webp', 'matchframe', ((512, 512), (54, 79, 458, 424))),
    'flying-enemy.webp': ('assets/sprites/flying-enemy.webp', 'matchframe', ((640, 427), (25, 7, 630, 404))),
    'bomb-minion.webp': ('assets/sprites/bomb-minion.webp', 'matchframe', ((512, 512), (65, 4, 497, 452))),
    # Matched chibi boss sets, ready for the 768px rendering ceiling.
    'trex.webp': ('assets/dinosaurs/trex.webp', 'sprite', (768, 768)),
    'trex-attack.webp': ('assets/dinosaurs/trex-attack.webp', 'sprite', (768, 768)),
    'trex-hurt.webp': ('assets/dinosaurs/trex-hurt.webp', 'sprite', (768, 768)),
    'velociraptor.webp': ('assets/dinosaurs/velociraptor.webp', 'sprite', (768, 768)),
    'velociraptor-attack.webp': ('assets/dinosaurs/velociraptor-attack.webp', 'sprite', (768, 768)),
    'velociraptor-hurt.webp': ('assets/dinosaurs/velociraptor-hurt.webp', 'sprite', (768, 768)),
    'brachiosaurus.webp': ('assets/dinosaurs/brachiosaurus.webp', 'sprite', (768, 768)),
    'brachiosaurus-attack.webp': ('assets/dinosaurs/brachiosaurus-attack.webp', 'sprite', (768, 768)),
    'brachiosaurus-hurt.webp': ('assets/dinosaurs/brachiosaurus-hurt.webp', 'sprite', (768, 768)),
    'ankylosaurus.webp': ('assets/dinosaurs/ankylosaurus.webp', 'sprite', (768, 768)),
    'ankylosaurus-attack.webp': ('assets/dinosaurs/ankylosaurus-attack.webp', 'sprite', (768, 768)),
    'ankylosaurus-hurt.webp': ('assets/dinosaurs/ankylosaurus-hurt.webp', 'sprite', (768, 768)),
    'spinosaurus.webp': ('assets/dinosaurs/spinosaurus.webp', 'sprite', (768, 768)),
    'spinosaurus-attack.webp': ('assets/dinosaurs/spinosaurus-attack.webp', 'sprite', (768, 768)),
    'spinosaurus-hurt.webp': ('assets/dinosaurs/spinosaurus-hurt.webp', 'sprite', (768, 768)),
    'dilophosaurus.webp': ('assets/dinosaurs/dilophosaurus.webp', 'sprite', (768, 768)),
    'dilophosaurus-attack.webp': ('assets/dinosaurs/dilophosaurus-attack.webp', 'sprite', (768, 768)),
    'dilophosaurus-hurt.webp': ('assets/dinosaurs/dilophosaurus-hurt.webp', 'sprite', (768, 768)),
    **{f'{word}.webp': (f'assets/words/{word}.webp', 'wordcard', (256, 256)) for word in WORD_CARDS},
    # Dino Dash
    'dash-sound-lantern.webp': ('assets/dash/dash-sound-lantern.webp', 'sprite', (128, 192)),
    'dash-riku-ptero-1.webp': ('assets/dash/dash-riku-ptero-1.webp', 'dashframe', (320, 320)),
    'dash-riku-ptero-2.webp': ('assets/dash/dash-riku-ptero-2.webp', 'dashframe', (320, 320)),
    'velociraptor-flap.webp': ('assets/dash/velociraptor-flap.webp', 'dashframe', (320, 320)),
    'stegosaurus-flap.webp': ('assets/dash/stegosaurus-flap.webp', 'dashframe', (320, 320)),
    'triceratops-flap.webp': ('assets/dash/triceratops-flap.webp', 'dashframe', (320, 320)),
    'trex-flap.webp': ('assets/dash/trex-flap.webp', 'dashframe', (320, 320)),
    'dash-bamboo-body.webp': ('assets/dash/dash-bamboo-body.webp', 'vstrip', 128),
    'dash-bamboo-cap.webp':  ('assets/dash/dash-bamboo-cap.webp', 'sprite', (160, 160)),
    'dash-bamboo-bar.webp':  ('assets/dash/dash-bamboo-bar.webp', 'bar', 96),
    'dash-bg.jpg':           ('assets/dash/dash-bg.jpg', 'sky', 1080),
    'dash-ground.webp':      ('assets/dash/dash-ground.webp', 'hstrip', 256),
    'dash-clouds.webp':      ('assets/dash/dash-cloud-{n}.webp', 'clouds', 320),
    # Platforms and ground
    'platform-bamboo.webp':  ('assets/scenery/platform-bamboo.webp', 'hstrip', 96),
    'platform-stone.webp':   ('assets/scenery/platform-stone.webp', 'hstrip', 96),
    'platform-cracked.webp': ('assets/scenery/platform-cracked.webp', 'hstrip', 96),
    **{f'ground-w{w}.webp': (f'assets/scenery/ground-w{w}.webp', 'hstrip', 320) for w in range(1, 7)},
    'water-strip.webp':      ('assets/scenery/water-strip.webp', 'hstrip', 320),
    'lava-strip.webp':       ('assets/scenery/lava-strip.webp', 'hstrip', 320),
    # Objects
    'gate-sign.webp': ('assets/scenery/gate-sign.webp', 'sprite', (240, 160)),
    'secret-scroll.webp': ('assets/items/secret-scroll.webp', 'sprite', (96, 96)),
    'endless-spikes.webp': ('assets/scenery/endless-spikes.webp', 'hstrip', 92),
    'endless-gate.webp': ('assets/scenery/endless-gate.webp', 'sprite', (240, 240)),
    'question-block.webp':      ('assets/scenery/question-block.webp', 'sprite', (192, 192)),
    'question-block-used.webp': ('assets/scenery/question-block-used.webp', 'sprite', (192, 192)),
    'goal-banner.webp':      ('assets/scenery/goal-banner.webp', 'sprite', (384, 384)),
    'torii-gate.webp':       ('assets/scenery/torii-gate.webp', 'sprite', (480, 480)),
    'raft.webp':             ('assets/scenery/raft.webp', 'sprite', (768, 768)),
    'bamboo-wall.webp':      ('assets/scenery/bamboo-wall.webp', 'sprite', (512, 512)),
    'bamboo-fallen.webp':    ('assets/scenery/bamboo-fallen.webp', 'fallen', (768, 768)),
    'riceball-step.webp':    ('assets/scenery/riceball-step.webp', 'sprite', (256, 256)),
    'dojo-wall.webp':        ('assets/scenery/dojo-wall.webp', 'paint', 400),
    # Giri
    'giri.webp':             ('assets/sprites/giri.webp', 'sprite', (400, 400)),
}


def alpha_of(im):
    return np.asarray(im.getchannel('A'), dtype=np.float32) if im.mode == 'RGBA' else None


def trim(im, thresh=12):
    a = alpha_of(im)
    if a is None:
        return im
    ys, xs = np.where(a > thresh)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def trim_rows(im, thresh=12):
    """Trim top and bottom only (a strip keeps its full width)."""
    a = alpha_of(im)
    rows = np.where((a > thresh).sum(axis=1) > a.shape[1] * 0.01)[0]
    return im.crop((0, rows.min(), im.width, rows.max() + 1))


def seamless_x(im, fade=24):
    """Cut the strip where its two ends match best, then blend the join."""
    arr = np.asarray(im.convert('RGBA'), dtype=np.float32)
    h, w, _ = arr.shape
    # premultiply so transparent pixels compare as empty, whatever their RGB
    pm = arr[..., :3] * (arr[..., 3:] / 255.0)
    feat = np.concatenate([pm, arr[..., 3:]], axis=2)
    small = feat[::4, :, :]
    lo = np.arange(int(w * 0.03), int(w * 0.30))
    hi = np.arange(int(w * 0.70), int(w * 0.97))
    win = 6
    best, cut = None, (lo[0], hi[-1])
    cols_hi = {x: small[:, x:x + win] for x in hi}
    for x1 in lo:
        a = small[:, x1:x1 + win]
        for x2 in hi:
            d = np.abs(a - cols_hi[x2]).mean()
            # prefer longer tiles a little: more variety per repeat
            d += (w - (x2 - x1)) * 0.002
            if best is None or d < best:
                best, cut = d, (x1, x2)
    x1, x2 = cut
    tile = arr[:, x1:x2].copy()
    # cross-fade: the first `fade` columns blend into what follows x2
    fade = min(fade, w - x2, x1)
    if fade > 0:
        t = (np.arange(fade, dtype=np.float32) / fade)[None, :, None]
        after = arr[:, x2:x2 + fade]
        tile[:, :fade] = tile[:, :fade] * t + after * (1 - t)
    return Image.fromarray(np.clip(tile, 0, 255).astype(np.uint8), 'RGBA'), best


def seamless_y(im, fade=24):
    out, best = seamless_x(im.transpose(Image.Transpose.ROTATE_90), fade)
    return out.transpose(Image.Transpose.ROTATE_270), best


def fit(im, box):
    w, h = im.size
    k = min(box[0] / w, box[1] / h, 1.0)
    return im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.Resampling.LANCZOS)


def by_height(im, h):
    return im.resize((max(1, round(im.width * h / im.height)), h), Image.Resampling.LANCZOS)


def by_width(im, w):
    return im.resize((w, max(1, round(im.height * w / im.width))), Image.Resampling.LANCZOS)


def save(im, rel, note=''):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if rel.endswith('.jpg'):
        im.convert('RGB').save(path, quality=80, optimize=True, progressive=True)
    else:
        im.save(path, 'WEBP', quality=82, method=6)
    print(f'  {rel:44s} {im.width}x{im.height}  {os.path.getsize(path) // 1024} KB {note}')


def split_clouds(im, gap=6):
    """The clouds card has three clouds side by side: cut them apart."""
    a = alpha_of(im)
    filled = (a > 12).any(axis=0)
    runs, x = [], 0
    while x < len(filled):
        if filled[x]:
            s = x
            while x < len(filled) and (filled[x] or filled[x:x + gap].any()):
                x += 1
            runs.append((s, x))
        x += 1
    return [trim(im.crop((s, 0, e, im.height))) for s, e in runs if e - s > 40]


def main(src):
    present, missing = [], []
    for name, (out, kind, size) in JOBS.items():
        p = os.path.join(src, name)
        if not os.path.exists(p):
            missing.append(name)
            continue
        present.append(name)
        im = Image.open(p)
        im = im.convert('RGBA') if 'A' in im.getbands() else im.convert('RGB')
        if kind == 'sprite':
            save(fit(trim(im), size), out)
        elif kind == 'matchframe':
            frame, box = size
            left, top, right, bottom = box
            art = trim(im.convert('RGBA'))
            art.thumbnail((right - left, bottom - top), Image.Resampling.LANCZOS)
            card = Image.new('RGBA', frame)
            card.paste(art, (left + (right - left - art.width) // 2, bottom - art.height))
            save(card, out)
        elif kind == 'wordcard':
            art = trim(im.convert('RGBA'))
            art.thumbnail((232, 232), Image.Resampling.LANCZOS)
            card = Image.new('RGBA', size)
            card.paste(art, ((size[0] - art.width) // 2, (size[1] - art.height) // 2))
            save(card, out)
        elif kind == 'dashframe':
            art = fit(trim(im), (296, 296))
            card = Image.new('RGBA', size)
            card.paste(art, ((size[0] - art.width) // 2, (size[1] - art.height) // 2))
            save(card, out)
        elif kind == 'fallen':
            # the cut end goes to the left: that end was the stump
            save(fit(trim(im), size).transpose(Image.Transpose.FLIP_LEFT_RIGHT), out)
        elif kind == 'hstrip':
            tile, d = seamless_x(trim_rows(im))
            save(by_height(tile, size), out, f'(seam diff {d:.1f})')
        elif kind == 'vstrip':
            body = trim(im)
            # keep the stalk's full width; cut top and bottom where they match
            tile, d = seamless_y(body)
            save(by_width(tile, size), out, f'(seam diff {d:.1f})')
        elif kind == 'bar':
            # the bar stands upright in the gap, so turn it once here
            save(by_width(trim(im).transpose(Image.Transpose.ROTATE_90), size), out)
        elif kind == 'sky':
            save(by_height(im, size), out)
        elif kind == 'paint':
            save(by_height(im, size), out)
        elif kind == 'clouds':
            for n, c in enumerate(split_clouds(trim(im)), 1):
                save(fit(c, (size, size)), out.format(n=n))
    print(f'\n{len(present)} found, {len(missing)} missing')
    for m in missing:
        print('  missing:', m)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
