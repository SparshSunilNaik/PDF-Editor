# Design skills: what was reviewed and what was used

All were read from their official upstream repositories, including their scripts, before anything was run. None is a dependency of the app.
Starting point: Snyk's [Top Claude Skills for UI/UX Engineers](https://snyk.io/articles/top-claude-skills-ui-ux-engineers/), including its
advice to read every line of a skill and its scripts first.

| Skill | Commit | Licence | Used? |
| --- | --- | --- | --- |
| anthropics/skills `frontend-design` | `719bc4d` | See its LICENSE.txt | **Yes.** Plan, self-review and build process. Its list of generated-design clichés drove the "refused" table in DESIGN.md. |
| vercel-labs/agent-skills `web-design-guidelines` | `18e8440` | MIT | **Yes.** The bundled rules were the interface review checklist. |
| vercel-labs/agent-skills `react-best-practices` | `18e8440` | MIT | **Yes.** Every tool is a lazy chunk; independent work runs in parallel; pointer moves avoid needless renders. |
| vercel-labs/agent-skills `composition-patterns` | `18e8440` | MIT | **Yes.** Tools compose shared flows (batch, page picker, page stack) rather than one component with many boolean props. |
| nextlevelbuilder/ui-ux-pro-max-skill | `5d580c3` | MIT | **Partly.** The scripts are standard-library Python with no network or shell access, so the search tool was run. Its generated system (teal, Plus Jakarta Sans, "flat SaaS") contradicts the brief and was rejected. Its interaction rules, such as non-drag alternatives for every drag, were kept. |
| bencium `bencium-innovative-ux-designer` | `00261c1` | MIT | **Principle only.** Version 3 requires ten mockups judged by a person before work continues, and forbids SVG. Neither fits an autonomous build of an SVG-based editor. We kept its rule of deriving form from the subject's own materials. |
| accesslint/claude-marketplace | `bc6c086` | MIT | **Yes, through its engine.** `@accesslint/core` runs inside our browser tests in both themes. The plugin and its MCP server were not installed. |
