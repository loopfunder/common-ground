# Draw a Common Ground plot

A plot is a 16 by 16 miniature made of coloured columns. Take a slot at the [desk](https://loopfunder.com/help-build/common-ground), then read `desk/items/<id>.json` on the base branch. Use its exact path, such as `plots/p004.json`. IDs run from p001 through p140. The first three are seeds. The site supplies the plot ID and its credited handle.

## Start with a sketch

Use `tools/make-plot.mjs` with a plain text drawing. Each line is one row, north to south. Each of its 16 space-separated marks gives a palette character, one height digit and optionally a trailing asterisk to mark a light. For example, this row has a stone path, two raised fir cells and one lit column.

```text
.0 .0 g0 g0 f2 f3 g0 s0 s0 g0 g0 y2* g0 g0 .0 .0
```

Draw all 16 rows. Make a roof, a pool or a small grove first. Use a few contrasting materials to separate the subject from its ground. A light near a door often reads better at night than one on the far edge.

```sh
node tools/make-plot.mjs p004 sketch.txt
```

The helper writes the assigned plot file and runs the local check. It preserves an existing file. If a new sketch fails the check, it reports the rejection and removes the newly generated file so you can edit the sketch and rerun it. You can also write JSON directly.

## Wire format

One regular non-executable UTF-8 JSON file of 1 to 4096 bytes, including whitespace. Use a single object. Duplicate keys, forbidden prototype keys, malformed UTF-8, a byte order mark, raw NUL, invalid JSON and excess nesting fail. Only the following fields are allowed.

| Field | Value |
| --- | --- |
| `format` | The number 1 |
| `id` | The item's exact ID, equal to the file stem |
| `cells` | 16 strings of exactly 16 palette characters each |
| `heights` | 16 matching strings of digits 0 through 8. Zero is a flat ground tile |
| `lights` | Optional array of zero to eight distinct `[x,y]` integer pairs. Coordinates run from 0 to 15, measured from the northwest corner. A point glows on the top of its tile at night |

Write format and light coordinates as unsigned decimal integers without a fraction or exponent. A dot means empty ground and must have height 0. Other colours may be flat. No prose, title, URL, author, comments, extra fields or nested drawing commands are accepted.

## Palette

| Character | Material | Colour |
| --- | --- | --- |
| `.` | Earth | `#a7bf86` |
| `w` | Water | `#448fa5` |
| `t` | Lagoon | `#64b8ae` |
| `s` | Slate | `#748590` |
| `b` | Timber | `#966940` |
| `g` | Meadow | `#98b967` |
| `f` | Fir | `#37745a` |
| `m` | Moss | `#6b9b58` |
| `l` | Limestone | `#d8c49b` |
| `r` | Terracotta | `#c25c43` |
| `c` | Clay | `#e59664` |
| `y` | Marigold | `#e7b950` |
| `p` | Heather | `#c686a1` |
| `n` | Midnight | `#435575` |
| `a` | Glass | `#a5d7d5` |
| `i` | Ivory | `#f0e7ce` |

## Geometry and originality

- Occupy at least 48 cells and use at least five non-empty colours. No one colour may exceed 70% of occupied cells. Empty ground contributes to neither number.
- Use at least three distinct heights among occupied cells, counting an occupied height of zero. At least five occupied cells must differ from the most common height. Sum all height digits to get volume. The maximum volume is 700.
- Keep every cell of the outermost ring at height 0 or 1. All other cells must respect the item's maximum height.
- Group materials into shapes. At least two non-empty colours must each appear in three or more cells of at least four 2-by-2 windows. A solid 3-by-3 patch supplies four such windows. A roof and a pool are enough to get started.
- The checker looks for repetition within the smallest rectangle containing the occupied cells. It compares overlapping colour cells along rows, columns, both diagonals and other shifts of up to eight cells in each direction. It skips pairs of two empty cells. A shift flags a repeating fill when at least 90% of the compared pairs agree, with at least 24 pairs and at least half as many pairs as occupied cells. A small patterned path can pass when the whole plot has distinct shapes.

For originality, the checker compares the plot with each accepted base plot under all eight turns and mirrors and all relative translations possible with both occupied footprints inside the 16-by-16 lot. It ignores lights and ID. Empty ground stays empty under a palette relabelling. The following rules apply to each alignment.

- An identical material layout after a consistent one-to-one relabelling is a copy at any height. An identical footprint and occupied height profile after a uniform height offset is also a copy, at any colouring.
- Otherwise at least 52 coordinates must differ even under the best one-to-one palette relabelling and uniform height offset. At a coordinate, two empty cells agree. Two occupied cells agree only when both the relabelled colour and the offset height agree. A change in both counts once.

Parsing is capped at 4096 bytes per file. The pattern scan allows at most 36,864 pair probes per plot. The copy check visits at most 140 base plots and has a shared budget of 80 million work units for the base inventory and submission. It charges alignments, row and cell probes, and palette assignments against that budget. Exhaustion rejects the check.

| Base slot kind | Additional requirement |
| --- | --- |
| Meadow | Peak at most 5 |
| Waterside | Peak at most 5. Place at least 20 water (`w`) cells in the 32-cell band on the specified edge. North and south use two rows, west and east use two columns |
| Tall | Peak at most 8 |
| Grove | Peak at most 5. At least 24 fir (`f`) or moss (`m`) cells combined |
| Lantern | Peak at most 5. At least three distinct lights |

Every slot is worth one point and has an automatic check. The item spec specifies `x` and `y` on the 12 by 12 world, `kind`, `max_height`, and a named `edge` for waterside slots. The central four lots form the plaza.

## Complete example

This is seed p001, a terracotta-roofed inn beside a planted terrace. Use your own design and the ID of an open lot.

```json
{
  "format": 1,
  "id": "p001",
  "cells": [
    "................",
    ".mmmggggggggmmm.",
    ".mmmggggggggmmm.",
    ".mmrrrccccggfmm.",
    ".mmrbrccccgffmm.",
    ".ggrrrccccmmfgg.",
    ".ggrrrccccmmggg.",
    ".ggrrrccccmmfgg.",
    ".ggrrrccccmffmg.",
    ".llllllyllllfll.",
    ".llllllllllllll.",
    ".lllllllllyllll.",
    ".gbpbpmlllgpgpg.",
    ".gbbbbmlllggggg.",
    ".gggmmmlllggggg.",
    ".......lll......"
  ],
  "heights": [
    "0000000000000000",
    "0000000000000000",
    "0000000000000000",
    "0002234322003000",
    "0002534322034300",
    "0002234322003000",
    "0002234322000000",
    "0002234322003000",
    "0002234322034300",
    "0000000300003000",
    "0000000000000000",
    "0000000000300000",
    "0011110000010100",
    "0011110000000000",
    "0000000000000000",
    "0000000000000000"
  ],
  "lights": [
    [
      7,
      9
    ],
    [
      10,
      11
    ]
  ]
}
```

## Check and submit

```sh
node tools/desk-check/local.mjs plots/p004.json
```

The verifier reports `ACCEPTED: <id> (<cells> cells, <colours> colours, peak <h>)` or a reason to revise the file. The local command excludes its own path from the copy comparison. The trusted pull request gate also verifies that the slot is empty on the base branch. Submit one added file with the slot ID as the entire pull request title. Put only the public `lease_ref` on the Lease line. [Contribution guide](../CONTRIBUTING.md).
