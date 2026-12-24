# Object file format

One JSON file per object. `engine/object-format.mjs` is the authority, and `prompt/object-prompt.txt` explains the format to a visitor's AI. If you change one, change the other and run the tests.

| Field | Meaning |
|---|---|
| `format`, `version` | Always `"moon-scale-object"` and `1` |
| `id`, `name`, `subtitle` | `name` is required |
| `color` | Six-digit hex. Used for the outline on the Moon and the label. |
| `kind` | `"area"` (places) or `"structure"` (things that stand up) |
| `size_m` | `width`, `depth`, `height` in metres. Height is 0 for an area. |
| `published_area_km2` | Official area, or `null` |
| `top` | Shapes from above. Required. |
| `side` | Shapes from the ground. Required for a structure. |
| `sources` | List of `{ title, url }` |
| `accuracy_note` | What is approximate |
| `zoom_anchor_y_m` | Optional. Where the medium object sits along the large object's right edge. Only used by New York City. |

Shapes: `geo_polygon` (top view only, longitude/latitude), `polygon`, `rect`, `ellipse`, `star`, `line`. `min_px_per_m` hides fine detail until the view is close enough.

Limits: 400 KB, 600 shapes, 20,000 points, 1 cm to 2,600 km.

`readObject` centers each view, turns longitude/latitude into metres with area kept true, drops unknown fields and returns warnings when the drawing and the stated size disagree by more than 5%. The drawing is what gets shown, so show those warnings to the visitor.

## Scene file

`objects/scene-default.json` lists object ids. `hidden` lists the ids of hidden objects, in the order they were hidden. When a visitor saves a scene, put the full objects in an `objects` list too, so the file works on its own. Run each one through `readObject` when loading.
