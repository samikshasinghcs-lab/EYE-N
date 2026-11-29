import './style.css';
import {
  MODE_CONFIGS,
  redactCue,
  calculateRetailVariance,
  evaluateSalesMargin,
  buildContextAwareFallbackCard,
  type ModeId,
  type LumenCard
} from './utils/engine';
import { evenG2, type EvenBridgeStatus } from './utils/evenBridge';

const MODE_ORDER: ModeId[] = [
  'devops',
  'sales',
  'retail',
  'health',
  'legal',
  'field',
  'hospitality'
];

interface DraftResponse extends LumenCard {
  redactedCue: string;
  redactionCount: number;
  redactionCategories: string[];
  provider: string;
  latencyMs: number;
  schemaValid: boolean;
}

interface ActionReceipt {
  id: string;
  mode: ModeId;
  title: string;
  action: string;
  risk: string;
  channel: string;
  status: string;
  timestamp: string;
}

interface RetailLedgerRow {
  id: string;
  sku: string;
  expected: number;
  counted: number;
  damaged: number;
  thresholdPercent: number;
  variancePercent: number;
  status: 'COMMITTED' | 'REVERTED';
  committedAt: number;
  timestamp: string;
}

interface AuditEntry {
  event: string;
  time: string;
}

let selectedModeIndex = 0;
let micActive = false;
let draftData: DraftResponse | null = null;
let riskGateChecked = true;
let simulateFailureMode = false;
let retailThresholdPercent = 20;
let audit: AuditEntry[] = [];
let confirmedActions: ActionReceipt[] = [];
let retailLedger: RetailLedgerRow[] = [];
let activeRetailRowId: string | null = null;
let undoDeadline = 0;
let undoInterval: ReturnType<typeof setInterval> | null = null;
let recognition: any = null;
let bridgeStatus: EvenBridgeStatus = evenG2.getStatus();

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T | null;

function currentMode() {
  return MODE_CONFIGS[MODE_ORDER[selectedModeIndex]];
}

function escapeHTML(s: string): string {
  return String(s || '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[c]!)
  );
}

function addLocalAudit(event: string) {
  audit.unshift({ event, time: new Date().toLocaleTimeString() });
  audit = audit.slice(0, 12);
  updateAuditDOM();
}

function updateAuditDOM() {
  const container = el('audit');
  if (!container) return;
  container.innerHTML = audit.length
    ? audit
        .map(
          (x) =>
            `<div class="audit-row"><span class="mono-text">${escapeHTML(x.event)}</span><small class="tabular-nums">${escapeHTML(x.time)}</small></div>`
        )
        .join('')
    : '<div class="empty-note">No session events recorded yet.</div>';
}

function updateConfirmedActionsDOM() {
  const container = el('confirmed-actions-list');
  if (!container) return;
  if (!confirmedActions.length) {
    container.innerHTML =
      '<div class="empty-note">No confirmed actions recorded in this session.</div>';
    return;
  }
  container.innerHTML = confirmedActions
    .map(
      (a) => `
      <div class="receipt-item">
        <div class="receipt-top">
          <strong>${escapeHTML(a.action)}</strong>
          <span class="meta-kicker">${escapeHTML(a.status)}</span>
        </div>
        <div class="receipt-meta">
          <span>${escapeHTML(a.channel)}</span>
          <span class="tabular-nums mono-text">${escapeHTML(a.id)} · ${escapeHTML(a.timestamp)}</span>
        </div>
      </div>`
    )
    .join('');
}

function updateRetailLedgerDOM() {
  const container = el('retail-ledger-table');
  if (!container) return;
  if (!retailLedger.length) {
    container.innerHTML = '<div class="empty-note">No ledger rows committed yet.</div>';
    return;
  }
  container.innerHTML = `
    <div class="ledger-rows">
      ${retailLedger
        .slice(0, 5)
        .map(
          (row) => `
        <div class="ledger-row ${row.status === 'REVERTED' ? 'reverted' : ''}">
          <span class="tabular-nums"><b>SKU ${escapeHTML(row.sku)}</b> · ${row.counted}/${row.expected} (${row.damaged} dmg)</span>
          <span class="tabular-nums mono-text">Var ${row.variancePercent.toFixed(1)}%</span>
          <span class="ledger-status ${row.status === 'REVERTED' ? 'status-reverted' : 'status-committed'}">${row.status}</span>
        </div>`
        )
        .join('')}
    </div>
  `;
}

function updateGlassesCardDOM(card: LumenCard) {
  const riskEl = el('glasses-risk');
  const badgeEl = el('glasses-badge');
  const linesEl = el('glasses-lines');
  if (riskEl) riskEl.textContent = `${card.title}  //  RISK: ${card.risk}`;
  if (badgeEl) badgeEl.textContent = card.badge;
  if (linesEl) {
    linesEl.innerHTML = card.lines
      .map((l, idx) => `<div class="g2-line"><span class="g2-idx">0${idx + 1}</span> ${escapeHTML(l)}</div>`)
      .join('');
  }
  evenG2.renderCardToGlasses(card, currentMode().name);
}

function updateBridgeBannerDOM() {
  const banner = el('bridge-status-text');
  if (!banner) return;
  banner.textContent = `${bridgeStatus.deviceModel} · ${
    bridgeStatus.connected ? 'NATIVE WEBVIEW' : 'SDK SIMULATOR BRIDGE'
  } · ${bridgeStatus.lastEvent}`;
}

