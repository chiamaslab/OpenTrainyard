# Generated-image record

This file records the prompt and transformation used for the one generated
marketing image in the clean-room web release. No source image was supplied.

## `apps/web/public/og.png` and `apps/web/public/og-855d5c63.png`

- Originally generated: 2026-07-29 with the built-in OpenAI ImageGen tool.
- Edited: 2026-07-29 with the built-in OpenAI ImageGen tool at the
  maintainer's request, removing only the subtitle/tagline. The current asset
  displays the `OpenTrainyard` title only.
- Purpose: 1200×630 Open Graph social preview.
- Publication: metadata uses the fingerprinted `og-855d5c63.png` filename to
  invalidate social-preview caches; `og.png` is an identical stable alias.
- Source-art inputs: none for the original generation. The edit used only the
  immediately preceding project-generated `og.png`; no external source art was
  supplied.
- Transformation: after the edit, the generated raster was resized with
  center-fit cropping to exactly 1200×630 and PNG compression level 9.
- Final SHA-256:
  `855d5c639e79409567946a9b8f64dda78873ad58553aef3b235dab06cfdeb8d0`.
- Rights status: CC0-1.0/public-domain dedication to the extent rights exist
  and can be dedicated; see `CONTENT_PROVENANCE.md`.

Original generation prompt (retained as historical provenance; its requested
subtitle is not present in the current asset):

```text
Use case: ads-marketing
Asset type: 1200×630 Open Graph social preview card for a browser puzzle game
Primary request: Create a polished, original social card for “OpenTrainyard”, an open-source railway routing puzzle played on a square grid.
Scene/backdrop: dark blueprint-green drafting surface with a subtle 7×7 grid and restrained paper/grain texture.
Subject: one elegant cream rail route curving from a small signal-red outlet marker at lower left toward a brass-gold ring goal near upper right; a tiny cyan train token is visibly traveling along the route. Keep the imagery abstract and code-game-like, not a realistic railway scene.
Style/medium: crisp editorial vector-inspired graphic rendered as a finished raster card; clean-room visual identity; modern, tactile, highly legible.
Composition/framing: wide landscape card, route graphic on the right half, generous negative space on the left for title and subtitle; strong hierarchy and safe margins.
Lighting/mood: calm, clever, inviting, quietly playful.
Color palette: near-black blueprint green #102821, warm cream #F4E9D2, signal red #E45B4D, brass gold #D9A441, cyan #63CAD0.
Text (verbatim): “OpenTrainyard” and beneath it “Draw the line. Run the yard.”
Constraints: exact spelling and punctuation; no other text; no logos copied from Trainyard; no copyrighted characters or artwork; no app-store badges; no watermark; no photorealistic trains; maintain high contrast and phone-thumbnail legibility.
```

Edit request:

```text
Use case: precise-object-edit
Asset type: Open Graph social preview card
Input image: Image 1 is the edit target and must otherwise remain unchanged.
Primary request: Remove only the subtitle/tagline text “Draw the line. Run the yard.” from the lower-left area. Fill that removed-text area seamlessly with the existing dark blueprint-green textured background.
Text (verbatim) to preserve: “OpenTrainyard”
Constraints: keep the title exactly spelled and in the same position, size, type treatment, and warm-cream color; keep the entire grid, curved cream rail, red outlet, gold goal, cyan train, palette, lighting, texture, dimensions, and composition unchanged; do not add, move, resize, or invent anything else.
Avoid: any subtitle, tagline, replacement copy, watermark, logo changes, rail changes, or title changes.
```

The application icons are not generated images. They are deterministic raster
outputs of `apps/web/scripts/generate-app-icons.mjs`; their provenance and
status are recorded in `CONTENT_PROVENANCE.md`.
