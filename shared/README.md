# shared/

Code that runs in both the browser and the server: the floor plan model and its geometry
(`floor-plan.ts`), the furniture catalogue and Studio registry (`furniture.ts`), the English and
Dutch furniture names (`furniture-names.ts`), room detection (`rooms.ts`), the plan symbols for doors and window coverings (`openings.ts`), wall finish bands (`wall-finish.ts`), the drawing styles a plan is shown in (pencil, shadows, sun, marker: `drawing-styles.ts`), where sunlight through the windows falls (`sunlight.ts`), canopies built from their size (`canopy.ts`), railings and stairwell openings (`railing.ts`), where a drawing lies under a plan (`underlay.ts`), the client's pages (`routes.ts`), the material finishes
Studio pieces are drawn with (`materials.ts`), floor patterns (`floor-patterns.ts`), and furniture in 3D as simple parts
(`furniture-models.ts`): the format the 3D view draws and that AI assistants will use to give Studio
pieces a model of their own. `scene/` builds the whole plan in three.js: the client draws it with the
graphics card, the server as a picture in plain code (`server/src/mcp/sceneRender.ts`). What differs
between them (textures, loading models) is passed in as `SceneAssets`. It uses the `three` in the root
`package.json`; keep that the same version as the client's.

The editor uses it to draw and edit plans; the MCP server (`server/src/mcp/`) uses the same code to
read and change plans for AI assistants, so a sofa placed through MCP lands exactly where dragging
it in the editor would put it.

- The client imports it as `@shared/…` (an alias in `client/vite.config.ts` and
  `client/tsconfig.app.json`); the server imports it by relative path (`../../../shared/…`).
- Keep it free of React, DOM and Node APIs, and of imports from `client/` or `server/`.
- It must typecheck under both configs, including the server's `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`: `bun run typecheck` at the root checks both.
- Lint and format with `npx biome check --write` in this folder (`shared/biome.json`).
