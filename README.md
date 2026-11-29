# EYE-N.

**See it. Solve it. Send it.**  
*One context. One useful card. One human decision.*

**EYE-N.** is a privacy-first, glanceable AI decision-support assistant built for **Even Realities G2** smart glasses (`576 × 288` green monochrome micro-OLED). It helps frontline engineers, sales reps, retail associates, and field technicians act on critical operational cues without reaching for a phone.

---

## 1. Problem & Solution

### The Problem
Frontline and on-call workers operate in hands-busy, heads-up environments—triaging production outages, counting physical inventory on a warehouse ladder, inspecting high-voltage panels, or handling allergen alerts on a kitchen line. Pulling out a smartphone to scroll through dense dashboards or type into a multi-turn AI chatbot breaks physical focus and risks leaking sensitive workplace data to third-party models.

### The Solution
**EYE-N.** replaces sprawling dashboards and open-ended chat with a constrained, hardware-native pipeline:
1. **One Context**: Capture a voice or webhook cue via wearer-controlled Push-to-Talk.
2. **Pre-Model Redaction**: Mask secrets, emails, phone numbers, and named identifiers *before* transmitting text to an AI provider.
3. **One Useful Card**: Validate and render a strict 3-line `LumenCard` (`<= 44` chars/line) tailored to the Even G2 `576 × 288` optical display.
4. **One Human Decision**: Require explicit human confirmation via G2 temple gesture (`TAP` to confirm, `2× TAP` to cancel, `HOLD` to wipe). Consequential actions never execute automatically.

---

## 2. System Architecture & Shared AI Pipeline

```mermaid
flowchart LR
    A[Wearer Cue / Push-to-Talk] --> B[Domain & Empty-Input Check]
    B --> C[Pre-Model Redaction Engine]
    C -->|Masked Text Only| D[Server-Side AI Proxy\nGemini 4 Hydrogen / OpenRouter / Policy Fallback]
    D --> E[Strict LumenCard Validator\n3 Lines · Max 44 Chars · Risk Enum]
    E --> F[Domain Safety Invariant Filter\nNo Medical Dx/Dose · Never Claim Food Safe · LOTO Gate]
    F --> G[Even Hub SDK Container Validation\n576x288 Micro-OLED + Browser Simulator]
    G --> H{Human Confirmation Gate\nTemple TAP / Risk Sign-Off}
    H -->|Unconfirmed / Gate Missing| I[HTTP 403 / 422 Blocked]
    H -->|Explicitly Confirmed| J[Verified Receipt Queue / Optional Webhook]
    J --> K[Content-Free Metadata Audit Log]
```

---

## 3. Native Even Realities G2 Implementation (`@evenrealities/even_hub_sdk`)

EYE-N. integrates the official **`@evenrealities/even_hub_sdk` (`v0.0.16`, `minAppVersion: 2.2.10`)** in `src/utils/evenBridge.ts`:

- **Display Containers (`576 × 288`)**:
  - Uses `CreateStartUpPageContainer`, `RebuildPageContainer`, `TextContainerProperty`, and `TextContainerUpgrade`.
  - Container 1 (`eyen-header`, `x: 16, y: 12, w: 544, h: 36, zOrderIndex: 1, textColor: 4`) displays `EYE-N. · <MODE> · <BADGE>`.
  - Container 2 (`eyen-card-body`, `x: 16, y: 56, w: 544, h: 210, zOrderIndex: 2, textColor: 4, isEventCapture: 1`) renders the card title, risk level, and the 3 validated lines.
  - Pre-validates every payload with the SDK's `validateEvenHubPageContainer()` before invoking the native bridge.
- **Supported Hardware Input Events**:
  - `OsEventTypeList.CLICK_EVENT` on the active text container → **Confirm proposed action**.
  - `OsEventTypeList.DOUBLE_CLICK_EVENT` → **Cancel current draft**.
  - `OsEventTypeList.LONG_PRESS_EVENT` (preserving `eventSource`: `GLASSES_R`, `GLASSES_L`, or `RING`) → **Trigger full session wipe**.
  - `MenuContainerProperty` (`menuItemClickEvent`) → Native contextual menu items (`1: Confirm Action`, `2: Cancel Draft`, `3: Wipe Session`).
- **Audio & Lifecycle**:
  - `bridge.audioControl(isOpen, AudioInputSource.Glasses)` toggles the glasses microphone during Push-to-Talk.
  - `bridge.onLaunchSource()` and `bridge.onDeviceStatusChanged()` track launch entry point (`appMenu` / `glassesMenu`) and battery telemetry.
  - `bridge.shutDownPageContainer(0)` cleanly closes the glasses container on session wipe.
- **Browser Simulator Fallback**:
  - When opened outside the Even App Flutter WebView (`window.flutter_inappwebview` absent), EYE-N. automatically runs in **Even SDK Simulator Bridge Mode**, exposing interactive **Temple TAP · Confirm**, **2× TAP · Cancel**, and **Temple HOLD · Wipe** hardware simulation buttons while running the exact same SDK container validator.

---

## 4. Seven Workplace Modes & Domain Safety Rules

