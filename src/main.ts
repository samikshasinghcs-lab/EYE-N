import './style.css';
import {
  MODE_CONFIGS,
  redactCue,
  calculateRetailVariance,
  evaluateSalesMargin,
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
            `<div class="audit-row"><span>${escapeHTML(x.event)}</span><small class="tabular-nums">${escapeHTML(x.time)}</small></div>`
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
          <span class="receipt-badge">${escapeHTML(a.status)}</span>
        </div>
        <div class="receipt-meta">
          <span>${escapeHTML(a.channel)}</span>
          <span class="tabular-nums">${escapeHTML(a.id)} · ${escapeHTML(a.timestamp)}</span>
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
          <span class="tabular-nums">Var: ${row.variancePercent.toFixed(1)}%</span>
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
  if (riskEl) riskEl.textContent = `${card.title} · RISK: ${card.risk}`;
  if (badgeEl) badgeEl.textContent = card.badge;
  if (linesEl) {
    linesEl.innerHTML = card.lines
      .map((l, idx) => `<div class="g2-line"><span class="g2-idx">${idx + 1}.</span> ${escapeHTML(l)}</div>`)
      .join('');
  }
  evenG2.renderCardToGlasses(card, currentMode().name);
}

function updateBridgeBannerDOM() {
  const banner = el('bridge-status-text');
  if (!banner) return;
  banner.textContent = `${bridgeStatus.deviceModel} · ${
    bridgeStatus.connected ? 'NATIVE WEBVIEW CONNECTED' : 'EVEN SDK SIMULATOR BRIDGE'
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
        <div class="logo">
          <span class="orb" aria-hidden="true">◉</span>
          <div>
            <strong>EYE-N.</strong>
            <small>SEE IT · SOLVE IT · SEND IT</small>
          </div>
        </div>
        <div class="side-label">WORK MODES (7)</div>
        ${MODE_ORDER.map((id, i) => {
          const x = MODE_CONFIGS[id];
          return `
            <button type="button" class="mode ${i === selectedModeIndex ? 'chosen' : ''}" data-mode="${i}" aria-label="Select mode ${x.name}">
              <span class="mode-num tabular-nums">0${i + 1}</span>
              <span>${escapeHTML(x.name)}<small>${escapeHTML(x.tag)}</small></span>
              <span class="arrow" aria-hidden="true">›</span>
            </button>
          `;
        }).join('')}
        <div class="side-bottom">
          <span class="dot" aria-hidden="true"></span> ONE CONTEXT · ONE CARD · ONE DECISION
        </div>
      </aside>

      <main class="main">
        <header class="top">
          <div>
            <span class="eyebrow">EYE-N. · EVEN REALITIES G2 (576 × 288 MICRO-OLED)</span>
            <h1>See it. Solve it. Send it.</h1>
            <p class="top-sub">One context. One useful card. One human decision.</p>
          </div>
          <div class="top-badges">
            <div class="privacy-pill">⌁ PRIVACY-FIRST · REDACTED</div>
          </div>
        </header>

        <div class="workspace">
          <section class="left">
            <div class="device-wrap">
              <div class="device-toolbar">
                <span id="bridge-status-text" class="bridge-status-text">${escapeHTML(bridgeStatus.deviceModel)} · ${
                  bridgeStatus.connected ? 'NATIVE WEBVIEW' : 'EVEN SDK BRIDGE'
                } · ${escapeHTML(bridgeStatus.lastEvent)}</span>
                <div class="hw-sim-btns">
                  <button type="button" id="sim-tap-btn" class="hw-btn" aria-label="Simulate Even G2 Temple Tap to Confirm">Temple TAP · Confirm</button>
                  <button type="button" id="sim-double-btn" class="hw-btn" aria-label="Simulate Even G2 Temple Double Tap to Cancel">2× TAP · Cancel</button>
                  <button type="button" id="sim-hold-btn" class="hw-btn hw-btn-warn" aria-label="Simulate Even G2 Temple Hold to Wipe">Temple HOLD · Wipe</button>
                </div>
              </div>

              <div class="device" data-testid="even-g2-display">
                <div class="device-head">
                  <span>EYE-N. · G2</span>
                  <span>${escapeHTML(m.name)}</span>
                  <span id="glasses-badge" class="tag">${escapeHTML(activeCard.badge)}</span>
                </div>
                <div class="glance">
                  <div id="glasses-risk" class="risk">${escapeHTML(activeCard.title)} · RISK: ${escapeHTML(activeCard.risk)}</div>
                  <div id="glasses-lines" class="glance-lines">
                    ${activeCard.lines
                      .map((l, idx) => `<div class="g2-line"><span class="g2-idx">${idx + 1}.</span> ${escapeHTML(l)}</div>`)
                      .join('')}
                  </div>
                  <div class="device-footer">
                    <span>TAP · CONFIRM (${escapeHTML(activeCard.action.toUpperCase())})</span>
                    <span>2× TAP · CANCEL · HOLD · WIPE</span>
                  </div>
                </div>
                <div id="mic-banner" class="mic-state ${micActive ? 'mic-on' : ''}">
                  <span class="mic-dot"></span>
                  <span id="mic-text">${micActive ? 'MIC ON · CAPTURING WEARER VOICE' : 'MIC OFF · PUSH TO TALK'}</span>
                </div>
              </div>
              <div class="device-caption">576 × 288 MICRO-OLED · STRICT 3-LINE LUMENCARD SCHEMA · MAX 44 CHARS/LINE · SDK VALIDATED</div>
            </div>

            <div class="control-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">SHARED AI PIPELINE · ${escapeHTML(m.name)}</div>
                  <h2>Give EYE-N. a workplace cue</h2>
                </div>
                <span class="pill">${m.synthetic ? 'SYNTHETIC / DEMO DATA' : 'LIVE WORKFLOW'}</span>
              </div>

              <div class="domain-rule-strip">
                <strong>Domain Safety Policy:</strong> ${escapeHTML(m.domainRuleSummary)}
              </div>

              <div class="preset-row">
                <span class="preset-label">Scenario presets:</span>
                ${m.samplePresets
                  .map(
                    (p, idx) =>
                      `<button type="button" class="preset-btn" data-preset-idx="${idx}">${escapeHTML(p.label)}</button>`
                  )
                  .join('')}
              </div>

              <div class="input-row">
                <label for="cue" class="sr-only">Wearer voice or typed cue</label>
                <input id="cue" value="${escapeHTML(m.cue)}" placeholder="Dictate or type a workplace cue..." />
                <button type="button" id="talk" class="secondary">${micActive ? 'Stop mic' : '◉ Push to Talk'}</button>
              </div>

              <div class="redaction-preview-box" id="redaction-preview">
                <div class="redaction-header">
                  <span>PRE-MODEL REDACTION PREVIEW (SENT TO AI)</span>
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
                          ? '⚠ Exceeds floor — Deal-Desk approval gate active'
                          : '✓ Within permitted margin floor'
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
                  <span>Simulate upstream failure (test retry & fallback)</span>
                </label>
              </div>

              <div class="controls">
                <button type="button" id="draft" class="primary">✦ Generate card</button>
                <button type="button" id="confirm" class="secondary" ${draftData ? '' : 'disabled'}>✓ Confirm action</button>
                <button type="button" id="test-unconfirmed" class="quiet" title="Prove unconfirmed actions are rejected by backend">Test unconfirmed block</button>
                <button type="button" id="cancel" class="quiet">Cancel</button>
              </div>

              <div class="response" id="response">
                <div class="response-icon">✦</div>
                <div>
                  <strong>Draft first. Act only after explicit human confirmation.</strong>
                  <p>Pre-transmission redaction masks emails, phone numbers, secrets, and named identifiers before calling Gemini / OpenRouter.</p>
                </div>
              </div>
            </div>

            <div class="retail-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">RETAIL VOICE-TO-LEDGER</div>
                  <h2>Configurable shrinkage gate & 10-second undo</h2>
                </div>
                <span id="threshold-pill" class="pill amber tabular-nums">${retailThresholdPercent}% SHRINKAGE GATE</span>
              </div>

              <div class="threshold-config-row">
                <label for="retail-threshold-input">Configurable variance threshold (%):</label>
                <input type="number" id="retail-threshold-input" min="1" max="80" value="${retailThresholdPercent}" class="threshold-num-input tabular-nums" />
                <span class="threshold-hint">(Demo default: 20% — variance above threshold blocks commit without manager sign-off)</span>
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
                <button type="button" id="retail-preview" class="secondary">Validate count</button>
                <button type="button" id="retail-commit-btn" class="primary">Commit ledger row</button>
                <button type="button" id="undo" class="quiet" ${
                  activeRetailRowId && Date.now() < undoDeadline ? '' : 'disabled'
                }>↶ Undo (10s)</button>
              </div>
              <div id="retailresult" class="response compact">
                <p>Server in-memory ledger preview (never fakes a Google Sheets write). Shrinkage above ${retailThresholdPercent}% requires manager approval.</p>
              </div>
              <div id="retail-ledger-table" class="ledger-table-wrap"></div>
            </div>
          </section>

          <section class="right">
            <div class="trust-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">SHARED TRUST LAYER</div>
                  <h2>Safety & observable trust</h2>
                </div>
                <span class="shield" aria-hidden="true">⌑</span>
              </div>
              <div class="trust-list">
                <div><span class="check">✓</span><span><b>Wearer-controlled push-to-talk</b><small>Visible MIC ON indicator; no persistent audio recording</small></span></div>
                <div><span class="check">✓</span><span><b>Redaction before AI transmission</b><small>Masks emails, numbers, API secrets & named identifiers</small></span></div>
                <div><span class="check">✓</span><span><b>Strict 3-line LumenCard validator</b><small>Enforces risk enum, 44-char line limit & domain safety invariants</small></span></div>
                <div><span class="check">✓</span><span><b>Human confirmation gate</b><small>Unconfirmed or high-risk unacknowledged actions are rejected (HTTP 403/422)</small></span></div>
                <div><span class="check">✓</span><span><b>No face ID or covert listening</b><small>Zero person identification or background transcript storage</small></span></div>
              </div>
              <button type="button" id="wipe" class="wipe">Hold 1.2s · Wipe session (or Double-Click)</button>
              <div id="wipe-status" class="wipe-status">Session active · hold 1.2s to wipe transient browser & backend session queues</div>
            </div>

            <div class="audit-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">CONFIRMED ACTION QUEUE</div>
                  <h2>Verified execution receipts</h2>
                </div>
                <span class="pill">HONEST STATUS</span>
              </div>
              <div id="confirmed-actions-list" class="receipt-list"></div>
            </div>

            <div class="audit-card">
              <div class="section-head">
                <div>
                  <div class="eyebrow">CONTENT-FREE AUDIT LOG</div>
                  <h2>Audit events</h2>
                </div>
                <span class="pill">METADATA ONLY</span>
              </div>
              <div id="audit" class="audit"></div>
            </div>

            <div class="disclaimer">
              <b>Product positioning & honest hardware scope</b>
              <p><b>EYE-N.</b> is a shared contextual decision-support platform for workplace smart glasses across frontline operations (DevOps, Retail, Field Service). Built with <code>@evenrealities/even_hub_sdk</code> v0.0.16 for Even G2 576×288 displays. Synthetic Healthcare, Legal, Field Service, and Hospitality modes use sample playbooks and are not medical or legal advice. Session wipe clears browser and server session memory; it does not claim to erase upstream model provider logs once transmitted.</p>
            </div>
          </section>
        </div>

        <footer>EYE-N. · See it. Solve it. Send it. · One context. One useful card. One human decision.</footer>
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
      if (pill) pill.textContent = `${retailThresholdPercent}% SHRINKAGE GATE`;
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
          ? '⚠ Exceeds floor — Deal-Desk approval gate active'
          : '✓ Within permitted margin floor'
      }`;
    }
  }
}

