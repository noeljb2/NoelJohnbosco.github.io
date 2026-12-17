# noeljb2.github.io

Noel Johnbosco's hardware portfolio: flight hardware, test-stand DAQs and embedded systems.

**Live:** https://noeljb2.github.io/

## What's on the page

A quiet, light design: off-white paper, ink type, one copper accent. Newsreader for display, Inter for reading, JetBrains Mono only for real engineering data.

- **Chapter openers.** Each featured board opens with a pinned, scroll-driven scene: the title gives way, the board rises edge-on and turns to face you, comes apart, and hairline callouts name the parts that matter.
- **Airbrakes controller feature.** A sticky, step-by-step story of one system end to end: the board, the bare-metal firmware, the Simulink model and the Python hardware-in-the-loop rig, then the board in 3D and the rocket on the pad.
- **Play it (Labubu Bop It).** The game firmware ported line for line: the real board sits behind the screen in the printed shell, the right ear is the pot (wired down to the board), and you tilt and yell to play. Every ADC, I²C, I²S, UART and SPI transaction lights the parts it uses, with byte-exact DFPlayer frames in a bus log.
- **Live 3D boards.** The CM5 carrier, the Bop It (Labubu edition), the airbrakes controller, the Christmas tree and the liquid-engine ground station are loaded from their real Altium STEP exports. The CM5, airbrakes and Christmas tree surfaces (mask, copper, pads, silkscreen) are rendered from their Gerber X2 files. You can orbit, explode the assembly, X-ray the board, cut a section, measure between parts and toggle the enclosure. Click any part to see its designator, footprint and notes, or search the parts list.
- **Layer viewer.** The Bop It copper, silk, mech and drill layers come from the vector Altium PCB print, with pan, zoom and flip-to-bottom.
- **TSE V4 explorer.** Hotspots on the render, labelled from the board's own silkscreen.
- **Interactive block diagrams** for each board. Hover or tap a block to trace its signal and power paths.
- **DAQ scope.** The static-fire thrust curve, with a cursor readout and running impulse.
- **Not pictured.** Blank fab-drawing plates for NASA Goddard and Hellbender Robotics boards that stay with those programs.
- **Extras:** schematic galleries with a zoomable lightbox, a command palette (<kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> or <kbd>/</kbd>), and deep links to each viewer (`#3d-cm5`, `#3d-bopit`, `#3d-airbrakes`, `#3d-gs`).

The page works on touch devices, keyboard only, and with reduced motion turned on.

## Structure

```
index.html            single page
404.html              GitHub Pages "not found" page; also forwards old /NoelJohnbosco.github.io/ links to the root
NoelJohnbosco.github.io/index.html  redirect from the old project-site address
assets/css/site.css   design system and layout
assets/js/            ES modules, no build step
  main.js             smooth scroll, reveals, nav, work-index preview, feature steps, lazy module loading
  intro.js            pinned, scroll-driven chapter openers
  hero.js             generative PCB drawing behind the hero
  stage.js viewer.js  3D board viewer (UI + three.js scene)
  artwork.js          PCB layer viewer
  diagram.js          block diagrams
  scope.js            thrust plot
  hotspots.js         TSE V4 hotspot explorer
  lightbox.js         image viewer
  palette.js          command palette
  labubu.js           Labubu Bop It simulator (firmware port, LCD emulator, 3D scene)
assets/models/        board GLBs (meshopt-compressed, converted from the STEP files)
assets/boards/       per-board surface textures (4096 px, plus 2048 px for phones) and the Bop It layer artwork
assets/img/           photos, renders and schematic sheets (WebP)
assets/vendor/        three.js r187, GSAP 3 + plugins, Lenis (pre-bundled, minified)
assets/fonts/         Newsreader, Inter, JetBrains Mono (self-hosted woff2)
models/               original STEP files, linked for download
tools/stamp.mjs       version-stamps the CSS and JS URLs in index.html
```

## Run it locally

The modules need an HTTP server rather than `file://`:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080/.

## Before you push

GitHub Pages lets browsers cache CSS and JS for 10 minutes. So that a returning visitor never gets the new page with old scripts, every stylesheet and module URL in `index.html` carries a hash of its file. After changing anything in `assets/css`, `assets/js` or `assets/vendor`, run:

```bash
node tools/stamp.mjs
```

`node tools/stamp.mjs --check` exits with an error if the stamps are out of date.

## Adding or updating a board

1. Export a STEP from Altium. Each component's product name should be its designator.
2. Convert it to a GLB, keeping each component as its own node named by designator, and compress it with meshopt. Put the result in `assets/models/`.
3. Add an entry to `BOARDS` in `assets/js/stage.js`: model path, solder-mask colour, STEP link, and optional per-designator notes.
4. Add a `<div class="stage" data-stage="key">` to `index.html`, or open it as a modal with `openViewer('key')`.
5. For real copper on the model, render the board's Gerbers to top and bottom textures cropped to the board outline (top-view coordinates, so the back is mirrored), and list them under `artwork` in the board's entry.

## Credits

[three.js](https://threejs.org) (MIT) · [GSAP](https://gsap.com) (standard no-charge license) · [Lenis](https://github.com/darkroomengineering/lenis) (MIT) · Newsreader, Inter and JetBrains Mono (SIL OFL 1.1).