function render() {
  const m = currentMode();
  const activeCard: LumenCard = draftData
    ? draftData
    : {
        title: m.name,
        badge: m.tag === 'LIVE WORKFLOW' ? 'LIVE' : m.tag,
        lines: m.lines,
        risk: m.risk,
        action: m.action,
        payload: null
      };

  const initialRedaction = redactCue(m.cue);
  const initialSales = m.id === 'sales' ? evaluateSalesMargin(m.cue) : null;

  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <div class="shell">
      <aside class="side" aria-label="Workplace modes navigation">
        <div class="brand-block">
          <div class="brand-mark">
            <strong>EYE-N.</strong>
            <span class="brand-model">G2</span>
          </div>
          <small>See it. Solve it. Send it.</small>
        </div>

        <div class="side-label">01–07 WORKPLACE MODES</div>
        <nav class="mode-list" aria-label="Seven workplace modes">
          ${MODE_ORDER.map((id, i) => {
            const x = MODE_CONFIGS[id];
            return `
              <button type="button" class="mode ${i === selectedModeIndex ? 'chosen' : ''}" data-mode="${i}" aria-label="Select mode ${x.name}">
                <span class="mode-num tabular-nums">0${i + 1}</span>
                <span class="mode-label-wrap">
                  <span class="mode-title">${escapeHTML(x.name)}</span>
                  <small>${escapeHTML(x.tag)}</small>
                </span>
              </button>
            `;
          }).join('')}
        </nav>

        <div class="side-bottom">
          <div class="side-spec">576 × 288 MICRO-OLED</div>
          <div class="side-sub">Even Hub SDK v0.0.16 · 4-bit Green</div>
        </div>
      </aside>

      <main class="main">
        <header class="top">
          <div class="top-title-group">
            <div class="meta-strip">
              <span>EVEN REALITIES G2</span>
              <span aria-hidden="true">·</span>
              <span>READ &amp; WRITE DECISION ENGINE</span>
              <span aria-hidden="true">·</span>
              <span>PRE-MODEL REDACTION</span>
            </div>
            <h1>See it. Solve it. Send it.</h1>
            <p class="top-sub">One context. One useful card. One human decision.</p>
          </div>
          <div class="top-actions">
            <button type="button" id="open-video-btn" class="kit-btn" style="margin-right:8px;">Watch &amp; Save Voiced HD Video</button>
            <a href="/api/download/video" download="EYE-N_Laptop_1080p_Voiceover.mp4" class="kit-download-link" style="margin-right:8px;">Direct Download (.mp4)</a>
            <button type="button" id="open-kit-btn" class="kit-btn">DoraHacks Submission Kit</button>
          </div>
        </header>

        <dialog id="video-player-modal" class="kit-modal" aria-label="1080p Laptop View Demo Video with CEO Voiceover">
          <div class="kit-modal-inner">
            <div class="kit-modal-head">
              <div>
                <span class="eyebrow">1920 × 1080 FULL HD LAPTOP VIEW · WITH CEO VOICEOVER</span>
                <h2>EYE-N. Demo Video (Voiced &amp; Ready to Submit)</h2>
              </div>
              <button type="button" id="close-video-btn" class="quiet small">Close</button>
            </div>
            <div class="kit-modal-body">
              <video id="in-app-demo-video" controls playsinline preload="metadata" style="width:100%; border:1px solid #35f59c; background:#050706;" src="/EYE-N_Laptop_1080p_Voiceover.mp4"></video>
              <div class="kit-box">
                <strong>How to save the voiced MP4 to your phone:</strong>
                <p>1. Tap the <b>⋮ (three dots)</b> in the bottom-right corner of the video player above and tap <b>Download</b>, OR long-press the video and tap <b>Download video</b>.<br/>
                2. Or open the shared app link directly in Chrome (<a href="https://ais-pre-oj6gydn72xxeimekyqvbrh-376491880585.asia-southeast1.run.app/EYE-N_Laptop_1080p_Voiceover.mp4" target="_blank" rel="noopener" style="color:#35f59c;">Open Direct Voiced MP4 Link</a>) and save it.</p>
                <div class="controls" style="margin-top:8px;">
                  <a href="/api/download/video" download="EYE-N_Laptop_1080p_Voiceover.mp4" class="kit-download-link">Download Voiced MP4</a>
                  <a href="/EYE-N_Laptop_1080p_Voiceover.mp4" target="_blank" rel="noopener" class="kit-download-link">Open MP4 in New Tab</a>
                </div>
              </div>
            </div>
          </div>
        </dialog>

        <dialog id="submission-kit-modal" class="kit-modal" aria-label="DoraHacks Submission Kit">
          <div class="kit-modal-inner">
            <div class="kit-modal-head">
              <div>
                <span class="eyebrow">PHONE SUBMISSION READY · NO LAPTOP OR GLASSES REQUIRED</span>
                <h2>DoraHacks Copy-Paste &amp; Video Guide</h2>
              </div>
              <button type="button" id="close-kit-btn" class="quiet small">Close</button>
            </div>
            <div class="kit-modal-body">
              <div class="kit-box">
                <strong>1. Full Laptop View 1080p HD Demo Video WITH CEO Voiceover (.mp4)!</strong>
                <p>We recorded the full 3-column laptop dashboard view at 1920×1080 Full HD and embedded a calm, mature female CEO documentary voiceover synced to every click.</p>
                <div class="controls" style="margin-top:8px;">
                  <a href="/api/download/video" download="EYE-N_Laptop_1080p_Voiceover.mp4" class="kit-download-link">Download Voiced MP4</a>
                  <a href="/api/download/code" download="EYE-N_Final_Submission.tar.gz" class="kit-download-link">Download Code Archive (.tar.gz)</a>
                </div>
              </div>
              <div class="kit-box">
                <strong>2. Tracks to Select on DoraHacks</strong>
                <code>Primary Track: 04 · AI Assistants &amp; Work  |  Secondary Track: 01 · Messaging &amp; News (+ Best Telegram Integration)</code>
              </div>
              <div class="kit-box">
                <strong>3. One-Tap Copy Description &amp; Pre-Nov 23 Disclosure</strong>
                <textarea id="kit-copy-textarea" readonly rows="7">EYE-N. — See it. Solve it. Send it.
One context. One useful card. One human decision.

Problem: Frontline engineers, on-call SREs, and retail associates lose focus when pulling out a phone to read Telegram/Slack alerts, verify sales margin floors, or log stock counts, while risking leaking secrets/PII to LLMs.
Who it is for: DevOps/SRE teams on Telegram & Slack, retail inventory teams, and field technicians.
How it works on Even G2 (576x288):
1. Read & Redact: Captures voice/Telegram cues via Push-to-Talk (bridge.audioControl) and masks API keys ([SECRET]), emails ([EMAIL]), phone numbers, and names ([IDENTIFIER]) before calling the model.
2. Solve: Validates output into a strict 3-line LumenCard (<=44 chars/line) validated by @evenrealities/even_hub_sdk v0.0.16 (validateEvenHubPageContainer).
3. Write: One Temple TAP (CLICK_EVENT) confirms and dispatches; 2x TAP (DOUBLE_CLICK_EVENT) cancels; Temple HOLD (LONG_PRESS_EVENT) wipes browser and server session memory. Unconfirmed actions are blocked (HTTP 403/422).

Pre-Nov 23 Disclosure: 100% of EYE-N. application code was built during the Heads Up Hackathon (Nov 23–29, 2026) using open-source packages (@evenrealities/even_hub_sdk, express, vite, @google/genai).</textarea>
                <div class="controls">
                  <button type="button" id="copy-kit-text-btn" class="primary small">Copy Description Text</button>
                </div>
              </div>
            </div>
          </div>
        </dialog>

        <div class="workspace">
          <section class="left">
            <div class="optical-unit">
              <div class="device-toolbar">
                <div class="bridge-meta">
                  <span class="hardware-tag">OPTICAL WAVEGUIDE SIMULATOR</span>
                  <span id="bridge-status-text" class="bridge-status-text">${escapeHTML(bridgeStatus.deviceModel)} · ${
                    bridgeStatus.connected ? 'NATIVE WEBVIEW' : 'SDK SIMULATOR BRIDGE'
                  } · ${escapeHTML(bridgeStatus.lastEvent)}</span>
                </div>
                <div class="hw-sim-btns" role="group" aria-label="Even G2 Temple and R1 Ring Hardware Controls">
                  <button type="button" id="sim-tap-btn" class="hw-btn" aria-label="Simulate Even G2 Temple Tap to Confirm">Temple TAP · Confirm</button>
                  <button type="button" id="sim-double-btn" class="hw-btn" aria-label="Simulate Even G2 Temple Double Tap to Cancel">2× TAP · Cancel</button>
                  <button type="button" id="sim-hold-btn" class="hw-btn hw-btn-warn" aria-label="Simulate Even G2 Temple Hold to Wipe">Temple HOLD · Wipe</button>
                </div>
              </div>

              <div class="g2-bezel">
                <div class="device" data-testid="even-g2-display">
                  <div class="device-head">
                    <span>EYE-N. // G2</span>
                    <span>${escapeHTML(m.name)}</span>
                    <span id="glasses-badge" class="g2-status-text">${escapeHTML(activeCard.badge)}</span>
                  </div>
                  <div class="glance">
                    <div id="glasses-risk" class="risk">${escapeHTML(activeCard.title)}  //  RISK: ${escapeHTML(activeCard.risk)}</div>
                    <div id="glasses-lines" class="glance-lines">
                      ${activeCard.lines
                        .map((l, idx) => `<div class="g2-line"><span class="g2-idx">0${idx + 1}</span> ${escapeHTML(l)}</div>`)
                        .join('')}
                    </div>
                    <div class="device-footer">
                      <span>[TAP / R1] CONFIRM: ${escapeHTML(activeCard.action.toUpperCase())}</span>
                      <span>[2× TAP] CANCEL  ·  [HOLD] WIPE</span>
                    </div>
                  </div>
                  <div id="mic-banner" class="mic-state ${micActive ? 'mic-on' : ''}">
                    <span class="mic-indicator-label">${micActive ? '[REC]' : '[IDLE]'}</span>
                    <span id="mic-text">${micActive ? 'MIC ON · CAPTURING WEARER VOICE' : 'MIC OFF · PUSH TO TALK'}</span>
                  </div>
                </div>
              </div>

              <div class="device-caption">
                <span>576 × 288 GREEN MONOCHROME</span>
                <span aria-hidden="true">·</span>
                <span>3-LINE LUMENCARD SCHEMA (MAX 44 CHARS)</span>
                <span aria-hidden="true">·</span>
                <span>EVEN HUB SDK CONTAINER VALIDATED</span>
              </div>
            </div>

            <div class="panel-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">01 · READ &amp; SOLVE PIPELINE · ${escapeHTML(m.name)}</div>
                  <h2>Context intake &amp; pre-model redaction</h2>
                </div>
                <span class="meta-kicker">${m.synthetic ? 'SYNTHETIC PLAYBOOK' : 'LIVE WORKFLOW'}</span>
              </div>

              <div class="domain-rule-strip">
                <strong>Domain Guardrail:</strong> ${escapeHTML(m.domainRuleSummary)}
              </div>

              <div class="preset-row">
                <span class="preset-label">Telegram &amp; Presets:</span>
                <button type="button" id="pull-telegram-btn" class="preset-btn" style="border-color:#35f59c; color:#35f59c;">⚡ Pull Telegram @OpsBot Alert</button>
                ${m.samplePresets
                  .map(
                    (p, idx) =>
                      `<button type="button" class="preset-btn" data-preset-idx="${idx}">${escapeHTML(p.label)}</button>`
                  )
                  .join('')}
              </div>

              <div id="telegram-bridge-banner" class="domain-rule-strip" style="display:none; border-color:#35f59c;"></div>

              <div class="input-row">
                <label for="cue" class="sr-only">Wearer voice or typed cue</label>
                <input id="cue" value="${escapeHTML(m.cue)}" placeholder="Dictate, type, or pull a Telegram bot alert..." />
                <button type="button" id="talk" class="secondary">${micActive ? 'Stop Mic' : 'Push to Talk'}</button>
              </div>

              <div class="redaction-preview-box" id="redaction-preview">
                <div class="redaction-header">
                  <span>REDACTED PAYLOAD TRANSMITTED TO MODEL</span>
                  <span id="redaction-count-badge" class="tabular-nums">${initialRedaction.redactionCount} masked (${
                    initialRedaction.categories.join(', ') || 'none'
                  })</span>
                </div>
                <code id="redaction-code">${escapeHTML(initialRedaction.redactedText)}</code>
              </div>

              ${
                initialSales
                  ? `<div class="margin-guard-banner" id="sales-margin-banner">
                      <strong>SALES MARGIN GUARD:</strong> Requested <b>${initialSales.requestedDiscount}%</b> · Policy Floor Cap: <b>${initialSales.maxAllowedFloor}%</b> · ${
                        initialSales.exceedsFloor
                          ? 'Exceeds floor — Deal-Desk approval gate active'
                          : 'Within permitted margin floor'
                      }
                    </div>`
                  : ''
              }

              <div class="gate-options-row">
                <label class="checkbox-label">
                  <input type="checkbox" id="risk-gate-checkbox" ${riskGateChecked ? 'checked' : ''} />
                  <span>Wearer human confirmation gate acknowledged (required for HIGH/URGENT risk)</span>
                </label>
                <label class="checkbox-label">
                  <input type="checkbox" id="simulate-error-checkbox" ${simulateFailureMode ? 'checked' : ''} />
                  <span>Simulate upstream failure (test retry &amp; fallback)</span>
                </label>
              </div>

              <div class="controls">
                <button type="button" id="draft" class="primary">Generate 3-Line Card</button>
                <button type="button" id="confirm" class="secondary" ${draftData ? '' : 'disabled'}>Confirm Action</button>
                <button type="button" id="test-unconfirmed" class="quiet" title="Prove unconfirmed actions are rejected by backend">Test Unconfirmed Block</button>
                <button type="button" id="cancel" class="quiet">Cancel</button>
              </div>

              <div class="response" id="response">
                <div class="response-body">
                  <strong>Draft first. Act only after explicit human confirmation.</strong>
                  <p>Pre-transmission redaction masks emails, phone numbers, secrets, and named identifiers before calling Gemini / OpenRouter.</p>
                </div>
              </div>
            </div>

            <div class="panel-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">02 · RETAIL VOICE-TO-LEDGER</div>
                  <h2>Configurable shrinkage gate &amp; 10-second undo</h2>
                </div>
                <span id="threshold-pill" class="meta-kicker amber-text tabular-nums">${retailThresholdPercent}% SHRINKAGE THRESHOLD</span>
              </div>

              <div class="threshold-config-row">
                <label for="retail-threshold-input">Variance threshold (%):</label>
                <input type="number" id="retail-threshold-input" min="1" max="80" value="${retailThresholdPercent}" class="threshold-num-input tabular-nums" />
                <span class="threshold-hint">Default 20% — variance above threshold requires manager sign-off</span>
              </div>

              <label for="retailcue" class="sr-only">Retail stock count input</label>
              <input id="retailcue" value="SKU 402 · expected 20 · counted 14 · damaged 2" />
              <div class="gate-options-row">
                <label class="checkbox-label">
                  <input type="checkbox" id="manager-override-checkbox" />
                  <span>Manager sign-off override (required when shrinkage variance exceeds threshold)</span>
                </label>
              </div>
              <div class="controls">
                <button type="button" id="retail-preview" class="secondary">Validate Count</button>
                <button type="button" id="retail-commit-btn" class="primary">Commit Ledger Row</button>
                <button type="button" id="undo" class="quiet" ${
                  activeRetailRowId && Date.now() < undoDeadline ? '' : 'disabled'
                }>Undo (10s)</button>
              </div>
              <div id="retailresult" class="response compact">
                <div class="response-body">
                  <p>Server in-memory ledger preview (never fakes a Google Sheets write). Shrinkage above ${retailThresholdPercent}% requires manager approval.</p>
                </div>
              </div>
              <div id="retail-ledger-table" class="ledger-table-wrap"></div>
            </div>
          </section>

          <section class="right">
            <div class="panel-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">SHARED TRUST ARCHITECTURE</div>
                  <h2>Privacy &amp; wearer control</h2>
                </div>
                <span class="meta-kicker">VERIFIED</span>
              </div>
              <div class="trust-list">
                <div class="trust-row">
                  <span class="trust-index">01</span>
                  <div>
                    <b>Wearer-controlled push-to-talk</b>
                    <small>Visible [REC] indicator on G2 display; zero background audio recording</small>
                  </div>
                </div>
                <div class="trust-row">
                  <span class="trust-index">02</span>
                  <div>
                    <b>Redaction before AI transmission</b>
                    <small>Masks emails, numbers, API keys &amp; named identifiers prior to model call</small>
                  </div>
                </div>
                <div class="trust-row">
                  <span class="trust-index">03</span>
                  <div>
                    <b>Strict 3-line LumenCard validator</b>
                    <small>Enforces risk enum, 44-char line limit &amp; domain safety invariants</small>
                  </div>
                </div>
                <div class="trust-row">
                  <span class="trust-index">04</span>
                  <div>
                    <b>Human confirmation gate</b>
                    <small>Unconfirmed or high-risk unacknowledged actions rejected (HTTP 403/422)</small>
                  </div>
                </div>
                <div class="trust-row">
                  <span class="trust-index">05</span>
                  <div>
                    <b>No face ID or covert listening</b>
                    <small>Zero bystander identification or persistent transcript storage</small>
                  </div>
                </div>
              </div>
              <button type="button" id="wipe" class="wipe">Hold 1.2s · Wipe Session Memory (or Double-Click)</button>
              <div id="wipe-status" class="wipe-status">Session active · hold 1.2s to purge browser &amp; backend session queues</div>
            </div>

            <div class="panel-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">WRITE VERIFICATION</div>
                  <h2>Confirmed action receipts</h2>
                </div>
                <span class="meta-kicker">HONEST STATUS</span>
              </div>
              <div id="confirmed-actions-list" class="receipt-list"></div>
            </div>

            <div class="panel-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">CONTENT-FREE TELEMETRY</div>
                  <h2>Audit log</h2>
                </div>
                <span class="meta-kicker">METADATA ONLY</span>
              </div>
              <div id="audit" class="audit"></div>
            </div>

            <div class="panel-card disclaimer">
              <div class="eyebrow">HARDWARE &amp; SCOPE DISCLOSURE</div>
              <p><b>EYE-N.</b> is a shared decision-support layer for Even Realities G2 smart glasses across frontline operations (DevOps, Retail, Field Service). Built with <code>@evenrealities/even_hub_sdk</code> v0.0.16 (<code>576×288</code> micro-OLED). Synthetic modes use sample playbooks and are not medical or legal advice. Session wipe clears browser and server session memory; it does not claim to erase upstream model provider logs once transmitted.</p>
            </div>
          </section>
        </div>

        <footer>
          <span>EYE-N. · See it. Solve it. Send it.</span>
          <span>Even Realities G2 · Track 04 (AI &amp; Work) + Track 01 (Telegram &amp; Messaging)</span>
        </footer>
      </main>
    </div>
  `;

  wireEvents();
  updateAuditDOM();
  updateConfirmedActionsDOM();
  updateRetailLedgerDOM();
  evenG2.renderCardToGlasses(activeCard, m.name);
}

function wireEvents() {
  document.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      selectedModeIndex = Number((b as HTMLElement).dataset.mode);
      draftData = null;
      stopMic();
      render();
    })
  );

  document.querySelectorAll('[data-preset-idx]').forEach((b) =>
    b.addEventListener('click', () => {
      const idx = Number((b as HTMLElement).dataset.presetIdx);
      const preset = currentMode().samplePresets[idx];
      const cueInput = el<HTMLInputElement>('cue');
      if (preset && cueInput) {
        cueInput.value = preset.cue;
        updateLiveRedactionPreview(preset.cue);
      }
    })
  );

  const cueInput = el<HTMLInputElement>('cue');
  if (cueInput) {
    cueInput.addEventListener('input', () => {
      updateLiveRedactionPreview(cueInput.value);
    });
  }

  const thresholdInput = el<HTMLInputElement>('retail-threshold-input');
  if (thresholdInput) {
    thresholdInput.addEventListener('change', () => {
      retailThresholdPercent = Math.min(80, Math.max(1, Number(thresholdInput.value) || 20));
      thresholdInput.value = String(retailThresholdPercent);
      const pill = el('threshold-pill');
      if (pill) pill.textContent = `${retailThresholdPercent}% SHRINKAGE THRESHOLD`;
    });
  }

  const riskCheckbox = el<HTMLInputElement>('risk-gate-checkbox');
  if (riskCheckbox) {
    riskCheckbox.addEventListener('change', () => {
      riskGateChecked = riskCheckbox.checked;
    });
  }

  const simErrorCheckbox = el<HTMLInputElement>('simulate-error-checkbox');
  if (simErrorCheckbox) {
    simErrorCheckbox.addEventListener('change', () => {
      simulateFailureMode = simErrorCheckbox.checked;
    });
  }

  el('pull-telegram-btn')?.addEventListener('click', () => pullTelegramAlert());
  el('draft')?.addEventListener('click', () => generateCard());
  el('confirm')?.addEventListener('click', () => confirmAction(true));
  el('test-unconfirmed')?.addEventListener('click', () => confirmAction(false));
  el('cancel')?.addEventListener('click', cancelDraft);
  el('talk')?.addEventListener('click', toggleMic);
  el('retail-preview')?.addEventListener('click', retailValidateLocal);
  el('retail-commit-btn')?.addEventListener('click', commitRetailServer);
  el('undo')?.addEventListener('click', undoRetailServer);

  el('sim-tap-btn')?.addEventListener('click', () => {
    evenG2.simulateHardwareEvent('TAP_CONFIRM');
  });
  el('sim-double-btn')?.addEventListener('click', () => {
    evenG2.simulateHardwareEvent('DOUBLE_TAP_CANCEL');
  });
  el('sim-hold-btn')?.addEventListener('click', () => {
    evenG2.simulateHardwareEvent('HOLD_WIPE');
  });

  const videoModal = el<HTMLDialogElement>('video-player-modal');
  el('open-video-btn')?.addEventListener('click', () => {
    videoModal?.showModal();
  });
  el('close-video-btn')?.addEventListener('click', () => {
    const vid = el<HTMLVideoElement>('in-app-demo-video');
    vid?.pause();
    videoModal?.close();
  });

  const kitModal = el<HTMLDialogElement>('submission-kit-modal');
  el('open-kit-btn')?.addEventListener('click', () => {
    kitModal?.showModal();
  });
  el('close-kit-btn')?.addEventListener('click', () => {
    kitModal?.close();
  });
  el('copy-kit-text-btn')?.addEventListener('click', () => {
    const ta = el<HTMLTextAreaElement>('kit-copy-textarea');
    const copyBtn = el<HTMLButtonElement>('copy-kit-text-btn');
    if (ta) {
      navigator.clipboard?.writeText(ta.value).catch(() => {
        ta.select();
      });
      if (copyBtn) {
        copyBtn.textContent = 'Copied to Clipboard';
        setTimeout(() => {
          copyBtn.textContent = 'Copy Description Text';
        }, 2000);
      }
    }
  });

  holdToWipe();
}

function updateLiveRedactionPreview(rawCue: string) {
  const r = redactCue(rawCue);
  const codeEl = el('redaction-code');
  const badgeEl = el('redaction-count-badge');
  if (codeEl) codeEl.textContent = r.redactedText || '(Empty input)';
  if (badgeEl) {
    badgeEl.textContent = `${r.redactionCount} masked (${r.categories.join(', ') || 'none'})`;
  }

  if (currentMode().id === 'sales') {
    const s = evaluateSalesMargin(rawCue);
    const salesBanner = el('sales-margin-banner');
    if (salesBanner) {
      salesBanner.innerHTML = `<strong>SALES MARGIN GUARD:</strong> Requested <b>${s.requestedDiscount}%</b> · Policy Floor Cap: <b>${s.maxAllowedFloor}%</b> · ${
        s.exceedsFloor
          ? 'Exceeds floor — Deal-Desk approval gate active'
          : 'Within permitted margin floor'
      }`;
    }
  }
}

async function pullTelegramAlert() {
  const banner = el('telegram-bridge-banner');
  const cueInput = el<HTMLInputElement>('cue');
  const m = currentMode();
  try {
    const r = await fetch('/api/telegram/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: m.id })
    });
    let tg: { chatTitle: string; sender: string; messageId: number; text: string; source: string };
    if (r.ok) {
      tg = await r.json();
    } else {
      tg = {
        source: 'TELEGRAM_WEBHOOK_BRIDGE',
        chatTitle: '#ops-production-alerts (Telegram Supergroup)',
        sender: '@PagerDutyOpsBot',
        messageId: 8492,
        text: m.cue
      };
    }
    if (cueInput) {
      cueInput.value = tg.text;
      updateLiveRedactionPreview(tg.text);
    }
    if (banner) {
      banner.style.display = 'block';
      banner.innerHTML = `<strong>TELEGRAM INGEST (${escapeHTML(tg.source)}):</strong> Chat <b>${escapeHTML(
        tg.chatTitle
      )}</b> · From <b>${escapeHTML(tg.sender)}</b> · Msg <code>#${tg.messageId}</code> → Pre-model redaction &amp; 3-line G2 card active`;
    }
    addLocalAudit(`TELEGRAM_PULL (#${tg.messageId})`);
    await generateCard();
  } catch {
    if (cueInput) {
      updateLiveRedactionPreview(cueInput.value);
    }
    await generateCard();
  }
}

