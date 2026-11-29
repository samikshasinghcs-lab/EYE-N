# EYE-N. — DoraHacks Submission Kit (Copy-Paste Ready for Phone)

Everything below is formatted so you can submit directly from your phone browser on DoraHacks without needing a laptop, physical G2 glasses, GitHub Codespaces, or Termux.

---

## 1. Tracks to Select on DoraHacks
- **Primary Track**: `04 · AI Assistants & Work` (Claude / OpenRouter / Gemini / Google Workspace / Notion workflows)
- **Secondary Track (up to 2 allowed)**: `01 · Messaging & News` + **Special Prize: Best Telegram Integration** (Telegram / Slack DevOps incident intake, redaction, and confirmed escalation reply)

---

## 2. Project Name & Tagline
- **Project Name**: `EYE-N.`
- **Tagline**: `See it. Solve it. Send it.`

---

## 3. Short Description (Copy-Paste into DoraHacks "Description" Box)

**The Problem**  
Frontline engineers, on-call SREs, retail inventory associates, and field technicians work in hands-busy environments where pulling out a phone to read Telegram/Slack alerts, check discount floors, or log stock counts breaks focus and risks leaking secrets or PII to third-party LLMs.

**Who It Is For**  
1. DevOps & incident-response teams triaging production alerts from Telegram and Slack.  
2. Retail & warehouse teams performing hands-free voice-to-ledger cycle counts.  
3. Sales reps & field service technicians needing instant policy guardrails at a glance.

**How It Works ("Read and Write" on Even G2)**  
EYE-N. follows one strict rule for the Even G2 576×288 green monochrome display: **One context. One useful card. One human decision.**  
1. **Read & Redact**: The wearer speaks a short cue (Push-to-Talk via `bridge.audioControl(true, AudioInputSource.Glasses)`) or receives an incident cue from Telegram/Slack. Before hitting the AI backend, EYE-N.'s redaction engine masks API keys (`[SECRET]`), emails (`[EMAIL]`), phone numbers (`[PHONE/NUMBER]`), and client/patient names (`[IDENTIFIER]`).  
2. **Solve (Strict 3-Line Card)**: The backend proxies the redacted cue to the LLM (Gemini / OpenRouter Claude) and validates the response into a strict 3-line `LumenCard` (max 44 chars/line, validated by `validateEvenHubPageContainer` from `@evenrealities/even_hub_sdk@0.0.16`).  
3. **Write (One-Tap / Ring Confirmation)**: The wearer confirms with a single **Temple TAP / R1 Ring click** (`OsEventTypeList.CLICK_EVENT`), cancels with a **2× TAP** (`DOUBLE_CLICK_EVENT`), or wipes the session with a **Temple HOLD** (`LONG_PRESS_EVENT`). Consequential actions (like dispatching a Telegram/Slack incident escalation or committing a retail ledger row with >20% shrinkage) are blocked (`HTTP 403` / `HTTP 422`) until human confirmation is given.

---

## 4. Development History Disclosure (Required by Rules)
*Copy-paste or keep in README (already added to README.md):*
- **Built during the Heads Up Hackathon (Nov 23–29, 2026)**: The entire `EYE-N.` application—including the 576×288 Even G2 UI, `@evenrealities/even_hub_sdk@0.0.16` bridge (`src/utils/evenBridge.ts`), pre-model privacy redaction engine, 3-line `LumenCard` schema validator, domain safety invariants, 7 workplace modes, Express backend API (`server/index.ts`), Retail >20% shrinkage gate with 10-second undo, and automated unit test suite (`src/utils/engine.test.ts`)—was created during the Nov 23–29, 2026 hackathon build week.
- **Pre-existing open-source libraries used**: `@evenrealities/even_hub_sdk`, `express`, `vite`, `@google/genai`, and Node.js built-in test runner.

---

## 5. Optional: 5 SDK & API Feature Requests (Copy-Paste into DoraHacks)
*(The hackathon rules invite up to 5 feature requests for the APIs/SDK used)*
1. **Even Hub SDK (`@evenrealities/even_hub_sdk`) — Native Streaming Audio Chunks to WebSocket**: Direct WebM/Opus or 16kHz PCM framing helper in `AudioEvent` for one-line streaming into Whisper / Gemini Live speech-to-text endpoints.
2. **Even Hub SDK — Built-in Countdown / Progress Bar Primitive**: A native lightweight timer bar property on `TextContainerProperty` so time-critical actions (like our 10-second Retail Ledger Undo or 1.2s Hold-to-Wipe) can animate smoothly on the G2 firmware without repeated BLE container upgrades.
3. **Even Hub SDK — R1 Ring Scroll Delta Granularity**: Expose normalized step deltas on `SCROLL_TOP_EVENT` / `SCROLL_BOTTOM_EVENT` so multi-mode enterprise switchers can scrub through 7 workplace modes with tactile detents.
4. **Telegram Bot / Mini App Webhook Bridge for G2**: Official pairing-code helper in Even Hub for linking a Telegram chat/channel webhook directly to a wearer's active G2 session without WebView OAuth popups.
5. **Even Hub Simulator — Headless CI/CD Assertion Mode**: A CLI flag on `@evenrealities/evenhub-simulator` to dump the current 576×288 container state as JSON or PNG for automated GitHub Actions verification.
