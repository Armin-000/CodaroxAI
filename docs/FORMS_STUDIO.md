# Codarox AI — Forms Studio v1

## Scope
Forms Studio lives at `/studio/forms`, below Presentations in the sidebar and collapsed dock. The initial release is an **editor for private, browser-local form drafts**, not a hosted survey service. Users can generate surveys, quizzes, feedback and registration drafts with AI, edit them, test them locally, save them in the same browser, import/export JSON, and print/save to PDF through the browser print dialog.

**Not implemented:** publishing a URL, collecting other users' submissions, statistics, anti-spam, accounts or server-side persistent survey storage. Do not advertise these as available.

## Architecture

- **Shared data contract:** `shared/forms/formSchema.js`, imported by both server and browser. Limits, question types and canonical IDs have one authoritative source. Input is bounded and normalized.
- **API:** `server/routes/form.routes.js` and `server/controllers/form.controller.js`, under `/api/forms` protected by the existing visitor cookie middleware.
- **AI:** `server/services/forms/formGeneration.js` calls the existing multi-provider `routeChat({model:'auto'})`. No new credentials, provider or system service.
- **Jobs/quotas:** `server/services/forms/formJobs.js` uses the existing `chat` quota reservation, per-visitor ownership, concurrency limit, deadlines, abort propagation, polling and release on failure/cancel. Completed job output is in memory for a short lifetime. Jobs disappear after server restart.
- **Frontend:** `src/features/forms/components/FormsStudio.jsx` and `hooks/useFormsStudio.js`, React state in existing `AppContext`, current theme variables in `src/styles/forms.css`.
- **History:** `src/features/forms/storage/formLibrary.js`, IndexedDB database `codarox-forms` with serialized writes, separate from presentation history and conversations. Only normalized drafts are stored, never preview answers.
- **Undo/Redo:** `src/features/forms/utils/formHistory.js` holds a bounded session history; typing into the same property is coalesced.
- **Product awareness:** `server/config/productCapabilities.js` lists Forms Studio and clearly distinguishes the editor from a hosted public form workflow.

## API

`POST /api/forms/generate` with JSON:

```json
{"prompt":"Anonymous survey about remote learning","kind":"survey","language":"hr","questionCount":10}
```

The request is validated before quota reservation; an accepted request receives `202 {jobId,status,stage}`. The client polls `GET /api/forms/generate/:jobId` until completed/failed/cancelled, or calls `DELETE /api/forms/generate/:jobId` to cancel. The ID is a random UUID and access is bound to the signed visitor cookie. Responses use `Cache-Control: no-store`.

## Privacy/security

The generated form contains labels, types and options only. All content is displayed as escaped React text, never HTML. Preview responses exist only as transient component state and are not posted to an API or saved in IndexedDB. Public links and actual submission processing require a separate backend persistence, authentication, privacy and abuse-prevention design.

## Quality checks

Run:

```sh
node --test tests/forms-schema.test.js tests/forms-jobs.test.js
npm run build
npm run dev
```

Also manually verify generating and cancelling jobs with configured AI credentials, browser-local history after refresh, JSON import/export roundtrip, quiz grading, keyboard focus, mobile layout, print-to-PDF, and existing Chat/Presentations routes.

This release introduces no new npm dependency and contains no `!important` or CSS shadows.