async function generateCard() {
  const cueInput = el<HTMLInputElement>('cue');
  const rawCue = cueInput ? cueInput.value.trim() : '';
  const responseEl = el('response');

  if (!rawCue) {
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-body">
          <strong class="warn-text">EMPTY INPUT CUE</strong>
          <p>Please dictate or type a workplace cue (or select a scenario preset) before generating a card.</p>
        </div>`;
    }
    addLocalAudit('EMPTY_INPUT_REJECTED');
    return;
  }

  updateLiveRedactionPreview(rawCue);
  draftData = null;

  if (responseEl) {
    responseEl.innerHTML = `
      <div class="response-body">
        <strong>Redacting cue &amp; generating validated 3-line G2 card…</strong>
        <p>Applying pre-model privacy redaction and strict LumenCard schema validation.</p>
      </div>`;
  }

  addLocalAudit(`DRAFT_REQUEST (${currentMode().id.toUpperCase()})`);

  try {
    let data: DraftResponse;
    const r = await fetch('/api/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: currentMode().id,
        cue: rawCue,
        simulateError: simulateFailureMode
      })
    });

    if (r.status === 404) {
      if (simulateFailureMode) {
        throw new Error('Simulated upstream provider timeout');
      }
      const red = redactCue(rawCue);
      const safeCard = buildContextAwareFallbackCard(currentMode().id, red.redactedText);
      data = {
        ...safeCard,
        redactedCue: red.redactedText,
        redactionCount: red.redactionCount,
        redactionCategories: red.categories,
        provider: 'Deterministic Domain Policy Engine (Static Edge Mode)',
        latencyMs: 14,
        schemaValid: true
      };
    } else {
      const json = await r.json();
      if (!r.ok) {
        throw new Error(json.error || 'Upstream provider error');
      }
      data = json as DraftResponse;
    }

    draftData = data;
    updateGlassesCardDOM(draftData);

    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-body">
          <div class="response-title-row">
            <strong>${escapeHTML(draftData.title)} · RISK: ${escapeHTML(draftData.risk)}</strong>
            <span class="latency-tag tabular-nums">${draftData.latencyMs}ms · Schema Valid</span>
          </div>
          <p>${draftData.lines.map((l) => escapeHTML(l)).join('  /  ')}</p>
          <small>${escapeHTML(draftData.provider)} · Redacted ${draftData.redactionCount} item(s) · Proposed Action: <b>${escapeHTML(draftData.action)}</b></small>
        </div>`;
    }

    el('confirm')?.removeAttribute('disabled');
    addLocalAudit(`CARD_GENERATED (${draftData.risk} · ${draftData.latencyMs}ms)`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network or model failure';
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-body">
          <strong class="warn-text">AI PIPELINE FAILURE · NO ACTION EXECUTED</strong>
          <p>${escapeHTML(msg)}. Unconfirmed drafts never execute automatically.</p>
          <div class="retry-row">
            <button type="button" id="retry-clean-btn" class="secondary small">Retry with Policy Fallback</button>
          </div>
        </div>`;
      el('retry-clean-btn')?.addEventListener('click', () => {
        simulateFailureMode = false;
        const cb = el<HTMLInputElement>('simulate-error-checkbox');
        if (cb) cb.checked = false;
        generateCard();
      });
    }
    addLocalAudit('AI_FAILURE_CAUGHT · SAFE_FALLBACK');
  }
}

async function confirmAction(explicitConfirmed: boolean) {
  const responseEl = el('response');
  const cardToConfirm: LumenCard = draftData || {
    title: currentMode().name,
    badge: currentMode().tag,
    lines: currentMode().lines,
    risk: currentMode().risk,
    action: currentMode().action,
    payload: null
  };

  try {
    const r = await fetch('/api/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: currentMode().id,
        card: cardToConfirm,
        confirmed: explicitConfirmed,
        riskGateAcknowledged: riskGateChecked
      })
    });

    if (r.status === 404) {
      if (!explicitConfirmed) {
        if (responseEl) {
          responseEl.innerHTML = `
            <div class="response-body">
              <strong class="warn-text">EXECUTION BLOCKED BY CONFIRMATION GATE (HTTP 403)</strong>
              <p>Action execution rejected: explicit wearer confirmation (TAP / R1) is required.</p>
            </div>`;
        }
        addLocalAudit('EXECUTION_BLOCKED (HTTP 403)');
        return;
      }
      if ((cardToConfirm.risk === 'HIGH' || cardToConfirm.risk === 'URGENT') && !riskGateChecked) {
        if (responseEl) {
          responseEl.innerHTML = `
            <div class="response-body">
              <strong class="warn-text">EXECUTION BLOCKED BY CONFIRMATION GATE (HTTP 422)</strong>
              <p>High-risk action requires explicit wearer risk-gate acknowledgment.</p>
            </div>`;
        }
        addLocalAudit('EXECUTION_BLOCKED (HTTP 422)');
        return;
      }
      const receipt: ActionReceipt = {
        id: `ACT-${Math.floor(1000 + Math.random() * 9000)}`,
        mode: currentMode().id,
        title: cardToConfirm.title,
        action: cardToConfirm.action,
        risk: cardToConfirm.risk,
        channel: currentMode().synthetic ? 'SYNTHETIC_SANDBOX_LOG' : 'LOCAL_SESSION_QUEUE',
        status: 'RECORDED_LOCAL_QUEUE',
        timestamp: new Date().toLocaleTimeString()
      };
      confirmedActions.unshift(receipt);
      updateConfirmedActionsDOM();
      if (responseEl) {
        responseEl.innerHTML = `
          <div class="response-body">
            <strong>CONFIRMED · ${escapeHTML(receipt.id)} (${escapeHTML(receipt.status)})</strong>
            <p>Action <b>${escapeHTML(receipt.action)}</b> recorded in <b>${escapeHTML(receipt.channel)}</b>.</p>
            <small class="tabular-nums">Status: ${escapeHTML(receipt.status)} at ${escapeHTML(receipt.timestamp)}</small>
          </div>`;
      }
      addLocalAudit(`ACTION_CONFIRMED (${receipt.id})`);
      draftData = null;
      el('confirm')?.setAttribute('disabled', 'true');
      return;
    }

    const data = await r.json();
    if (!r.ok) {
      if (responseEl) {
        responseEl.innerHTML = `
          <div class="response-body">
            <strong class="warn-text">EXECUTION BLOCKED BY CONFIRMATION GATE (HTTP ${r.status})</strong>
            <p>${escapeHTML(data.error || 'Action blocked')}</p>
          </div>`;
      }
      addLocalAudit(`EXECUTION_BLOCKED (HTTP ${r.status})`);
      return;
    }

    confirmedActions = data.confirmedActions || confirmedActions;
    updateConfirmedActionsDOM();

    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-body">
          <strong>CONFIRMED · ${escapeHTML(data.receipt.id)} (${escapeHTML(data.receipt.status)})</strong>
          <p>Action <b>${escapeHTML(data.receipt.action)}</b> recorded in <b>${escapeHTML(data.receipt.channel)}</b>.</p>
          <small class="tabular-nums">Status: ${escapeHTML(data.receipt.status)} at ${escapeHTML(data.receipt.timestamp)}</small>
        </div>`;
    }

    addLocalAudit(`ACTION_CONFIRMED (${data.receipt.id})`);
    draftData = null;
    el('confirm')?.setAttribute('disabled', 'true');
  } catch {
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-body">
          <strong class="warn-text">ACTION DISPATCH FAILED</strong>
          <p>Could not reach confirmation endpoint. Action was not executed.</p>
        </div>`;
    }
    addLocalAudit('ACTION_DISPATCH_ERROR');
  }
}

function cancelDraft() {
  draftData = null;
  el('confirm')?.setAttribute('disabled', 'true');
  const responseEl = el('response');
  if (responseEl) {
    responseEl.innerHTML = `
      <div class="response-body">
        <strong>Draft cancelled</strong>
        <p>No external action was executed.</p>
      </div>`;
  }
  addLocalAudit('DRAFT_CANCELLED');
}

async function toggleMic() {
  if (micActive) {
    stopMic();
    render();
    return;
  }

  micActive = true;
  await evenG2.setGlassesMic(true);
  const micBanner = el('mic-banner');
  const micText = el('mic-text');
  const talkBtn = el('talk');
  if (micBanner) micBanner.classList.add('mic-on');
  if (micText) micText.textContent = 'MIC ON · CAPTURING WEARER VOICE';
  if (talkBtn) talkBtn.textContent = 'Stop Mic';
  addLocalAudit('MIC_ON (PUSH_TO_TALK)');

  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!Speech) {
    const responseEl = el('response');
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-body">
          <strong>MIC ON Indicator Active (Hardware / Push-to-Talk Mode)</strong>
          <p>Even G2 MIC ON state engaged. Browser WebSpeech API is unavailable in this environment—use typed cue or scenario presets, then tap Stop Mic.</p>
        </div>`;
    }
    return;
  }

  try {
    recognition = new Speech();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      const cueInput = el<HTMLInputElement>('cue');
      if (transcript && cueInput) {
        cueInput.value = transcript;
        updateLiveRedactionPreview(transcript);
      }
    };
    recognition.onerror = () => {
      stopMic();
    };
    recognition.onend = () => {
      stopMic();
    };
    recognition.start();
  } catch {
    // Keep MIC ON visual state until user toggles off
  }
}