async function generateCard() {
  const cueInput = el<HTMLInputElement>('cue');
  const rawCue = cueInput ? cueInput.value.trim() : '';
  const responseEl = el('response');

  if (!rawCue) {
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-icon warn-icon">⚠</div>
        <div>
          <strong>EMPTY INPUT CUE</strong>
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
      <div class="response-icon">◌</div>
      <div>
        <strong>Redacting cue & generating validated 3-line G2 card…</strong>
        <p>Applying pre-model privacy redaction and strict LumenCard schema validation.</p>
      </div>`;
  }

  addLocalAudit(`DRAFT_REQUEST (${currentMode().id.toUpperCase()})`);

  try {
    const r = await fetch('/api/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: currentMode().id,
        cue: rawCue,
        simulateError: simulateFailureMode
      })
    });

    const data = await r.json();
    if (!r.ok) {
      throw new Error(data.error || 'Upstream provider error');
    }

    draftData = data as DraftResponse;
    updateGlassesCardDOM(draftData);

    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-icon">✦</div>
        <div class="response-body">
          <div class="response-title-row">
            <strong>${escapeHTML(draftData.title)} · RISK: ${escapeHTML(draftData.risk)}</strong>
            <span class="latency-tag tabular-nums">${draftData.latencyMs}ms · Schema Valid</span>
          </div>
          <p>${draftData.lines.map((l) => escapeHTML(l)).join(' · ')}</p>
          <small>${escapeHTML(draftData.provider)} · Redacted ${draftData.redactionCount} item(s) · Proposed Action: <b>${escapeHTML(draftData.action)}</b></small>
        </div>`;
    }

    el('confirm')?.removeAttribute('disabled');
    addLocalAudit(`CARD_GENERATED (${draftData.risk} · ${draftData.latencyMs}ms)`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network or model failure';
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-icon warn-icon">⚠</div>
        <div class="response-body">
          <strong>AI PIPELINE FAILURE · NO ACTION EXECUTED</strong>
          <p>${escapeHTML(msg)}. Unconfirmed drafts never execute automatically.</p>
          <div class="retry-row">
            <button type="button" id="retry-clean-btn" class="secondary small">↻ Retry with Policy Fallback</button>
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

    const data = await r.json();
    if (!r.ok) {
      if (responseEl) {
        responseEl.innerHTML = `
          <div class="response-icon warn-icon">⊘</div>
          <div>
            <strong>EXECUTION BLOCKED BY CONFIRMATION GATE (HTTP ${r.status})</strong>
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
        <div class="response-icon">✓</div>
        <div>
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
        <div class="response-icon warn-icon">⚠</div>
        <div>
          <strong>ACTION DISPATCH FAILED</strong>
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
      <div class="response-icon">—</div>
      <div>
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
  if (talkBtn) talkBtn.textContent = 'Stop mic';
  addLocalAudit('MIC_ON (PUSH_TO_TALK)');

  const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!Speech) {
    const responseEl = el('response');
    if (responseEl) {
      responseEl.innerHTML = `
        <div class="response-icon">◉</div>
        <div>
          <strong>MIC ON Indicator Active (Hardware / Push-to-Talk Mode)</strong>
          <p>Even G2 MIC ON state engaged. Browser WebSpeech API is unavailable in this environment—use typed cue or scenario presets, then tap Stop mic.</p>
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
  if (talkBtn) talkBtn.textContent = '◉ Push to Talk';
}

function retailValidateLocal() {
  const text = el<HTMLInputElement>('retailcue')?.value || '';
  const v = calculateRetailVariance(text, retailThresholdPercent);
  const resEl = el('retailresult');
  if (!resEl) return;

  if (!v) {
    resEl.innerHTML =
      '<p>Enter SKU, expected, and counted quantities (e.g. SKU 402 · expected 20 · counted 14 · damaged 2).</p>';
    return;
  }

  resEl.innerHTML = `
    <div>
      <b>${
        v.requiresManagerGate
          ? `⚠ >${v.thresholdPercent}% SHRINKAGE GATE TRIGGERED (MANAGER APPROVAL REQUIRED)`
          : `✓ COUNT WITHIN ${v.thresholdPercent}% THRESHOLD`
      }</b>
      <p class="tabular-nums">SKU ${escapeHTML(v.sku)} · Expected: ${v.expected} · Counted: ${v.counted} · Damaged: ${
    v.damaged
  } · Variance: <b>${v.variancePercent}%</b></p>
      <p>${
        v.requiresManagerGate
          ? 'Commit is blocked unless Manager sign-off override is checked above.'
          : v.reorderSuggested
          ? 'Low net stock detected — reorder suggested upon commit.'
          : 'Ready to commit row to server in-memory retail ledger.'
      }</p>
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
    const data = await r.json();

    if (!r.ok) {
      resEl.innerHTML = `
        <div>
          <b class="warn-text">⊘ LEDGER COMMIT BLOCKED (${r.status})</b>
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
    resEl.innerHTML = '<p>Failed to commit retail ledger row.</p>';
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
        undoBtn.textContent = '↶ Undo (expired)';
      }
      return;
    }
    const secs = Math.ceil(remainingMs / 1000);
    if (undoBtn) {
      undoBtn.disabled = false;
      undoBtn.textContent = `↶ Undo (${secs}s)`;
    }
    if (resEl) {
      resEl.innerHTML = `<p class="tabular-nums"><b>IN-MEMORY LEDGER ROW COMMITTED (${escapeHTML(
        activeRetailRowId
      )})</b> · 10-second reversal window active (${secs}s remaining).</p>`;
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
    const data = await r.json();
    if (!r.ok) {
      if (resEl) resEl.innerHTML = `<p>${escapeHTML(data.error || 'Undo window expired.')}</p>`;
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
      undoBtn.textContent = '↶ Undo (10s)';
    }
    if (resEl) {
      resEl.innerHTML = `<p><b>REVERTED (${escapeHTML(
        revertedId
      )})</b> · Reversal audit stamp recorded on server in-memory retail ledger.</p>`;
    }
    addLocalAudit(`RETAIL_REVERTED (${revertedId})`);
  } catch {
    if (resEl) resEl.innerHTML = '<p>Undo request failed.</p>';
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
      if (st) st.textContent = 'Session active · hold 1.2s to wipe transient browser & backend session queues';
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
      <div class="wipe-mark">⌑</div>
      <h1>SESSION WIPED.</h1>
      <p>Transient browser state, active drafts, retail undo buffers, and backend in-memory session queues have been purged.</p>
      <small>Honest wipe scope: Clears local and backend session memory. Does not claim to erase external webhook messages or upstream model provider logs after transmission.</small>
      <button type="button" id="restart" class="primary">Restart session</button>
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
