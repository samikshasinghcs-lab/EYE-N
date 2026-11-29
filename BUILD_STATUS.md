# EYE-N — Build Status & Judge Verification Matrix

## Built & Verified in the Live Application
- [x] **Even G2-native interface**: 576 × 288 micro-OLED green monochrome display frame, 3-line glanceable cards, mode header with badge, visible `MIC ON` indicator, `TAP to confirm`, and `HOLD 1.2s to wipe`.
- [x] **Native `@evenrealities/even_hub_sdk` wiring (`src/utils/evenBridge.ts`)**: Automatic detection of Even App WebView (`waitForEvenAppBridge()`), `createStartUpPageContainer()`, `textContainerUpgrade()`, `audioControl()`, and `onEvenHubEvent()` listeners (`LONG_PRESS_EVENT`, menu/text tap events) with seamless browser simulator bridge controls.
- [x] **Shared Card Engine & Strict `LumenCard` Validator (`src/utils/engine.ts`)**: Enforces 3-line limit, 44-char/line truncation, risk classification (`LOW` | `MEDIUM` | `HIGH` | `URGENT`), and mode-specific action allowlists.
- [x] **Pre-Model Privacy Redaction**: Masks `[EMAIL]`, `[PHONE/NUMBER]`, `[SECRET]` (OpenAI, AWS, GitHub, Slack, Bearer tokens), and `[IDENTIFIER]` (Patient/Client/Customer/Employee Name or ID) before AI transmission, with live redaction preview in the UI.
- [x] **Backend AI Processing Pipeline (`server/index.ts`)**: Server-side `@google/genai` (`gemini-4-hydrogen` with structured JSON `responseSchema`), OpenRouter Claude fallback, and deterministic context-aware policy fallback with response latency (`ms`) telemetry.
- [x] **Risk-Gated Action Confirmation System (`/api/confirm`)**: Explicit human confirmation gate; unconfirmed actions return `HTTP 403` and unacknowledged high/urgent risk actions return `HTTP 422`. Confirmed actions generate verifiable execution receipts.
- [x] **Retail Voice-to-Ledger (`/api/retail/commit` & `/api/retail/undo`)**: SKU, expected, counted, and damaged stock parser, >20% shrinkage manager approval gate, live ledger row table, 10-second undo countdown, and `REVERTED` audit stamp.
- [x] **Sales Objection & Margin Guard**: Enforces 12% discount floor, blocks >12% concessions without deal-desk approval, and suggests permitted non-price concessions.
- [x] **Full Session Wipe (`/api/wipe`)**: Hold 1.2s kill switch purges browser state, active drafts, undo timers, and backend in-memory session queues with transparent scope disclosure.
- [x] **Unit Test Suite (`src/utils/engine.test.ts`)**: Node test runner suite verifying redaction, `LumenCard` schema validation, retail >20% shrinkage gate, sales 12% floor lock, and context-aware output differentiation.

## Remaining for Physical Hardware & External Production Rollout
- [ ] `.ehpk` physical package signing via Even Hub developer portal CLI for side-loading onto physical Even G2 glasses.
- [ ] Production OAuth / webhook credentials (`WEBHOOK_URL`) for live enterprise Slack, Telegram, Gmail, and Google Sheets workspaces.