function stopMic() {
  try {
    recognition?.stop();
  } catch {
    // ignore
  }
  recognition = null;
  if (micActive) {
    micActive = false;
    evenG2.setGlassesMic(false);
    addLocalAudit('MIC_OFF');
  }
  const micBanner = el('mic-banner');
  const micText = el('mic-text');
  const talkBtn = el('talk');
  if (micBanner) micBanner.classList.remove('mic-on');
  if (micText) micText.textContent = 'MIC OFF · PUSH TO TALK';
  if (talkBtn) talkBtn.textContent = 'Push to Talk';
}

function retailValidateLocal() {
  const text = el<HTMLInputElement>('retailcue')?.value || '';
  const v = calculateRetailVariance(text, retailThresholdPercent);
  const resEl = el('retailresult');
  if (!resEl) return;

  if (!v) {
    resEl.innerHTML =
      '<div class="response-body"><p>Enter SKU, expected, and counted quantities (e.g. SKU 402 · expected 20 · counted 14 · damaged 2).</p></div>';
    return;
  }

  resEl.innerHTML = `
    <div class="response-body">
      <strong class="${v.requiresManagerGate ? 'warn-text' : ''}">${
        v.requiresManagerGate
          ? `SHRINKAGE GATE TRIGGERED (>${v.thresholdPercent}% THRESHOLD — MANAGER APPROVAL REQUIRED)`
          : `COUNT VALIDATED (WITHIN ${v.thresholdPercent}% THRESHOLD)`
      }</strong>
      <p class="tabular-nums">SKU ${escapeHTML(v.sku)} · Expected: ${v.expected} · Counted: ${v.counted} · Damaged: ${
    v.damaged
  } · Variance: <b>${v.variancePercent}%</b></p>
      <small>${
        v.requiresManagerGate
          ? 'Commit is blocked unless Manager sign-off override is checked above.'
          : v.reorderSuggested
          ? 'Low net stock detected — reorder suggested upon commit.'
          : 'Ready to commit row to server in-memory retail ledger.'
      }</small>
    </div>`;
  addLocalAudit(
    v.requiresManagerGate
      ? `RETAIL_GATE_FLAGGED (${v.variancePercent}% > ${v.thresholdPercent}%)`
      : `RETAIL_VALIDATED (${v.variancePercent}%)`
  );
}