All seven modes share the same redaction engine, `LumenCard` validator, and confirmation architecture while enforcing domain-specific policies:

| # | Mode | Status | Domain Logic & Safety Invariants |
| :- | :--- | :--- | :--- |
| **01** | **DevOps Incident Runbook** | **Primary Live Demo** | Expresses root-cause uncertainty (`Cause (est)`), tags blast radius, recommends rollback, masks leaked API keys/emails, and dispatches confirmed alerts to the incident queue (or live `WEBHOOK_URL`). |
| **02** | **Sales Objection & Margin Guard** | **Live Workflow** | Parses requested customer discount (`%`), enforces a strict `12%` discount floor, suggests permitted non-price concessions (net-60 / onboarding credit), and requires Deal-Desk approval above `12%`. |
| **03** | **Retail Voice-to-Ledger** | **Live Workflow** | Parses SKU, expected, counted, and damaged units; computes variance against a **configurable shrinkage threshold** (default `20%`); blocks commits above threshold without manager override (`HTTP 422`); supports a **10-second undo** with `REVERTED` audit stamps. |
| **04** | **Healthcare SBAR Handover** | **Synthetic Demo** | Masks patient names to `[IDENTIFIER]`, uses bed/initials only, classifies `URGENT` / `ROUTINE`, and enforces a hard invariant stripping any medication dosing (`mg`/`ml`) or AI diagnosis. |
| **05** | **Legal Red-Flag Detector** | **Demo Playbook** | Compares sample clauses against Playbook `v4.2` for uncapped indemnity, liability caps, and IP assignment; provides fallback cues and a mandatory *Not legal advice* disclaimer. |
| **06** | **Field Service Checklist** | **Demo Fault Tree** | Maps fault codes (`Error E4`, `Error P2`) to PPE requirements (`Arc-2`) and enforces a mandatory Lockout-Tagout power isolation gate; never claims a machine is already isolated. |
| **07** | **Hospitality Allergen Guard** | **Demo Menu** | Flags direct allergens and shared-line cross-contact risks; enforces a hard safety invariant that **never guarantees food is safe** and always requires chef confirmation. |

---

## 5. Privacy, Security & Honest Scope

- **Pre-Transmission Redaction**: Regex + role-aware redaction masks API tokens (`sk-...`, `AKIA...`, `ghp_...`, `xoxb-...`, `Bearer ...`, JWTs), email addresses, phone/account numbers, and role-labeled names (`Patient Name:`, `Client Name:`, `Customer ID:`, `Employee Name:`) into `[SECRET]`, `[EMAIL]`, `[PHONE/NUMBER]`, and `[IDENTIFIER]`.
- **Server-Only API Keys**: `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, and `WEBHOOK_URL` live exclusively in the Node.js backend (`server/index.ts`) and are never exposed to client bundles.
- **No Persistent Audio or Surveillance**: Microphone capture is strictly Push-to-Talk with a visible `MIC ON` indicator. There is zero background listening, transcript storage, face recognition, or bystander identification.
- **Content-Free Audit Log**: Audit timestamps record action metadata and risk classifications (`DRAFT_REQUEST`, `CARD_VALIDATED_3LINE`, `EXECUTION_BLOCKED`, `RETAIL_REVERTED`) without storing raw conversation transcripts.
- **Honest Wipe Scope**: Holding the kill switch for `1.2s` (or triggering `LONG_PRESS_EVENT` on the G2 temple) purges browser memory, active drafts, undo timers, and backend in-memory queues (`POST /api/wipe`) and shuts down the active glasses container. It transparently states that it cannot delete external webhook messages or upstream LLM provider logs after transmission.

---

## 6. What Is Genuinely Live vs. Prototype/Demo

| Capability | Implementation Reality |
| :--- | :--- |
| **Even Hub SDK Container & Event Wiring** | **Live SDK Integration** (`@evenrealities/even_hub_sdk@0.0.16`). Container validation (`validateEvenHubPageContainer`) runs on every card update; native WebView bridge activates inside Even App `>= 2.2.10`. |
| **AI Card Generation (`/api/draft`)** | **Live Server-Side AI** when `GEMINI_API_KEY` (`gemini-4-hydrogen` with structured JSON `responseSchema`) or `OPENROUTER_API_KEY` is present; falls back to an **explicitly labeled** Deterministic Domain Policy Engine when no key is configured. |
| **Pre-Model Redaction & Schema Validation** | **Live & Unit-Tested** in both client preview and backend `/api/draft` & `/api/confirm` endpoints. |
| **Confirmation Gate & Unconfirmed Block** | **Live Backend Enforcement** (`POST /api/confirm` returns `HTTP 403` when `confirmed: false` and `HTTP 422` when `HIGH`/`URGENT` risk is unacknowledged). |
| **External Webhook Dispatch** | **Live HTTP POST** when `WEBHOOK_URL` is configured in `.env` (status: `WEBHOOK_DISPATCHED`); otherwise records honestly to the server in-memory queue (`RECORDED_LOCAL_QUEUE`). |
| **Retail Voice-to-Ledger & 10s Undo** | **Live Server In-Memory Ledger** (`/api/retail/commit` & `/api/retail/undo`) with configurable shrinkage gate (`HTTP 422`) and 10-second reversal window. Does not fake an external Google Sheets write. |
| **Healthcare, Legal, Field, Hospitality** | **Synthetic / Demo Playbooks** using sample data and domain safety filters. |

---

## 7. Business & Product Positioning

**EYE-N.** is a shared contextual decision-support platform for enterprise smart glasses rather than seven disconnected single-purpose apps:
- **Initial Target Segments**: (1) DevOps & SRE on-call teams handling high-severity incidents; (2) Retail & warehouse inventory associates performing hands-free cycle counts; (3) Field service technicians executing lockout-tagout checklists.
- **Pricing Hypothesis** *(hypothesis for validation, not established revenue)*: B2B SaaS per-seat subscription ($29–$49 / wearer / month) bundled with enterprise webhook/SSO connectors and custom policy playbooks.

---

## 8. Setup, Run & Verification Instructions

### Prerequisites
- Node.js `>= 20.0.0` (tested on Node.js 22)
- npm

### 1. Install & Configure
```bash
npm install
cp .env.example .env
```
Optional environment variables in `.env`:
- `GEMINI_API_KEY=` — Enables live Google Gemini (`gemini-4-hydrogen`) structured card generation.
- `OPENROUTER_API_KEY=` — Enables live OpenRouter (`anthropic/claude-3.5-sonnet`) generation.
- `WEBHOOK_URL=` — Optional Slack/Telegram/custom webhook URL for live confirmed action dispatch.
- `PORT=3000` — Unified full-stack server port (default `3000`).

### 2. Run Full-Stack Server (Express API + Vite Frontend on Port 3000)
```bash
npm run dev
```
Open `http://localhost:3000`.

