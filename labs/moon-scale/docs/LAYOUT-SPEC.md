# Layout spec

Units are layout units: pixels of the original 1920-wide photo. The page is 1920 x 10885. `engine/plan.mjs` has the positions in `LAYOUT`. For any detail not covered here, `render.js` is the authority.

## Colors

| Use | Color |
|---|---|
| Orange: track, boxes, numbers | `#ffb833` |
| Blue: dashed circle | `#8cd9ff` |
| Page background | `#080a0f` |
| Ground in top views | `#333336` |
| Sky / ground in side views | `#030305` / `#5c5c5e` |
| Large object in zoom views | `#adbfdb`, white 0.8 outline |
| Text / softer text | `#ffffff` / `#ebebeb` |

All text is bold, with a soft black outline (5 units, 75% black).

## Photo area (0 to 1280)

- `assets/moon.jpg` at 0,0, size 1920 x 1280.
- Title at (50, 60), size 28: "Biggest to smallest, left to right. All at one true scale."
- Objects on the Moon: fill at 45% opacity for the first two and 70% for the rest, outline in the same color.
- Labels: write the name inside the shape, size 26 to 46, when it fits. Otherwise put it above with a thin white line down to the shape. The original label spots are `SPOTS` in `render.js`. For other objects, stagger the labels upward so they and their lines don't cross.
- Medium and small zoom objects: one orange label at (1745, 690), "STADIUM + FLAG" with "here, too small to see" under it, and a line to the start of the track. Use the two objects' names. Drop "too small to see" if either is wider than 3 units.
- First orange box: `firstBoxOnMoon(plan)`.
- Dashed circle: equal-area circle around the first object's center, width 2, dashes 12 and 8.

## Track and panels

If the visitor hides all the zoom panels, the track, the first box, its beam and "Follow the line" go too, and the math box moves up under the photo.

- The orange line is at x = 1611.48 from the Moon to the finale. It never moves.
- Panels 1 to 40: x 722.3, y 1235 + 218 x (n - 1), size 1170 x 190, white 2-unit border.
- In each panel: next-view box in orange (3.2 wide, black halo), thin orange line from the panel top to the box, then a thick 5-unit line with an arrowhead down to the next panel.
- Beam: orange at 17% opacity, from the box's bottom corners to the next panel's top corners, with thin edges.
- At the turn (view 23 to 24) there is no box. The beam goes straight down at full width.
- Scale bar at bottom left: the largest round length that is under 120 units wide.
- "FOLLOW THE LINE" at (24, 1262), size 30, orange. Under it: "Each box opens into" / "the view below it", size 20.

**Text left of each panel**, right-aligned 24 units from the panel edge:

| Line | y in panel | Size | Example |
|---|---|---|---|
| Number, orange | 46 | 42 | 12 |
| Width | 84 | 30 | 24 km across |
| What you see | 114 | 22 | The city edge; the stadium appears |
| Comparison | 142 | 20 | stadium = 1/86 of the view width |
| Zoom | 169 | 20 | 120x zoom from the photo |

The comparison uses the medium object in top views and the small object in side views. In `top` mode, use the medium object until it is wider than the view, then the small one. Round zoom to two digits.

**What you see.** With the default objects, use the original wording (`originalWords()` in `render.js`). For other objects, pick the first line that is true. L, M and S are the objects' names.

| Views | When | Text |
|---|---|---|
| Top | All of L is in view | All of L |
| Top | M is narrower than 8 units | Closing in on the edge of L |
| Top | M is narrower than 60 units | M appears beside L |
| Top | M is narrower than 200 units | M takes shape |
| Top | Otherwise | All of M; S is a dot |
| Side | First side view | Same scale, now seen from the ground |
| Side | S is narrower than 3 units | S is a speck beside M |
| Side | S is narrower than 12 units | S starts to show |
| Side | Otherwise | Closing in on S |

Check that each line is true for the view it's on. If S is already big when M fills the view, don't call it a dot.

**Labels in panels.** Circle M or S when it is smaller than 14 units, and use a short white line to its name. Name L at its left edge, or at the panel's top left if L runs off that side. Don't let labels cross the orange boxes.

## Finale (view 41)

- x 24, y 9963, size 1872 x 540. The ground is at y 10425. Scale is `plan.finale.pxPerM`.
- Show S as large as it fits, M at the left if it's in view, the view number, width and zoom, and dimension lines for S's height, S's width and the gap between M and S.
- If M is out of view, say how far away it is.

## Math box

- x 24, y 10540, size 1872 x 326.
- Left side: camera to surface 6,545 km / 4,067 mi (NASA closest pass); check from Earth's size, about 6,500 km; Moon 3,474 km wide; full disk 1,850 px; the dashed circle's size; "px = pixels in the original photo".
- Right side: a row for each visible object with its name, real width x height and size in the photo. For an area, height means north to south.

## More than three zoom objects

With four to 24 zoom objects the zoom becomes a chain (`planChain` in `engine/plan.mjs`). Three objects keep everything above unchanged.

- The smallest object's left edge is on the orange line. Each bigger object stands to its left, with a gap of 20% of its longest side. The biggest is the large object on the photo.
- Views look straight down until the biggest object with a side view fits, then from the ground. Flat objects only show from above, so the turn waits for the smallest flat one. The 40 panels are split between above and ground in proportion to the zoom, so every step is about the same.
- Neighbours should be no more than about 5 times apart in size. Over 12 times gives a warning. In the built-in full range, the biggest object in every view takes up at least 35% of it. A test checks this.
- Names go on the biggest objects first and never overlap each other or the orange box.
- Labels on the photo show each object's share of the Moon's whole surface (`moonShare`). The math box has a row per object and grows to fit.