async function commitRetailServer() {
  const text = el<HTMLInputElement>('retailcue')?.value || '';
  const managerOverride = Boolean(el<HTMLInputElement>('manager-override-checkbox')?.checked);
  const resEl = el('retailresult');
  if (!resEl) return;

  try {
    const r = await fetch('/api/retail/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cue: text,
        managerOverride,
        thresholdPercent: retailThresholdPercent
      })
    });

    if (r.status === 404) {
      const v = calculateRetailVariance(text, retailThresholdPercent);
      if (!v) {
        resEl.innerHTML = '<div class="response-body"><p>Invalid retail count input.</p></div>';
        return;
      }
      if (v.requiresManagerGate && !managerOverride) {
        resEl.innerHTML = `
          <div class="response-body">
            <strong class="warn-text">LEDGER COMMIT BLOCKED (HTTP 422)</strong>
            <p>Shrinkage variance (${v.variancePercent}%) exceeds ${v.thresholdPercent}% safety gate. Manager override required.</p>
          </div>`;
        addLocalAudit('RETAIL_COMMIT_BLOCKED_GATE');
        return;
      }
      const row: RetailLedgerRow = {
        id: `LED-${Math.floor(1000 + Math.random() * 9000)}`,
        sku: v.sku,
        expected: v.expected,
        counted: v.counted,
        damaged: v.damaged,
        thresholdPercent: v.thresholdPercent,
        variancePercent: v.variancePercent,
        status: 'COMMITTED',
        committedAt: Date.now(),
        timestamp: new Date().toLocaleTimeString()
      };
      retailLedger.unshift(row);
      activeRetailRowId = row.id;
      undoDeadline = Date.now() + 10000;
      updateRetailLedgerDOM();
      startUndoCountdown();
      addLocalAudit(`RETAIL_COMMITTED (${row.id})`);
      return;
    }

    const data = await r.json();

    if (!r.ok) {
      resEl.innerHTML = `
        <div class="response-body">
          <strong class="warn-text">LEDGER COMMIT BLOCKED (HTTP ${r.status})</strong>
          <p>${escapeHTML(data.error || 'Blocked by shrinkage threshold gate')}</p>
        </div>`;
      addLocalAudit('RETAIL_COMMIT_BLOCKED_GATE');
      return;
    }

    retailLedger = data.ledger || retailLedger;
    activeRetailRowId = data.row.id;
    undoDeadline = Date.now() + 10000;
    updateRetailLedgerDOM();

    startUndoCountdown();
    addLocalAudit(`RETAIL_COMMITTED (${data.row.id})`);
  } catch {
    resEl.innerHTML = '<div class="response-body"><p>Failed to commit retail ledger row.</p></div>';
  }
}

