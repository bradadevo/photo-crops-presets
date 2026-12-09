# Looks: 3x clearer (review and build, 2026-12-08)

The user, an engineer, after using Looks: "I wasn't fully certain, when I edited something, what I could click, or
how to keep my edits from getting erased. I wasn't sure how the original becomes edited and exported while keeping
the original, then moving on to looks using the edited one. It all needs to be clear, or more flexible: export
anytime. A 12-year-old should be able to figure it out."

## How it works today (what the code does)
- The photo file is never changed.
- **"Original"** is a picture in the strip: the photo, which you edit by hand (light, color, crop, removals, text).
  It is still called "Original" after you edit it.
- A **look** (Stadium Night…) is made from the photo as shot, or from your edited Original. That's the "From: My
  edit / Original photo" switch, at the bottom of the Looks panel, shown only once the photo is edited.
- A look made from your edit is a **snapshot**: change the Original afterwards and the look doesn't change.
- A look has **its own** sliders and edits, on top of the edit it was made from. Its Edit panel shows 0 for
  everything, even though it sits on −0.6 ev and +0.5 warmth.
- Edits are saved by themselves, at once. Nothing on screen says so.
- **Export** exports the picks, or the picture on screen when none are picked. Any picture, any time.

## What went wrong, clicked through on a test copy (Lincoln's photo, Chrome)
1. **"Original" means two things.** After the exposure was lowered, the strip, the bar under the photo and the
   Edit panel all still said "Original". Nothing shows that the photo is edited, or that the file as shot is safe.
2. **Edits can be erased without warning.** **Remove all** (next to Pick all, under the strip) also removes the
   edited Original. Its box says "The looks made so far leave… Your photos stay", and it has no Undo. The bin on
   the bar removes the edited Original as if it were a look.
3. **What a look is made from isn't shown.** The Stadium Night tile and its Edit panel don't say "made from your
   edit (−0.6 ev, warmer)". The two layers of edits (yours under it, its own on top) aren't visible.
4. **Looks go out of date silently.** Edit the Original after making a look from it, and the look keeps the old
   edit, with no sign and no "update".
5. **The From switch is hidden.** It sits at the bottom of the Looks panel, appears only after an edit, and is
   remembered for every photo after.
6. **No sign of saving.** There's no "Saved", so you're left wondering whether a click will lose the work.
7. **Export doesn't say what it exports.** "Export 1 picture" has a thumbnail the size of a stamp, and no name
   ("Stadium Night" or "Your edit"). It doesn't say that your photo file stays as shot.
8. **Too many words in the way.** Toasts stack and stay up after the work is done ("Opening the photo for
   editing…" was still there two steps later, and covered the strip and the export box). "Looks" is both the top
   tab and the panel tab.
9. **Risky buttons sit next to safe ones.** Pick all · Remove unpicked · Remove all are one row of plain words.

## The fix: one picture of the work, everywhere
Three stages, named the same everywhere, shown as a chain:

    [ As shot ]  →  [ Your edit ]  →  [ Looks: Stadium Night, Golden Hour… ]
     never changes    your light, color,     each made from Your edit
     (your file)      crop, removals         (or from As shot)

### A. The strip shows the chain
- **As shot** (first tile, a lock icon): the photo file. It can't be edited or removed. Export it any time.
  Clicking it shows the photo as shot.
- **Your edit** (second tile): appears with your first change (Edit this photo makes it). It's marked **Edited**,
  and its name never changes to "Original".
- **Looks** come after, each with a small line: "from Your edit" or "from As shot".

### B. The Edit panel says what you're changing, in one line at the top
- On Your edit: **"Editing: Your edit of lincoln.jpg · Saved ✓"** (Saved shows a moment after each change).
- On a look: **"Editing: Stadium Night · made from Your edit"**, with a link **Change Your edit** (goes to it).
  The sliders on a look say **"These change Stadium Night only."**
- Under it, folded, **What's under this look**: −0.6 ev, warmth +0.5 (from Your edit).

### C. Nothing you made is lost by surprise
- **Remove all** removes looks only, and says so: "Your edit stays." Undo works, as it does for one look.
- On Your edit, the bin becomes **Start over** (resets to As shot), with Undo.
- Risky buttons go into a **⋯** menu (Remove unpicked, Remove all). Only Pick all stays in plain view.
- **Out-of-date looks**: change Your edit after a look was made from it, and the look shows a badge,
  **Your edit changed · Update**. Update makes it again on the new edit, keeping the look's own sliders. Never
  automatic: the user decides.

### D. Looks from your edit, said once, where you pick
- At the top of the Looks panel (not the bottom): **Make looks from: ( Your edit ) ( As shot )**, always shown,
  with Your edit greyed out until there is one ("Edit the photo first to use your edit"). Remembered per photo.

### E. Export any time, and it says what
- The Export button names it: **Export Stadium Night** / **Export Your edit** / **Export 3 picks**.
- The box shows each picture big enough to see, with its name, plus one line: "lincoln.jpg itself is never
  changed: it stays as shot."
- A **⬇** on each strip tile (As shot included), as there is on the bar now.

### F. Fewer words in the way
- One toast at a time; a "working…" toast closes itself when the work is done.
- The panel tabs become **Styles** and **Edit** (the top tab stays Looks). (A rename the user should approve.)

### G. A 3-step line under the photo, for first-timers
**① Edit (optional) → ② Add looks → ③ Export: any time.** The step you're on is lit. It hides after the first
export (with "Show the steps" under ⓘ).

## Built (2026-12-08), all of A to G
The user said "yes to all of it", including the Styles rename. Where each part lives:
- `web/chain.js`: the names (`nameOf`: "Your edit"), the Edit panel's head (Editing · Saved ✓ · made from ·
  Change Your edit · Update · What's under this look), Update, Start over, the As shot tile, the steps line.
- `server.py`: each picture says `edited` (Your edit) or `from_edit` / `stale` (a look). Stale means the look's
  saved copy of Your edit isn't the one Your edit makes now (`Engine.bake_path`, named by the edit).
  `POST /api/slots/{id}/update` makes a look again on Your edit as it is now, keeping its own sliders and edits.
  The photo's `path` is there for Show the file.
- `app.js`: the strip (As shot first, "from …" on each tile, Update, the ⋯ menu), Remove all and Delete keep
  Your edit, Make looks from (top of Styles, per photo), Export names, one note at a time (notes about work
  close when it's done).
- Tests: `tests/test_studio.py::test_looks_made_from_your_edit_say_so_go_out_of_date_and_update`, and
  `tests/ui/looks_chain_click.py` (WebKit and Chrome, 27 checks); the window-size layout check passes at all 7 sizes.

## Order (as proposed)
1. C (nothing lost by surprise) and B (what you're editing, Saved): the trust problems.
2. A (the chain in the strip) and E (export says what).
3. D, the out-of-date badge with Update, F, G.

Each step is click-tested on a test copy in WebKit and Chrome, with a 12-year-old walk: add a photo, darken it,
put Stadium Night on it, change the darkness, update the look, export both. Then remove all: Your edit is still there.
