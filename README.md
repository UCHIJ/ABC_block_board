# ABC Block Board

A ComfyUI custom node for arranging songs written in [ABC notation]([https://abcnotation.com/](https://abcnotation.com/wiki/abc:standard:v2.1)). Feed it up to four ABC sources, and it chops each one into **blocks** (verse, chorus, bridge…) and puts them on a shelf in a **library**. You then drag blocks into a **song** timeline, edit them, tweak tempo and meter per block, and the node outputs one combined ABC string.

It is built for a two-voice setup (a vocal melody plus an instrument line), but it works with any ABC that follows the layout described below.

## Features

- **Up to 4 ABC inputs** (`abc_a` … `abc_d`), each loaded onto its own named shelf in the library.
- **Drag-and-drop arranging**: drag blocks from the library into the song, reorder the song by dragging, or double-click a library block to append it.
- **Mini piano rolls** on every block so you can see the melody at a glance.
- **Per-block editing** of name, meter, tempo, vocal bars and instrument bars.
- **Per-block tempo and meter changes**, written to the output as `Q:` / `M:` lines only where they actually change.
- **Take a lane from another block**: copy just the vocal or just the instrument line from any library block into the selected block.
- **Bar sanity checks**: bars whose note lengths don't add up to the meter are flagged with a ⚠ and listed.
- **Song length readout** with a progress bar against an optional target duration.
- **AUTO tempo**: computes the song tempo that makes the whole song last `target_seconds`.
- **Undo / restore** per block (`undo block change`, `restore original`).
- **Re-import** changed sources without losing your arranged song.

## Installation

1. Put this folder in `ComfyUI/custom_nodes/`, for example `ComfyUI/custom_nodes/abc_block_board/`.
2. Make sure the layout looks like this (`WEB_DIRECTORY` in `__init__.py` points at `./web`):

   ```
   abc_block_board/
   ├── __init__.py
   ├── nodes.py
   └── web/
       └── abc_board.js
   ```

3. Restart ComfyUI and refresh the browser page.

The node appears as **ABC Block Board** in the **music** category. It has no dependencies beyond the Python standard library.

## Quick start

1. Add an **ABC Block Board** node.
2. Connect one or more ABC strings to `abc_a` … `abc_d` (the inputs are forced inputs, so wire them from a text/string node or any node that outputs ABC).
3. Press **Run**. The library fills with blocks from each source, and the song starts populated according to `initial_fill`.
4. Rearrange, edit, and press **Run** again. The output string is the exported song.

## The board

| Area | What it does |
|---|---|
| **Song** | The arrangement that gets exported. Drag cards to reorder. Click a card to select it for editing. |
| **Library** | All imported blocks, grouped into shelves (tabs per source, plus an all-sources view). Drag into the song to copy, or double-click to append. Shelves can be collapsed and renamed. |
| **Time bar** | Block count, bar count, total duration at the current tempo, and a bar showing progress toward `target_seconds`. |
| **Editor** | Name, meter and tempo for the selected block, plus text areas for the vocal and instrument bars. |
| **Take a lane…** | Dropdowns to copy a vocal or instrument lane from any library block into the selected block. |

Toolbar buttons:

- **+ section**: add an empty block after the selected one.
- **duplicate**: copy the selected block.
- **swap lanes**: swap vocal and instrument content.
- **undo block change** / **restore original**: step back the selected block (pressing undo again flips forward).
- **delete**: remove the selected block.
- **Reset song from…**: rebuild the song from all sources, one source, or empty.
- **Re-import sources**: reload the library and header from the inputs on the next run. Your song is kept.
- **Start fresh**: clear both song and library (run afterwards to reload).
- **Reset header**: restore the default header.

The **−** / **+** buttons beside the tempo box nudge a block's tempo by 5 BPM (hold Shift for 1 BPM). Leave the tempo or meter box blank to follow the song.

## Node inputs

| Input | Type | Description |
|---|---|---|
| `header` | text | The ABC header for the exported song (key, tempo, meter, voices). If blank or missing a `K:` line, the default header is restored on the next run. |
| `sections_json` | text | Internal: the song, stored by the board UI. |
| `library_json` | text | Internal: the library, stored by the board UI. |
| `source_hash` | text | Internal: used to detect when an input changed. |
| `bars_per_line` | int (1–16, default 4) | Only changes how the exported text is wrapped. The music is identical. |
| `max_bars_per_section` | int (1–64, default 16) | Import only: long stretches are split into blocks of this many bars. Doesn't affect blocks that already exist. |
| `header_source` | int (1–4) | Which input (1=A … 4=D) supplies the header. Changing it copies that input's header into the header box on the next run. |
| `initial_fill` | `all sources` / `first source only` / `empty` | What the song starts with when it is empty and inputs load. |
| `shelf_names` | text | Internal: custom shelf names (JSON). |
| `auto_tempo` | bool | Work out the exported tempo so the song lasts `target_seconds`. Your header text is not modified. |
| `target_seconds` | float | Optional target length in seconds. `0` = no target. Can be typed or wired from a Primitive. |
| `abc_a` … `abc_d` | string (optional) | The ABC sources. |

The `*_json`, `source_hash` and `shelf_names` fields are managed by the board. You normally don't edit them by hand.

## Output

A single `STRING`: the header followed by every block of the song, each introduced by a `% block name` comment line and written as paired `V:` lanes.

```abc
X:1
T:
M:4/4
L:1/32
Q:1/4=123
V: Vocal clef=treble name="Vocal Melody" snm="Vocal"
V: Ins clef=treble name="Ins Melody" snm="Inst."
K:Am
% verse
V: Vocal
...bars...|
V: Ins
...bars...|
```

If one lane is shorter than the other in a block, it is padded with a rest (`Z`) so both voices stay the same length. An empty lane becomes a full-block rest.

## How ABC is imported

- The header is everything up to and including the first `K:` line.
- The first two `V:` lines in the header are treated as the vocal and instrument voices.
- A `%` comment line in the body starts a new block, and the comment text becomes the block name.
- If the meter (`M:`) changes mid-block, a new block is started at that point.
- Other single-letter header lines in the body are ignored.
- Bars are split on `|`. A token such as `Z4` is a rest lasting 4 bars.
- An instrument lane made up only of whole-bar rests is treated as empty.
- Blocks longer than `max_bars_per_section` are split into numbered parts (`name`, `name 2`, …).

## Tempo and timing

- Block durations are computed from the meter, the header's `Q:` unit (e.g. `1/4`) and the tempo.
- A block's own tempo (set in the editor) overrides the song tempo for that block only.
- **AUTO tempo** fits only the blocks without their own tempo into whatever time is left after the blocks with their own tempo. The result is clamped to 20–400 BPM, and a note is shown if it had to be limited or can't be solved.
- When AUTO is on, the board warns if the fitted tempo differs from the header's by more than 15%.

## Notes and warnings

After each run, messages appear above the song. You may see:

- The header was blank or had no `K:` line, so the default was restored.
- `header_source` points at an input that isn't connected, so the header was left alone.
- A source's `K:`, `L:` or `Q:` differs from the output header (an `L:` mismatch means durations will be off).
- AUTO tempo couldn't fit, or was clamped.

## Tips

- Keep all sources on the same `L:` (unit note length) as the output header. Mismatched `L:` values are the most common cause of wrong-length bars.
- Edits to a block are kept when you re-import. Use **restore original** on a block to go back to what was imported.
- Rename shelves (select a source tab) to keep track of which input is which.

## Files

| File | Purpose |
|---|---|
| `__init__.py` | Registers the node and the `web` directory with ComfyUI. |
| `nodes.py` | Backend: ABC parsing, block model, tempo fitting, and ABC export. |
| `web/abc_board.js` | Frontend: the interactive board widget. |
