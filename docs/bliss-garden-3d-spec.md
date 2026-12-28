# Bliss Garden 3D preview (v1)

Opt-in pseudo-3D garden for Skill Tree. Live `/skilltree/` is unchanged. The preview lives at `/skilltree/garden/`.

## Route and isolation

Production is a static host. A directory index at `public/skilltree/garden/index.html` is what `/skilltree/garden/` serves. `/skilltree/garden` is handled by:

- Python `http.server` (UI tests): directory redirect to the trailing slash.
- Vite dev: `skilltreeGarden()` rewrites both paths to `garden/index.html`.
- Local `serve`: `public/serve.json` rewrites both paths to the same file.
- The page sets `<base href="/skilltree/garden/">` so a slashless URL still resolves assets.

`render.yaml` is not edited. The live dashboard host already serves directory indexes, so `/skilltree/garden/` works there. The preview is `noindex`, disallowed in `robots.txt`, and omitted from the sitemap.

Garden scripts never load `skilltree.js` or the Ginkgo renderer. They read `skilltree.progress.v1` and `skilltree.sky.location.v1` and write only `skilltree.garden.preview.v1`.

## Module layout

| File | Role |
| --- | --- |
| `garden/index.html` | Preview shell, HUD, import map for vendored Three.js. |
| `garden/garden.css` | HUD, fallback hills, chat and plot panels. |
| `garden/garden.js` | Boot, HUD wiring, on-demand frames, debug API `window.__blissGarden`. |
| `garden/garden-catalog.js` | Manifest fetch, progress read, mastery and growth stage. |
| `garden/garden-state.js` | Plot list persist/normalize under the preview key. |
| `garden/garden-sky.js` | Preview clock, SkillgroveSky snapshot, alt/az to world direction. |
| `garden/garden-camera.js` | Named viewpoints and eased position/look-at flights. |
| `garden/garden-scene.js` | Three.js world, picking, lighting apply, dispose. |
| `garden/garden-builder.js` | Professor Ginkgo provider interface and catalog matcher. |
| `vendor/three/three.module.min.js` | Vendored Three.js r173 module build. |
| `vendor/three/three.core.min.js` | Core chunk imported by the module build. |

`sky.js` is loaded so the preview can call `SkillgroveSky`. That file auto-mounts the live 2D sky; the garden page hides `#sky` and never calls `setClock`.

## Scene, materials, and hyper-realism

v1 is intentionally stylized and grainy: Lambert materials, a canvas noise map, sine-displaced hills, glass panes as transparent Lambert, and a low-poly human professor. Groups stay separate (`hills`, `clouds`, plots, greenhouse, professor, sky bodies) so a later pass can replace meshes and swap Lambert for `MeshStandardMaterial` / `MeshPhysicalMaterial`, add normal maps, and raise shadow-map size without changing camera, catalog, or plot state.

Three.js is vendored under `public/skilltree/vendor/three/`. Runtime never loads a CDN. License text is in `vendor/THIRD-PARTY-LICENSES.txt`.

If WebGL is missing, the canvas hides and a CSS hill fallback keeps planting, time-of-day, and the greenhouse chat usable.

## Astronomical lighting

`garden-sky.js` asks `SkillgroveSky.observer()` for the saved location, then `skyAt`, `moonAltAz`, `skyDecor`, `groundTint`, and `sunTimes`. Sun and moon directions use the same altitude/azimuth convention as the live sky (azimuth from north, east 90) mapped to Y-up: +X east, −Z north.

Live mode uses the real clock and refreshes lighting every 30 seconds with a single render, not a rAF loop. Sunrise, Noon, Sunset, and Night presets come from `sunTimes` for the observer's civil date. The scrubber sets minutes on that same day. Preview time never writes the live sky clock.

## Camera fly-over rig

There is no walking avatar. Overlook, Garden, Greenhouse, and a focused sapling are named poses. `flyTo` interpolates position and look-at with cubic ease over about 1.1 s. `prefers-reduced-motion` jumps to the pose. A second fly replaces the in-flight target from the current pose. Clicking a planted sapling or bed focuses that plot; clicking Professor Ginkgo flies to the greenhouse.

## Multi-sapling data model

Six plots. Each plot holds `null` or `{ id, title, skillIds, plantedAt }`. Skill ids are real catalog ids. Growth stage is the rounded mean of live progress tiers (0..4) for those ids. First visit seeds two starter saplings from the first course/textbook boxes so the garden is inspectable immediately. Switching plots flies the camera and opens the mastery panel. Replant on a filled bed sends the learner to Professor Ginkgo.

## Professor Ginkgo builder

Professor Ginkgo is a stylized human (head, hair, glasses, coat, limbs), not a mascot. The greenhouse chat asks for a class or career path.

The repo has no public ChatGPT HTTP endpoint; tutor traffic goes through a Supabase RPC. The builder therefore uses:

1. Optional `window.BLISS_GARDEN_CHAT_URL` POST `{ query }` returning `{ title, skillIds, reply }`, with skill ids filtered to the catalog.
2. Built-in catalog matching on course/chapter titles and skill names, which works offline and without an API key.

The learner can plant the proposed sapling into the selected empty bed, or the first empty bed.

## On-demand rendering and budgets

- One render after boot, sky changes, plot sync, and resize.
- `requestAnimationFrame` runs only while a camera flight is in progress, then stops.
- Live astronomical updates use `setInterval` (30 s) and a single `render()`, not rAF.
- Hidden documents cancel the pending frame and the live timer.
- `pagehide` cancels timers, disposes geometries/materials/textures, and releases the WebGL renderer.
- Pixel ratio is capped at 1.75. Shadow maps are 1024. Star count is 280. Hill tessellation is 72×72.

## Tests

`public/skilltree/tests/garden.test.js` covers the preview route, slashless URL, live `/skilltree/` isolation, idle rAF, fly-overs, time-of-day, planting/switching, Professor Ginkgo plant flow, WebGL fallback, and a second greenhouse flight.
