# Codarox AI — Presentation Studio Visual Engine v1.5

## Architecture

The existing Presentation Studio pipeline is extended, not replaced:

1. **Outline planner** (existing AI routing): generates grounded text, citations, and slide roles. The prompt now supports `process`, `comparison`, and `spotlight` alongside the original layouts. `visualDensity` tunes the mix of layout roles.
2. **Visual director** (`src/features/presentations/utils/visualPrompts.js`): chooses at most three visual slots and creates coherent, text-free image prompts from the deck title, style, and selected slide content. It is deterministic, so no extra text-model call is required.
3. **Optional artwork provider** (existing `POST /api/images/generate`): calls the existing Cloudflare image model, subject to the existing image quota and credentials. No new API keys, custom image-generation endpoints, or silent quota bypasses. An unavailable image provider leaves the text/shape deck exportable.
4. **Editable renderer** (`server/services/presentations/pptxService.js`): exports native editable PowerPoint text/rectangles/lines. Only optional illustrations are embedded as image objects. All slide types remain usable without images.
5. **Local history** (existing IndexedDB): saves updated outlines, including compact optional artwork. The original uploaded documents are not stored by this feature.

## Presentation settings

- **Visual richness:** `Text-first`, `Balanced`, `More visual`.
- **AI-generated artwork:** `None`, `Cover image`, `Cover + section images (max 3)`.
- Art is produced only after successful outline generation. The editor displays progress and offers cancellation.
- Optional art uses the existing public-beta **image quota** (one quota use per successful image request).
- Failed image requests do not prevent PPTX export.
- A maximum of three JPEG/PNG images is accepted, bounded by size. SVG and remote image URLs are rejected.

## Design constraints

- Presentation structure continues to use 16:9 slides.
- No new `!important`, `box-shadow`, gradients, or hover-lift effects.
- No additional npm dependencies or authentication changes.
- Maintain readable, native PowerPoint text regardless of generated images; cover art is split from editable text.
- The in-browser slide is an indicative preview, not a pixel-perfect PowerPoint renderer.
- Existing presentations remain readable and exportable without migration.

## Test matrix

- `node --test tests/presentations.test.js tests/presentation-visuals.test.js tests/presentation-jobs.test.js tests/presentation-slide-order.test.js tests/presentation-library.test.js tests/presentation-router.test.js`
- `npm run build` (when npm dependencies are locally installed).
- Export a deck with no artwork, cover artwork, and cover + section artwork.
- Verify edited titles, bullets, and diagrams remain selectable and editable in PowerPoint.
- Confirm local history remains usable after returning from editor to Presentation Studio home.
- Confirm image quota behavior with a configured / unconfigured Cloudflare provider.

## Scope and next improvements

This is a production-oriented **first visual upgrade**, not feature parity with NotebookLM. The new renderer uses richer native layouts and up to three AI-generated visual illustrations. Future upgrades can add per-slide image regeneration, chart data/diagram schemas, image cropping controls, richer preview parity, presenter notes, and dedicated art-direction evaluation. These should be added separately after real-user testing.
