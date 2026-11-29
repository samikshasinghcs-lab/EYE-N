# EYE-N. — 3-Minute Hackathon Demo Script & Submission Checklist

**Tagline:** *See it. Solve it. Send it.*  
**Core Principle:** *One context. One useful card. One human decision.*

---

## ⏱️ 3-Minute Judge Demo Script

### 0:00 – 0:30 · Problem & Hardware-Native Vision (30s)
1. Point to the **576 × 288 Even G2 green monochrome micro-OLED viewport** at the top center.
2. Explain: *"Frontline engineers, retail associates, and field technicians lose focus and safety when reaching for a phone. EYE-N. is not a chatbot squeezed into glasses—it takes one voice or webhook context, redacts sensitive secrets before hitting the model, renders one strict 3-line card (max 44 chars/line) validated by `@evenrealities/even_hub_sdk`, and waits for one human decision via temple gesture."*

### 0:30 – 1:25 · Primary Live Demo: DevOps Incident Runbook (55s)
1. Keep **01 DEVOPS RUNBOOK** selected.
2. Highlight the input cue containing a leaked API secret (`sk-live-9876543210abcdef`) and engineer email (`devops@company.com`).
3. Point to the **Pre-Model Redaction Preview** directly below the input: `2 masked (SECRET, EMAIL)` showing `[SECRET]` and `[EMAIL]` before any network transmission.
4. Click **✦ Generate card**.
5. Point out the response latency badge (`ms · Schema Valid`), the 3-line card rendered inside the 576×288 G2 frame with explicit cause uncertainty (`Cause (est): ...`), blast radius, and rollback cue.
6. Click **Test unconfirmed block** first to prove the backend rejects unconfirmed execution (`HTTP 403 EXECUTION BLOCKED BY CONFIRMATION GATE`).
7. Now click **Temple TAP · Confirm** (or **✓ Confirm action**). Show the verified receipt appearing in the **Confirmed Action Queue** (`RECORDED_LOCAL_QUEUE` or `WEBHOOK_DISPATCHED` when `WEBHOOK_URL` is configured) and the content-free metadata entry in **Audit events**.

### 1:25 – 2:10 · Live Workflow 2: Retail Voice-to-Ledger + 20% Shrinkage Gate & 10s Undo (45s)
1. Scroll to the **Retail Voice-to-Ledger** panel (`SKU 402 · expected 20 · counted 14 · damaged 2`).
2. Note the configurable variance threshold (`20%` default). Click **Validate count** to show the `30.0%` shrinkage variance calculation.
3. Click **Commit ledger row** *without* manager sign-off—show the `HTTP 422 LEDGER COMMIT BLOCKED` gate.
4. Check **Manager sign-off override**, then click **Commit ledger row**. Point out the new `COMMITTED` row in the ledger table and the live 10-second countdown on **↶ Undo (10s)**.
5. Click **↶ Undo** within 10 seconds—show the row immediately flip to `REVERTED` with a `REVERTED` audit stamp.

### 2:10 – 2:40 · Multi-Mode Architecture & Domain Safety Invariants (30s)
1. Click **02 SALES GUARD**: Show the live `12%` discount floor lock blocking a `25%` customer request and requiring Deal-Desk approval.
2. Click **04 SBAR HANDOVER (Synthetic)**: Show `Patient Name: John Doe` automatically masked to `[IDENTIFIER]`, keeping only `Bed 12B`, with zero AI diagnosis or dosing.
3. Click **06 FIELD SERVICE** & **07 ALLERGEN GUARD**: Show the mandatory Lockout-Tagout power isolation gate and the `"Ask chef · Never claim safe"` invariant.

### 2:40 – 3:00 · Observable Trust & Temple HOLD Session Wipe (20s)
1. Click **◉ Push to Talk** to show the hardware `MIC ON · CAPTURING WEARER VOICE` indicator.
2. Check **Simulate upstream failure** and click **✦ Generate card** to show graceful failure handling with zero unconfirmed execution.
3. Click **Temple HOLD · Wipe** (or hold the red **Hold 1.2s · Wipe session** button). Show the full `SESSION WIPED.` screen that clears transient browser memory and backend session queues while transparently stating its honest scope.

---

## ✅ Final Hackathon Submission Checklist

- [x] **Native Even G2 SDK Wiring**: `@evenrealities/even_hub_sdk@0.0.16` integrated with `CreateStartUpPageContainer`, `TextContainerProperty`, `TextContainerUpgrade`, `MenuContainerProperty`, `validateEvenHubPageContainer`, `audioControl`, and `OsEventTypeList` (`CLICK_EVENT`, `DOUBLE_CLICK_EVENT`, `LONG_PRESS_EVENT`).
- [x] **Hardware Display Constraints**: 576 × 288 micro-OLED green monochrome layout, strict 3-line `LumenCard` schema, max 44 characters per line, brightness level `4`.
- [x] **Pre-Model Redaction**: Automatic masking of `[SECRET]`, `[EMAIL]`, `[PHONE/NUMBER]`, and role-labeled `[IDENTIFIER]` before LLM calls.
- [x] **Server-Side AI Pipeline**: `@google/genai` (`gemini-4-hydrogen`) + OpenRouter Claude support + explicitly labeled deterministic domain policy fallback.
- [x] **Human Confirmation & Safety Gates**: Unconfirmed actions rejected with `HTTP 403`; unacknowledged HIGH/URGENT actions rejected with `HTTP 422`; Retail >20% shrinkage blocked without manager override (`HTTP 422`).
- [x] **Honest Integration Status**: Distinguishes `RECORDED_LOCAL_QUEUE` from `WEBHOOK_DISPATCHED` and never fakes external Google Sheets or Slack writes.
- [x] **Automated Tests & Build Verification**: 6/6 unit tests passing via `tsx --test src/utils/engine.test.ts` and clean TypeScript + Vite production build (`npm run build`).
