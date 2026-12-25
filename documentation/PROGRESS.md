# Progress log

## Done

1. **Skills and design.** Reviewed the design skills (SKILLS.md) and wrote the design system (DESIGN.md) before any interface.
2. **Engine.** Coordinates, stamping, page assembly, conversion, encryption, with unit tests that check results using PDF.js.
3. **Interface.** Home, catalogue, editor, signature dialog and 30 tools.
4. **Browser tests.** Signing on one-page, multi-page, sideways and cropped files; every tool; bad and protected files; keyboard; phones; offline; addresses; accessibility in both themes.
5. **Looked at the screens.** Desktop, tablet and phone, light and dark.

6. **Release.** The site is built into `docs/` on `main` and served from there by GitHub Pages. Version 1.0.0; the project is now in maintenance.

## Found by testing and looking, then fixed

| Problem | Found by |
| --- | --- |
| The editor grew past the window, so the page strip and resize handles were off screen | Browser test |
| "Signing lines" put the signature on the date line | Looking at a screenshot |
| "Find and mark" for redaction missed words on sideways pages and could leave a sliver of a letter | Reading the code, then a pixel test |
| Offline use failed when the server sent a `Vary` header | Browser test |
| Menus opened below the bottom of a phone screen | Looking at a screenshot |
| Keyboard focus stayed behind after duplicating or deleting | Browser test |
| Saved work stayed listed after it was erased | Browser test |

## Known gaps, for later

- Test in Firefox. The test build quits at start-up on the development machine ("Could not find profile folder").
- Fill real form fields.
- Better reading order for text on sideways pages.
