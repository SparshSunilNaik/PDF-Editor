# Design system

**Direction: the print studio.** People arrive with a document that matters (an offer letter, a lease, a thesis) and want to
leave with it finished. The interface borrows from the places where paper gets finished: a worktable, sheets, crop marks, ink, colour blocks
pulled one at a time. The document is always the brightest thing on screen.

## What we decided, and what we refused

The palette was given: ivory, linen, terracotta, espresso, sage. Cream + serif + terracotta is also the most common look of generated
pages, so the distinctiveness has to come from everything else:

| Default we refused | What we do instead |
| --- | --- |
| Thin high-contrast display serif | **Young Serif**: one sturdy, low-contrast old-style weight that looks like wood type and survives at 20 px |
| One italic or coloured word in the headline | The headline is one voice, one colour |
| Tracked-out caps label above every heading | No eyebrows. Headings do their own work |
| Everything on cream | **Solid colour blocks**, as in a spot-colour print: terracotta table, sage privacy panel, espresso footer |
| Grid of identical rounded cards | Tools are an **index**, like the contents page of a book: a heading, then ruled entries |
| Dashed-border upload box | The drop zone **is a sheet of paper** with crop marks that open when a file is over it |
| Fade-up on every section | **One** moment: a signature inks itself on the sheet, once |

**The one bold thing** is the sheet being signed on the terracotta table. Everything around it stays quiet.

## Colour

Semantic tokens live in `src/styles/tokens.css`; components never use raw hex. `tests/unit/contrast.test.ts` fails the build if any text pair
drops below 4.5:1 or any control edge below 3:1, in either theme.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--ground` | `#F8F4EC` ivory | `#271D18` cocoa | page |
| `--sheet` | `#FFFDF8` | `#33271F` | panels, menus, paper |
| `--linen` | `#E9DFD0` | `#3E3028` | worktable, hover, insets |
| `--ink` / `--ink-2` | `#342A25` / `#6A584D` | `#F4EADD` / `#C9B6A5` | text / supporting text |
| `--kiln` | `#A3492F` | `#E39A7C` | actions, links, selection |
| `--terracotta` | `#C56B4E` | `#C56B4E` | large blocks and icons only |
| `--sage-deep` | `#4F5B45` | `#B4C2A3` | success, privacy |

Terracotta `#C56B4E` gives only 3.8:1 with ivory text, so it is never used behind text. **Kiln** is the same hue fired darker, for buttons and links.

## Type

- **Young Serif** 400: display, headings, wordmark. Never below 19 px. Never faux-bold.
- **Hanken Grotesk** variable: everything else. 16 px body, 1.55 line height, tabular figures for counts and sizes.
- Scale: 13, 14.5, 16, 19, 24, 32, 44, and a fluid hero of 44 to 84 px. Text measure stays under 68 characters.

## Shape, depth and space

- Radius says what a thing is: paper 2 px, controls 9 px, panels 14 px. Nothing is a pill except toggles.
- Shadow means "this can be picked up": sheets, menus, the selected object. Flat surfaces are divided by colour or a rule.
- 4 px base: 4, 8, 12, 16, 24, 32, 48, 72, 112.

## Motion

- 140 ms for state, 240 ms for things that enter, `cubic-bezier(.2,.8,.2,1)`. Only `transform`, `opacity`, `clip-path`.
- `prefers-reduced-motion` removes movement; the signature is simply already there.

## Layout rules

- Navigation is horizontal everywhere. The editor has a tool strip above the page and a **filmstrip** of pages below it, not a sidebar.
- Desktop ≥ 1000 px, tablet 640 to 999, phone < 640. On a phone the tool strip moves under the thumb and properties open above it.
- Touch targets are at least 44 px on coarse pointers. Everything draggable also has number fields and arrow keys.

## Words

Sentence case. Buttons name the result ("Download signed PDF"), and the same verb follows through to the confirmation. Limits are
stated where the choice is made, not hidden in a FAQ.

## Skills used

See [SKILLS.md](SKILLS.md).
