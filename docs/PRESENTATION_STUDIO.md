# Presentation Studio — architecture and operation

## User flow

1. Open **Presentations** from the expanded sidebar or collapsed dock.
2. Enter a topic or attach up to three PDF, DOCX, TXT or MD source files.
3. Choose language, style and a target of 5–20 slides.
4. **Generate outline** uses the existing `routeChat` automatic provider fallback. It consumes **one** request from the shared public beta chat quota only when successful.
5. Review/edit each slide, its layout, subtitle and key points. Add, delete and reorder slides.
6. **Export PPTX** generates a standards-compliant editable widescreen PowerPoint using PptxGenJS.

## Technical boundaries

- `src/features/presentations/` owns the user flow, preview and local draft state. The original Composer and chat session are not modified by presentation output.
- `src/app/useAppController.js` tracks the `/studio/presentations` view through the History API and preserves Studio state when switching between chat and Studio.
- `server/routes/presentation.routes.js` exposes `/api/presentations/outline` and `/api/presentations/export`.
- `server/services/presentations/sourceExtractor.js` validates source types and byte limits and converts content to bounded text. Existing PDF.js extraction is reused; Mammoth extracts DOCX text.
- `outlineService.js` calls the existing AI provider router, validates JSON and source IDs. Source content is untrusted data, never instructions.
- `presentationSchema.js` enforces limits, normalizes output and filters citation IDs.
- `pptxService.js` generates native PowerPoint text/shapes. PPTX is created in memory and streamed back; the server does not persist the deck or sources.
- Existing session cookie visitor identity and **chat quota** are reused for generation. Exports are separately throttled to 8/minute per visitor without charging another AI request.

## Dependencies

`pptxgenjs@^4.0.1` (editable PPTX) and `mammoth@^1.13.0` (DOCX text extraction). Run `npm install` in the project root after applying the patch to synchronize the existing lockfile, then `npm run check` and `npm run test:presentations`.

## Quality and limitations

- This is an editable, template-driven PPTX generator, **not** a pixel-identical NotebookLM slide designer. No image generation, charts, PDF export or freeform drag-and-drop canvas in this version.
- PDF sources require an extractable text layer; image-only/scanned PDFs are rejected with a clear message. No OCR is run.
- Each source is at most 7 MB, the combined payload at most 15 MB, up to 30,000 characters of source text are sent to the AI. Material beyond these limits is not all represented in the generated outline; validate factual accuracy and source coverage before publishing.
- Preview approximates slide styling; typography may differ in installed PowerPoint fonts. Export uses Aptos/Aptos Display, with application fallback depending on installed fonts.
- Generator validity and semantic correctness depend on a configured AI text provider. Failure returns an explicit error; it never silently inserts fabricated sample content.
- Current source import from Chat supports active PDF and plain text. Studio also independently supports DOCX.
- In-memory draft is kept while navigating within the SPA, but refresh clears it. No documents or drafts are silently stored on the server.

## Verification

- `npm run check:server`: syntax-check server JavaScript.
- `npm run build`: Vite production bundle.
- `npm run test:presentations`: input/outline/schema checks and actual PptxGenJS-generated PPTX file validation.
- End-to-end verification requires configured provider API keys and should be run with a small document before deployment.

## Generation reliability (background-job protocol)

- `POST /api/presentations/outline` validates and reserves **one** shared chat request, returns HTTP `202` and a job ID immediately. It does not keep a long HTTP connection open for the AI response.
- `GET /api/presentations/outline/:jobId` polls a temporary, cookie-bound result; status is `running`, `completed`, `failed` or `cancelled`. The client displays actual stage text rather than invented completion percentages.
- `DELETE /api/presentations/outline/:jobId` cancels the server-side task. Cancelled or failed tasks release the reservation; successful tasks commit it. Different visitors cannot inspect or cancel each other's jobs.
- Each automatic AI provider gets a 60-second attempt limit on presentation jobs. One stuck provider no longer consumes the entire generation time; the router may fall back to the next configured provider. The complete job also has a four-minute safety deadline.
- Generation is limited to **four concurrent jobs across the server and one per visitor**. Successful and failed results expire from memory ten minutes after completion. Jobs do not persist across server restarts or across multiple Node processes. This deployment uses a single Node process; a multi-instance deployment requires shared job storage/queue.
- If all configured providers fail, the user receives a meaningful error. There is no fabricated offline fallback and no automatic retry after a failed job.
- `npm run check:server`, `npm run test:presentations`, `node --test tests/presentation-jobs.test.js` cover syntax, output validity, lifecycle, cancellation, authorization and quota release. A configured external API key is required for a real AI integration test.
