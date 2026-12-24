# Moon scale

Real things drawn on a photo of the Moon at one true scale, with a 41-step zoom. Plain HTML, CSS and JavaScript modules, with no build step.

**Run it:** `python3 -m http.server 8000` in this folder, then open http://localhost:8000. Opening the file directly won't work, because the page loads modules and JSON.

| Path | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The page, the Objects panel, saving and downloads |
| `render.js` | Draws a scene as SVG, and works out the camera for the full-screen zoom |
| `player.js` | The full-screen zoom: thrusters down and up, pause, speed and the zoom lever |
| `engine/` | Scale math, the zoom plan and file checks |
| `objects/` | Bundled objects, and the built-in scenes in `scenes.json`. The first one, `full`, is the default. To bundle another, add its file here and its id to `BUNDLED` in `app.js`. |
| `prompt/object-prompt.txt` | What visitors give their own AI |
| `docs/` | Layout and file format |
| `tests/` | `node --test tests/engine.test.mjs` |
| `make-kit.sh` | Stamps file versions and rebuilds `moon-scale-app.zip`. Run it after any change. |

Object files come from strangers. Everything goes through `readObject`, and their text is only ever set with `textContent`. Credits are in `ATTRIBUTION.md`.