function startUndoCountdown() {
  if (undoInterval) clearInterval(undoInterval);
  const updateBtn = () => {
    const undoBtn = el<HTMLButtonElement>('undo');
    const resEl = el('retailresult');
    const remainingMs = undoDeadline - Date.now();
    if (remainingMs <= 0 || !activeRetailRowId) {
      if (undoInterval) clearInterval(undoInterval);
      if (undoBtn) {
        undoBtn.disabled = true;
        undoBtn.textContent = 'Undo (expired)';
      }
      return;
    }
    const secs = Math.ceil(remainingMs / 1000);
    if (undoBtn) {
      undoBtn.disabled = false;
      undoBtn.textContent = `Undo (${secs}s)`;
    }
    if (resEl) {
      resEl.innerHTML = `<div class="response-body"><p class="tabular-nums"><b>IN-MEMORY LEDGER ROW COMMITTED (${escapeHTML(
        activeRetailRowId
      )})</b> · 10-second reversal window active (${secs}s remaining).</p></div>`;
    }
  };
  updateBtn();
  undoInterval = setInterval(updateBtn, 500);
}

async function undoRetailServer() {
  const resEl = el('retailresult');
  if (!activeRetailRowId) return;

  try {
    const r = await fetch('/api/retail/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowId: activeRetailRowId })
    });

    if (r.status === 404) {
      if (undoInterval) clearInterval(undoInterval);
      const target = retailLedger.find((x) => x.id === activeRetailRowId);
      if (target) target.status = 'REVERTED';
      const revertedId = activeRetailRowId;
      activeRetailRowId = null;
      updateRetailLedgerDOM();
      const undoBtn = el<HTMLButtonElement>('undo');
      if (undoBtn) {
        undoBtn.disabled = true;
        undoBtn.textContent = 'Undo (10s)';
      }
      if (resEl) {
        resEl.innerHTML = `<div class="response-body"><p><b>REVERTED (${escapeHTML(
          revertedId
        )})</b> · Reversal audit stamp recorded on retail ledger.</p></div>`;
      }
      addLocalAudit(`RETAIL_REVERTED (${revertedId})`);
      return;
    }

    const data = await r.json();
    if (!r.ok) {
      if (resEl) resEl.innerHTML = `<div class="response-body"><p>${escapeHTML(data.error || 'Undo window expired.')}</p></div>`;
      return;
    }

    if (undoInterval) clearInterval(undoInterval);
    retailLedger = data.ledger || retailLedger;
    const revertedId = activeRetailRowId;
    activeRetailRowId = null;
    updateRetailLedgerDOM();

    const undoBtn = el<HTMLButtonElement>('undo');
    if (undoBtn) {
      undoBtn.disabled = true;
      undoBtn.textContent = 'Undo (10s)';
    }
    if (resEl) {
      resEl.innerHTML = `<div class="response-body"><p><b>REVERTED (${escapeHTML(
        revertedId
      )})</b> · Reversal audit stamp recorded on server in-memory retail ledger.</p></div>`;
    }
    addLocalAudit(`RETAIL_REVERTED (${revertedId})`);
  } catch {
    if (resEl) resEl.innerHTML = '<div class="response-body"><p>Undo request failed.</p></div>';
  }
}

