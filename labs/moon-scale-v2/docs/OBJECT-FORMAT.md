# Object file format

One JSON file per object. `engine/object-format.mjs` is the authority, and `prompt/object-prompt.txt` explains the format to a visitor's AI. If you change one, change the other and run the tests.

| Field | Meaning |
|---|---|
| `format`, `version` | Always `"moon-scale-object"` and `1` |
| `id`, `name`, `subtitle` | `name` is required |
| `color` | Six-digit hex. Used for the outline on the Moon and the label. |
| `kind` | `"area"` (places) or `"structure"` (things that stand up) |
| `zoomable` | `true`: goes on the Moon and in the zoom. `false`: Moon only. If it's missing, objects up to 100 km count as zoomable. Over 300 km is always Moon only. |
| `size_m` | `width`, `depth`, `height` in metres. Height is 0 for an area. |
| `published_area_km2` | Official area, or `null` |
| `top` | Shapes from above. Required. |
| `side` | Shapes from the ground. Required for a structure. |
| `sources` | List of `{ title, url }` |
| `accuracy_note` | What is approximate |
| `zoom_anchor_y_m` | Optional. Where the row of smaller objects meets this object's right edge. Only used by New York City. |

Shapes: `geo_polygon` (top view only, longitude/latitude), `polygon`, `rect`, `ellipse`, `star`, `line`. `min_px_per_m` hides fine detail until the view is close enough.

Limits: 400 KB, 600 shapes, 20,000 points, 1 cm to 3,000 km.

`readObject` centers each view, turns longitude/latitude into metres with area kept true, drops unknown fields and returns warnings when the drawing and the stated size disagree by more than 5%. The drawing is what gets shown, so show those warnings to the visitor.

## Built-in objects

Put a file in `objects/` and run `node build.mjs`. It checks every file and packs them into `library.json`, which is what the page loads. The new object shows up in the Full range list by itself. It starts hidden in the default scene unless `scene-default.json` lists its id under `show`.

Ids must be unique, and can't start with `my-`. That is kept for objects visitors make.

## What is saved in the browser

`localStorage` key `moon-scale-2`: the scene on screen, which objects the visitor switched in the default scene (`changed`), the ids in My scene (`mine`) and which of those are hidden (`hidden`), which starting objects My scene has already had (`given`), the amount for Your Debt (`debt`), and the visitor's own objects in full (`objects`). Everything is checked when it is read back. Damaged entries are skipped.
