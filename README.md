# SignalSense AI

**Tagline:** Understand Your Network. Diagnose the Problem. Get Smarter Solutions.

SignalSense AI is an AI-powered mobile network troubleshooting platform built with Next.js (App Router, TypeScript), Tailwind CSS, MongoDB, and the Google Gemini API (`@google/genai`).

## Features Implemented

1. **Smart Network Test (`/test` & `GET/POST /api/network/test`)**
   - Real application-level HTTP round-trip latency, timing jitter, download throughput, and upload throughput probes.
   - Live progress bar, cancel/retest controls, error/timeout handling, and graceful `navigator.connection` Network Information API detection.
   - Persists measurement records and lets users pass results directly into the AI Troubleshooter or Problem Reporter.
2. **Network Problem Reporter (`/report` & `GET/POST /api/reports`)**
   - Captures operator, district, approximate area, network generation (`2G`/`3G`/`4G`/`5G`/`Unknown`), problem category, environment (`Indoor`/`Outdoor`/`Both / Moving`), description, and optional attached measurement.
   - Server-side Zod validation, rate limiting, and SHA-256 fingerprint deduplication (10-minute window).
   - Privacy-preserving by design: no GPS coordinates or personal identifiers are collected.
3. **AI Network Troubleshooter (`/diagnosis` & `POST /api/diagnosis`)**
   - Two-layer architecture:
     1. **Deterministic Rule Engine (`src/lib/rule-engine.ts`)**: evaluates measured speeds/latency/jitter, indoor attenuation risks, legacy radio fallback, handover instability, and matching community reports.
     2. **Gemini AI (`src/lib/gemini.ts`)**: calls `@google/genai` (`gemini-4-hydrogen`) with strict structured JSON output validated by Zod (`geminiStructuredDiagnosisSchema`), 15s timeout, and automatic deterministic fallback if `GEMINI_API_KEY` is unset, rate-limited, or unavailable.
   - Strictly separates observed facts from hypotheses and always surfaces limitations and uncertainty.
4. **Community Network Insights (`/insights` & `GET /api/insights`)**
   - Displays total community reports, most reported problems, operator distribution, approximate area cluster table, daily report trend, and recent reports—kept strictly separate from average measured throughput/latency.
   - Interactive filters by operator, network generation, and issue category.
   - Honest empty states and small-sample disclaimers.
5. **Measurement & Diagnosis History (`/history` & `GET /api/history`)**
   - Tabbed review of stored speed tests, community reports, and AI troubleshooting analyses.

## Environment Variables

Copy `.env.example` to `.env.local` and configure:

```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB_NAME=signalsense
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-4-hydrogen
ALLOW_LOCAL_STORAGE_FALLBACK=true
```

- `GEMINI_API_KEY` is used strictly on the server inside `src/lib/gemini.ts`.
- If `MONGODB_URI` is not set and `ALLOW_LOCAL_STORAGE_FALLBACK=true` (local dev/demo mode), records are persisted locally in `.data/signalsense-store.json` (starting empty with zero fake seed data). In production, configure `MONGODB_URI` and set `ALLOW_LOCAL_STORAGE_FALLBACK=false`.

## Running Locally

```bash
npm install
npm run dev
```

Verify type-checking, linting, unit tests, and production build:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

## Known Limitations

- **Application-level measurements only:** Browser HTTP probes measure throughput and latency between the user's device and the application server; they cannot read cellular RF KPIs (RSRP, RSRQ, SINR) or carrier tower telemetry.
- **Browser API support:** `navigator.connection` is unsupported in several browsers (e.g., Safari, Firefox); SignalSense AI handles this gracefully and labels hints as browser estimates.
- **Community reports:** Small numbers of user reports in an area are informational only and do not establish an official carrier outage.