### 3. Run Unit Tests, Typecheck & Production Build
```bash
npm test          # Runs 6 unit test suites via tsx --test src/utils/engine.test.ts
npm run lint      # Runs tsc --noEmit
npm run build     # Compiles TypeScript and builds production Vite bundle into dist/
```

### 4. Native Even Realities G2 Deployment Workflow
1. Build the production web bundle (`npm run build`) or host the full-stack server over HTTPS reachable by the Even App mobile host.
2. Ensure **Even App `v2.2.10` or later** is installed on the paired phone with Even G2 glasses connected via BLE.
3. Package or register the WebView entry URL and `app.json` manifest using the official Even Hub developer portal / `.ehpk` packaging workflow.
4. When opened inside the Even App WebView (`window.flutter_inappwebview`), `waitForEvenAppBridge()` automatically connects, registers the `576 × 288` startup containers (`createStartUpPageContainer`), and binds physical temple `CLICK_EVENT`, `DOUBLE_CLICK_EVENT`, `LONG_PRESS_EVENT`, and contextual menu actions.

---

## 9. Heads Up Hackathon Compliance & Development History Disclosure

- **Tracks Entered**:
  - **Primary Track**: `04 · AI Assistants & Work` (Claude / OpenRouter / Gemini / Google Workspace / Notion operational workflows)
  - **Secondary Track & Special Prize**: `01 · Messaging & News` + **Best Telegram Integration** (Telegram & Slack DevOps incident intake, secret redaction, and one-tap confirmed escalation dispatch)
- **What Existed Before Nov 23, 2026 vs. Built During the Hackathon**:
  - **Pre-existing before Nov 23, 2026**: Only standard open-source npm packages (`@evenrealities/even_hub_sdk`, `express`, `cors`, `vite`, `typescript`, `@google/genai`). Zero application code existed prior to Nov 23, 2026.
  - **Built 100% during the Hackathon (Nov 23–29, 2026)**: All `EYE-N.` source code (`src/main.ts`, `src/style.css`, `src/utils/engine.ts`, `src/utils/evenBridge.ts`, `src/utils/engine.test.ts`, `server/index.ts`, `app.json`), the 576×288 Even G2 monochrome card interface, pre-model redaction engine, strict 3-line `LumenCard` validator, domain safety invariants across 7 workplace modes, Retail >20% shrinkage gate with 10-second undo, and automated unit tests.
- **API & SDK Feature Requests (Optional Hackathon Feedback)**:
  1. `@evenrealities/even_hub_sdk`: Native 16kHz PCM / Opus WebSocket framing helper on `AudioEvent` for one-line streaming to Whisper/STT servers.
  2. `@evenrealities/even_hub_sdk`: Firmware-level countdown bar property on `TextContainerProperty` for time-boxed actions (e.g., 10-second Retail Undo and 1.2s Hold-to-Wipe).
  3. `@evenrealities/even_hub_sdk`: Normalized step delta values on `SCROLL_TOP_EVENT` / `SCROLL_BOTTOM_EVENT` from the R1 Ring.
  4. Even Hub Platform: Pairing-code webhook bridge for binding a Telegram Bot / channel directly to an active G2 session without WebView OAuth popups.
  5. `@evenrealities/evenhub-simulator`: Headless CLI snapshot dump (`--dump-json` / `--dump-png`) for automated CI testing.