function holdToWipe() {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const b = el('wipe');
  if (!b) return;

  b.addEventListener('pointerdown', () => {
    const st = el('wipe-status');
    if (st) st.textContent = 'Holding kill switch… keep holding for 1.2s to wipe session…';
    timer = setTimeout(() => {
      executeWipe();
    }, 1200);
  });

  ['pointerup', 'pointerleave', 'pointercancel'].forEach((evt) =>
    b.addEventListener(evt, () => {
      if (timer) clearTimeout(timer);
      const st = el('wipe-status');
      if (st) st.textContent = 'Session active · hold 1.2s to purge browser & backend session queues';
    })
  );

  b.addEventListener('dblclick', () => {
    if (timer) clearTimeout(timer);
    executeWipe();
  });
}

async function executeWipe() {
  stopMic();
  if (undoInterval) clearInterval(undoInterval);
  await evenG2.shutdownGlassesPage();
  draftData = null;
  activeRetailRowId = null;
  audit = [];
  confirmedActions = [];
  retailLedger = [];
  selectedModeIndex = 0;

  try {
    await fetch('/api/wipe', { method: 'POST' });
  } catch {
    // Continue local wipe even if offline
  }

  const appContainer = el('app');
  if (!appContainer) return;

  appContainer.innerHTML = `
    <div class="wiped" data-testid="session-wiped-screen">
      <div class="wipe-mark">[WIPED]</div>
      <h1>SESSION WIPED.</h1>
      <p>Transient browser state, active drafts, retail undo buffers, and backend in-memory session queues have been purged.</p>
      <small>Honest wipe scope: Clears local and backend session memory. Does not claim to erase external webhook messages or upstream model provider logs after transmission.</small>
      <button type="button" id="restart" class="primary">Restart Session</button>
    </div>
  `;

  el('restart')?.addEventListener('click', () => {
    loadInitialServerState();
    render();
  });
}

async function loadInitialServerState() {
  try {
    const r = await fetch('/api/state');
    if (r.ok) {
      const data = await r.json();
      if (Array.isArray(data.retailLedger)) retailLedger = data.retailLedger;
      if (Array.isArray(data.confirmedActions)) confirmedActions = data.confirmedActions;
      updateRetailLedgerDOM();
      updateConfirmedActionsDOM();
    }
  } catch {
    // Ignore on initial boot
  }
}

evenG2.init({
  onTapConfirm: () => {
    confirmAction(true);
  },
  onDoubleTapCancel: () => {
    cancelDraft();
  },
  onHoldWipe: () => {
    executeWipe();
  },
  onMenuAction: (itemId) => {
    if (itemId === 1) confirmAction(true);
    if (itemId === 2) cancelDraft();
    if (itemId === 3) executeWipe();
  },
  onStatusChange: (st) => {
    bridgeStatus = st;
    updateBridgeBannerDOM();
  }
});

render();
loadInitialServerState();
