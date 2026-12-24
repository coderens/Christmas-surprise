# Christmas surprise

An interactive Christmas card built with HTML, CSS and JavaScript. The tree and presents use Canvas 2D. The bouquet and heart use WebGL with a Canvas 2D fallback.

## Preview the card

From the repository root, run `python -m http.server 8000` and open [localhost:8000](http://localhost:8000/). On Windows you can use `py -m http.server 8000`. The browser loads ES modules over HTTP. There are no build steps or package dependencies.

## Where to edit

| Change | File |
| --- | --- |
| Greeting, letter paragraphs and signature | [index.html](index.html) — look for `id="note"` |
| Layout, mobile sizing, controls and colors | [styles/card.css](styles/card.css) |
| Letter typography and responsive dialog | [styles/letter.css](styles/letter.css) |
| Gift order, wrapping colors and navigation | [scripts/app.js](scripts/app.js) |
| Tree, snow and rotating presents | [tree.js](scripts/tree.js) and [presents.js](scripts/presents.js) |
| Unwrapping, confetti and teddy bear | [opening.js](scripts/opening.js) |
| Envelope, letter reveal and replay | [letter.js](scripts/letter.js) |
| Tulip and heart geometry | [models.js](scripts/particles/models.js) |
| Drawing, shaders, rotation and zoom | [renderer.js](scripts/particles/renderer.js) and [shaders.js](scripts/particles/shaders.js) |
| Shared animation math | [math.js](scripts/math.js) |
| Playback and volume | [music.js](scripts/music.js) and the audio sources in [index.html](index.html) |

The music controls on the tree and in the letter share one audio element. The browser tries the M4A first and can fall back to the existing MP3 in `Music/`. If autoplay is blocked, tap the music button.

## Check an edit

- Open each present, then return to the tree. Press Escape during an opening to cancel it.
- Drag the bouquet and test scroll or pinch zoom.
- Check that the letter scrolls to the signature on a phone and that **Read now** and **Replay** work.
- Enable reduced motion and check that all three gifts remain accessible.

GitHub Pages serves the repository root. Keep asset paths relative to the page or importing module so the card works under the repository URL.
