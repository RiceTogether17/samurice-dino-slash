# Art requests (December 2026)

An audit of every graphic in the game. All image files the code asks for exist,
and all are used. These are the things the game still draws with plain shapes
(rectangles, circles), or that use art at the wrong shape. Screenshots of each
problem are in `docs/screenshots/`.

Every item below needs a small code change to draw the new image. Send the
files back and I'll wire them in.

## Status (11 December 2026)

**In the game (20):**
- Dino Dash:
  - `dash-bamboo-body`
  - `dash-bamboo-bar`
  - `dash-bg`
  - `dash-ground`
  - `dash-clouds`
- Platforms, ground, water and lava:
  - `platform-bamboo`
  - `platform-stone` (the second version)
  - `platform-cracked`
  - `ground-w1`
  - `water-strip`
  - `lava-strip`
- Objects and Giri:
  - `question-block`
  - `question-block-used`
  - `goal-banner`
  - `torii-gate`
  - `bamboo-wall`
  - `bamboo-fallen`
  - `riceball-step`
  - `dojo-wall`
  - `giri`

**Still missing (7):**
- `dash-bamboo-cap` (#2)
- `ground-w2` to `ground-w6` (#10, five files)
- `raft` (#17)

The game works without them: those places keep the drawn version, and moving platforms use the bamboo platform for now.

**To add art later:** put the files, with their card names, in one folder, and run:

    python3 -I tools/import-art.py <folder>

It trims each file, makes the strips repeat cleanly, shrinks it and writes it into `assets/`. `raft` then needs one line in the game's load list (`SLASH_SPRITES` in `js/slashGame.js`); the drawing code is ready. `dash-bamboo-cap` needs a small drawing change in `js/game.js` (`Obstacle._drawStalk`).

## How to ask ChatGPT

1. **Attach two style references to every request:**
   `assets/sprites/riku-idle.webp` and `assets/dinosaurs/velociraptor.webp`.
   Then the new art matches the existing chibi style.
2. **Start every prompt with this style line:**

   > Match the style of the attached images exactly: cute chibi cartoon game
   > art for young children, thick dark-brown outline, soft cel shading,
   > bright warm colours. No text, no letters, no watermark.

3. **Ask for a transparent background** wherever the item says "transparent".
4. **For anything marked "repeats sideways",** say: "It must tile seamlessly
   left to right: the left edge must continue the right edge." ChatGPT is often
   slightly off at the seam. That's fine, I can fix seams.
5. **Generate at the size given.** ChatGPT offers 1024×1024, 1536×1024 (wide)
   and 1024×1536 (tall). I'll shrink and crop to what the game needs.

---

## Priority 1: Dino Dash (the whole mode is unthemed)

Dino Dash uses the dinosaur art for the player and nothing else. The pipes are
Flappy-style green or purple tubes, and the hills, clouds and ground are plain
circles and stripes. Nothing says Samurice.
See `docs/screenshots/dash-phone-bar.png`.

| # | File | Generate at | Background | Prompt (after the style line) |
|---|---|---|---|---|
| 1 | `dash-bamboo-body.webp` | 1024×1536 | transparent | A single thick green bamboo stalk, standing straight up and filling the frame top to bottom, about one third of the frame wide, centred. Segments with rings every so often. **It must tile seamlessly top to bottom.** |
| 2 | `dash-bamboo-cap.webp` | 1024×1024 | transparent | The cut end of a thick green bamboo stalk, seen from the side: a diagonal sword cut with a pale inner rim, a short section of stalk below it. Same width as a stalk one third of the frame wide. |
| 3 | `dash-bamboo-bar.webp` | 1536×1024 | transparent | One horizontal green bamboo pole lying flat across the full width of the frame, about one sixth of the frame tall, with two rope bindings. |
| 4 | `dash-bg.jpg` | 1024×1536 | painted, not transparent | A tall portrait background: soft blue morning sky at the top, distant misty mountains, then green rice terraces with a small Japanese pagoda in the middle distance. Keep the centre calm and uncluttered (the player flies there). Nothing in the bottom eighth (the ground goes there). |
| 5 | `dash-ground.webp` | 1536×1024 | transparent | A horizontal strip of ground in the bottom third of the frame: a grassy top edge with small tufts over dark earth, with a few rice stalks. **Repeats sideways.** |
| 6 | `dash-clouds.webp` | 1536×1024 | transparent | Three separate soft, puffy cartoon clouds of different sizes, spaced apart in a row. |

## Priority 2: Main game, platforms and ground (every stage)

Platforms are drawn from `tile-rice` and `tile-dojo`. Those are **tall**
images (the dojo one is three planks stacked), squashed into a long, thin
strip, so platforms look like dashed lines (`docs/screenshots/dojo-4-walkway.png`
and `dojo-7-giri-step.png`). The ground is a flat colour band, and water
is a flat blue block.

| # | File | Generate at | Background | Prompt |
|---|---|---|---|---|
| 7 | `platform-bamboo.webp` | 1536×1024 | transparent | A floating platform made of green bamboo poles lashed side by side with rope, seen from the side, filling the frame width and about one fifth of its height, centred. **Repeats sideways.** |
| 8 | `platform-stone.webp` | 1536×1024 | transparent | A floating platform of old carved temple stone blocks with a little moss, seen from the side, filling the frame width and about one fifth of its height. **Repeats sideways.** |
| 9 | `platform-cracked.webp` | 1536×1024 | transparent | The same bamboo platform as before (attach #7), but cracked and splintering, about to break. |
| 10 | `ground-w1.webp` … `ground-w6.webp` (6 files) | 1536×1024 each | transparent | A horizontal ground strip filling the bottom third of the frame, with a grassy top edge. **Repeats sideways.** One per world: **1** rice-paddy earth with a grass edge; **2** dark forest soil with moss and bamboo shoots; **3** a path with fallen cherry-blossom petals; **4** worn temple flagstones with moss; **5** mountain terrace earth and pebbles; **6** dark volcanic rock with glowing cracks. |
| 11 | `water-strip.webp` | 1536×1024 | transparent | A horizontal band of clear blue river water filling the bottom half of the frame, small cartoon ripples and highlights on the surface. **Repeats sideways.** |
| 12 | `lava-strip.webp` | 1536×1024 | transparent | Same as the water, but bubbling orange lava with a glowing surface. **Repeats sideways.** (World 6's pits.) |

## Priority 3: Main game objects drawn as shapes

| # | File | Generate at | Background | Prompt |
|---|---|---|---|---|
| 13 | `question-block.webp` | 1024×1024 | transparent | A chunky square wooden treasure block with a golden question mark carved on the front, slightly glowing, filling most of the frame. |
| 14 | `question-block-used.webp` | 1024×1024 | transparent | The same block (attach #13), now plain and empty with no question mark, slightly darker. |
| 15 | `goal-banner.webp` | 1024×1536 | transparent | A tall samurai war banner (nobori) on a bamboo pole at the end of a level: a long vertical cloth with a simple rice-ball emblem, waving. |
| 16 | `torii-gate.webp` | 1536×1024 | transparent | A red Japanese torii gate, front view, filling the frame. (Used where the guardian blocks the dojo.) |
| 17 | `raft.webp` | 1536×1024 | transparent | A small raft of bamboo poles tied with rope, side view, filling the frame width, sitting low. (Moving platforms.) |
| 18 | `bamboo-wall.webp` | 1024×1536 | transparent | A tight cluster of four or five tall green bamboo stalks side by side, filling the frame height, about a third of the frame wide. (The wall Riku slashes.) |
| 19 | `bamboo-fallen.webp` | 1536×1024 | transparent | One thick green bamboo stalk lying horizontally across the full frame width, with a fresh diagonal cut at one end. (The bamboo that topples into a bridge.) |
| 20 | `riceball-step.webp` | 1024×1024 | transparent | A big, friendly onigiri rice ball with a nori strip, flattened slightly like a stepping stone. (Giri's help step.) |
| 21 | `dojo-wall.webp` | 1536×1024 | painted | The inside wall of a small secret dojo: wooden beams, paper screens, a hanging scroll. **Repeats sideways.** |

## Priority 4: Giri

| # | File | Notes |
|---|---|---|
| 22 | `giri.webp` | **Use your existing Giri design. Don't let ChatGPT invent one.** Attach your Giri reference image (from the Riku & Giri Quest books). Ask for Giri standing, friendly, pointing forward, transparent background, generated at 1024×1536 in the style above. The drawing code is ready, but the image must also be added to the game's load list (a one-line change). |

## Nice to have

- **Endless Run obstacles:** spikes and gates are drawn as triangles and bars.
  A row of bamboo spikes (`endless-spikes.webp`) and a small rice-field gate
  (`endless-gate.webp`) would finish it. Same style, transparent.
- **Dino Dash flap poses:** the four dinosaurs fly in their standing pose.
  A wings- or arms-out "flap" frame for each would read better.

## What doesn't need art

The six world backgrounds, the six battle arenas, all 30 guardians, Riku's
poses, the enemies, power-ups, shop items, checkpoint flag and spring are
all finished art and look right in play.
