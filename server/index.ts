import express from 'express';
import cors from 'cors';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import path from 'node:path';
import {
  MODE_CONFIGS,
  redactCue,
  validateLumenCard,
  calculateRetailVariance,
  buildContextAwareFallbackCard,
  type ModeId,
  type LumenCard
} from '../src/utils/engine';

const app = express();
app.use(cors());
app.use(express.json({ limit: '32kb' }));

interface AuditEntry {
  id: string;
  event: string;
  mode: ModeId;
  risk?: string;
  time: string;
}

interface ActionReceipt {
  id: string;
  mode: ModeId;
  title: string;
  action: string;
  risk: string;
  channel: string;
  status: 'RECORDED_LOCAL_QUEUE' | 'WEBHOOK_DISPATCHED';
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

let serverAuditLog: AuditEntry[] = [];
let confirmedActions: ActionReceipt[] = [];
let retailLedger: RetailLedgerRow[] = [
  {
    id: 'LEDGER-1001',
    sku: '104',
    expected: 30,
    counted: 29,
    damaged: 0,
    thresholdPercent: 20,
    variancePercent: 3.3,
    status: 'COMMITTED',
    committedAt: Date.now() - 120000,
    timestamp: new Date(Date.now() - 120000).toLocaleTimeString()
  }
];

function recordAudit(event: string, mode: ModeId, risk?: string) {
  serverAuditLog.unshift({
    id: `AUD-${Date.now().toString(36).toUpperCase()}`,
    event,
    mode,
    risk,
    time: new Date().toLocaleTimeString()
  });
  serverAuditLog = serverAuditLog.slice(0, 20);
}

async function generateCardWithAI(
  modeId: ModeId,
  redactedText: string
): Promise<{
  card: LumenCard;
  provider: string;
  latencyMs: number;
  schemaValid: boolean;
}> {
  const start = Date.now();
  const config = MODE_CONFIGS[modeId];
  const systemInstruction = `You are EYE-N., a privacy-first glanceable decision-support assistant for Even Realities G2 smart glasses (576x288 monochrome display).
Tagline: See it. Solve it. Send it.
Mode: ${config.name} (${config.tag}).
Domain Rules: ${config.domainRuleSummary}
Task: ${config.systemPrompt}
Rules:
1. Return strictly JSON matching the schema: title (max 36 chars), badge (max 18 chars), risk ("LOW" | "MEDIUM" | "HIGH" | "URGENT"), lines (array of EXACTLY 3 concise strings, each max 44 chars), action (must be one of: ${config.allowedActions.join(', ')}).
2. All outputs are draft-only and require human confirmation. Never claim an external action has already been executed.
3. Base your response specifically on the user's redacted cue.`;

  // 1. Try Server-Side Gemini API first if GEMINI_API_KEY is available
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Redacted wearer cue: "${redactedText}"`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Card title, max 36 chars' },
              badge: { type: Type.STRING, description: 'Status badge, max 18 chars' },
              risk: { type: Type.STRING, description: 'One of LOW, MEDIUM, HIGH, URGENT' },
              lines: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Exactly 3 glanceable lines, each max 44 chars'
              },
              action: { type: Type.STRING, description: 'Permitted action name' }
            },
            required: ['title', 'badge', 'risk', 'lines', 'action']
          }
        }
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      const validated = validateLumenCard(parsed, modeId);
      return {
        card: validated.card,
        provider: 'Gemini 4 Hydrogen (Live AI · Redacted)',
        latencyMs: Date.now() - start,
        schemaValid: true
      };
    } catch (err) {
      console.warn('Gemini generation fallback:', err instanceof Error ? err.message : err);
    }
  }

  // 2. Try OpenRouter API if OPENROUTER_API_KEY is configured
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (openRouterKey) {
    try {
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: process.env.MODEL || 'anthropic/claude-3.5-sonnet',
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: redactedText }
          ],
          temperature: 0.2
        })
      });

      if (r.ok) {
        const d = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        const raw = d?.choices?.[0]?.message?.content || '';
        const cleaned = raw.replace(/^```(?:json)?/, '').replace(/```$/, '').trim();
        const parsed = JSON.parse(cleaned);
        const validated = validateLumenCard(parsed, modeId);
        return {
          card: validated.card,
          provider: 'OpenRouter Claude (Live AI · Redacted)',
          latencyMs: Date.now() - start,
          schemaValid: true
        };
      }
    } catch (err) {
      console.warn('OpenRouter fallback:', err instanceof Error ? err.message : err);
    }
  }

  // 3. Deterministic Context-Aware Policy Engine Fallback (Explicitly labeled so it is never falsely presented as live LLM output)
  const fallbackCard = buildContextAwareFallbackCard(modeId, redactedText);
  return {
    card: fallbackCard,
    provider: 'Deterministic Domain Policy Fallback (No AI Key)',
    latencyMs: Math.max(12, Date.now() - start),
    schemaValid: true
  };
}

app.post('/api/draft', async (req, res) => {
  const rawMode = String(req.body?.mode || 'devops') as ModeId;
  if (!MODE_CONFIGS[rawMode]) {
    return res.status(400).json({ error: 'Unsupported mode' });
  }

  const rawCue = String(req.body?.cue ?? '').trim();
  if (!rawCue) {
    recordAudit('EMPTY_CUE_REJECTED', rawMode, 'LOW');
    return res.status(400).json({ error: 'Input cue cannot be empty. Provide a voice or typed workplace cue.' });
  }

  const simulateError = Boolean(req.body?.simulateError);

  const redaction = redactCue(rawCue);
  recordAudit(`DRAFT_REQUEST (${redaction.redactionCount} REDACTED)`, rawMode);

  if (simulateError) {
    recordAudit('AI_PROVIDER_FAILURE_SIMULATED', rawMode, 'HIGH');
    return res.status(502).json({
      error: 'Upstream model timeout (simulated failure state)',
      redactedCue: redaction.redactedText,
      redactionCount: redaction.redactionCount,
      categories: redaction.categories
    });
  }

  const result = await generateCardWithAI(rawMode, redaction.redactedText);
  recordAudit('CARD_VALIDATED_3LINE', rawMode, result.card.risk);

  return res.json({
    ...result.card,
    redactedCue: redaction.redactedText,
    redactionCount: redaction.redactionCount,
    redactionCategories: redaction.categories,
    provider: result.provider,
    latencyMs: result.latencyMs,
    schemaValid: result.schemaValid
  });
});

app.post('/api/telegram/pull', async (req, res) => {
  const mode = String(req.body?.mode || 'devops') as ModeId;
  const botToken = String(req.body?.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(req.body?.telegramChatId || process.env.TELEGRAM_CHAT_ID || '').trim();

  if (botToken) {
    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates?limit=5`);
      if (tgRes.ok) {
        const tgData = (await tgRes.json()) as {
          ok?: boolean;
          result?: Array<{
            update_id: number;
            message?: {
              message_id: number;
              chat?: { id: number; title?: string; username?: string };
              from?: { username?: string; first_name?: string };
              text?: string;
            };
          }>;
        };
        const latestMsg = [...(tgData.result || [])].reverse().find((u) => u.message?.text)?.message;
        if (latestMsg && latestMsg.text) {
          recordAudit('TELEGRAM_BOT_PULL_LIVE', mode, 'MEDIUM');
          return res.json({
            ok: true,
            source: 'LIVE_TELEGRAM_BOT_API',
            chatTitle: latestMsg.chat?.title || latestMsg.chat?.username || String(latestMsg.chat?.id || chatId),
            sender: latestMsg.from?.username ? `@${latestMsg.from.username}` : latestMsg.from?.first_name || '@telegram_user',
            messageId: latestMsg.message_id,
            text: latestMsg.text
          });
        }
      }
    } catch {
      // Fall through to simulated Telegram webhook payload if token unreachable
    }
  }

  const samplePayloads: Record<ModeId, { chatTitle: string; sender: string; messageId: number; text: string }> = {
    devops: {
      chatTitle: '#ops-production-alerts (Telegram Supergroup)',
      sender: '@PagerDutyOpsBot',
      messageId: 8492,
      text: '[TG ALERT #8492] Checkout API p99 latency > 4200ms after deploy v2.4.1; leaked token sk-live-9876543210abcdef posted by sre_oncall@company.com'
    },
    sales: {
      chatTitle: '#deal-desk-approvals (Telegram Group)',
      sender: '@EnterpriseSalesBot',
      messageId: 3104,
      text: '[TG DEAL #3104] Client Name: Elena Rostova at Horizon Corp requesting 22% discount vs RivalCloud; contact elena@horizon.io'
    },
    retail: {
      chatTitle: '#warehouse-floor-ledger (Telegram Channel)',
      sender: '@FloorScannerBot',
      messageId: 5921,
      text: 'SKU 402 · expected 20 · counted 14 · damaged 2'
    },
    health: {
      chatTitle: '#ward-4b-handover (Synthetic Demo)',
      sender: '@ShiftHandoverBot',
      messageId: 1029,
      text: 'Bed 14B · J.D. · Post-op hr 6 · O2 sat 91% on room air · BP 148/92 · temp 38.1C · labs pending'
    },
    legal: {
      chatTitle: '#counsel- escalations (Demo)',
      sender: '@LegalDeskBot',
      messageId: 2041,
      text: 'Vendor MSA §14: uncapped indemnity + IP assignment of background tools + liability cap 1x monthly fee'
    },
    field: {
      chatTitle: '#hvac-dispatch-feed (Demo)',
      sender: '@FieldDispatchBot',
      messageId: 7731,
      text: 'Unit Chiller-04 · high discharge pressure alarm · 480V breaker panel closed · LOTO tag not yet verified'
    },
    hospitality: {
      chatTitle: '#kitchen-pass-vip (Demo)',
      sender: '@KitchenPassBot',
      messageId: 9012,
      text: 'Table 12 · severe peanut & sesame allergy · ordering satay glazed sea bass · shared wok station'
    }
  };

  const sample = samplePayloads[mode] || samplePayloads.devops;
  recordAudit(`TELEGRAM_INGEST (#${sample.messageId})`, mode, 'LOW');
  return res.json({
    ok: true,
    source: 'TELEGRAM_WEBHOOK_BRIDGE',
    ...sample
  });
});

app.post('/api/confirm', async (req, res) => {
  const mode = String(req.body?.mode || 'devops') as ModeId;
  const card = req.body?.card as LumenCard | undefined;
  const explicitConfirmation = Boolean(req.body?.confirmed);
  const riskGateAcknowledged = Boolean(req.body?.riskGateAcknowledged);
  const telegramBotToken = String(req.body?.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const telegramChatId = String(req.body?.telegramChatId || process.env.TELEGRAM_CHAT_ID || '').trim();

  if (!MODE_CONFIGS[mode]) {
    return res.status(400).json({ error: 'Unsupported mode' });
  }

  if (!explicitConfirmation || !card) {
    recordAudit('UNCONFIRMED_EXECUTION_BLOCKED', mode, 'HIGH');
    return res.status(403).json({
      error: 'Action rejected: explicit wearer confirmation is mandatory before execution.'
    });
  }

  const validated = validateLumenCard(card, mode);
  if ((validated.card.risk === 'HIGH' || validated.card.risk === 'URGENT') && !riskGateAcknowledged) {
    recordAudit('RISK_GATE_BLOCKED', mode, validated.card.risk);
    return res.status(422).json({
      error: `${validated.card.risk} risk action requires risk-gate acknowledgment before dispatch.`
    });
  }

  const webhookUrl = process.env.WEBHOOK_URL;
  const channelMap: Record<ModeId, string> = {
    devops: webhookUrl ? 'Configured Incident Webhook (#ops-incidents)' : 'Telegram / In-Memory Incident Queue (#ops-production-alerts)',
    sales: webhookUrl ? 'Configured Sales Deal-Desk Webhook' : 'Telegram / Deal-Desk Queue (#deal-desk-approvals)',
    retail: 'Telegram Manager Alert & Server In-Memory Retail Ledger',
    health: 'Synthetic Clinician Handover Queue (Demo Only)',
    legal: 'Synthetic Counsel Escalation Queue (Playbook v4.2 Demo)',
    field: 'Synthetic Lockout-Tagout Job Log (Demo Only)',
    hospitality: 'Synthetic Kitchen Ticket Pass (Demo Only)'
  };

  let status: 'RECORDED_LOCAL_QUEUE' | 'WEBHOOK_DISPATCHED' = 'RECORDED_LOCAL_QUEUE';
  let channelLabel = channelMap[mode];

  // 1. Live Telegram Bot API sendMessage dispatch if Bot Token + Chat ID are provided
  if (telegramBotToken && telegramChatId) {
    try {
      const tgText = [
        `🟢 *EYE-N. // EVEN G2 CONFIRMED ACTION*`,
        `*Mode:* ${validated.card.title} (${validated.card.risk})`,
        `01: ${validated.card.lines[0]}`,
        `02: ${validated.card.lines[1]}`,
        `03: ${validated.card.lines[2]}`,
        `*Confirmed Action:* ${validated.card.action} (via Even G2 Temple TAP)`
      ].join('\n');

      const tgRes = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: telegramChatId,
          text: tgText
        })
      });
      if (tgRes.ok) {
        status = 'WEBHOOK_DISPATCHED';
        channelLabel = `Telegram Bot API (chat_id: ${telegramChatId})`;
      }
    } catch {
      // Fallback to local queue if unreachable
    }
  } else if (webhookUrl) {
    try {
      const hookRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app: 'EYE-N.',
          mode,
          card: validated.card,
          timestamp: new Date().toISOString()
        })
      });
      if (hookRes.ok) {
        status = 'WEBHOOK_DISPATCHED';
      }
    } catch {
      // Keep RECORDED_LOCAL_QUEUE if optional webhook is unreachable
    }
  }

  const receipt: ActionReceipt = {
    id: `ACT-${Date.now().toString(36).toUpperCase()}`,
    mode,
    title: validated.card.title,
    action: validated.card.action,
    risk: validated.card.risk,
    channel: channelLabel,
    status,
    timestamp: new Date().toLocaleTimeString()
  };

  confirmedActions.unshift(receipt);
  confirmedActions = confirmedActions.slice(0, 15);
  recordAudit(`ACTION_CONFIRMED (${receipt.status})`, mode, validated.card.risk);

  return res.json({
    ok: true,
    receipt,
    confirmedActions,
    auditLog: serverAuditLog
  });
});

app.post('/api/retail/commit', (req, res) => {
  const cue = String(req.body?.cue || '');
  const managerOverride = Boolean(req.body?.managerOverride);
  const thresholdPercent = Number(req.body?.thresholdPercent) || 20;

  const variance = calculateRetailVariance(cue, thresholdPercent);
  if (!variance) {
    return res.status(400).json({
      error:
        'Could not parse SKU, expected, and counted quantities (e.g. "SKU 402 · expected 20 · counted 14 · damaged 2").'
    });
  }

  if (variance.requiresManagerGate && !managerOverride) {
    recordAudit(
      `RETAIL_SHRINKAGE_GATE_BLOCKED (${variance.variancePercent}% > ${variance.thresholdPercent}%)`,
      'retail',
      'HIGH'
    );
    return res.status(422).json({
      error: `Shrinkage variance is ${variance.variancePercent}% (exceeds ${variance.thresholdPercent}% threshold). Manager confirmation is required to commit.`,
      variance
    });
  }

  const row: RetailLedgerRow = {
    id: `LEDGER-${Date.now().toString(36).toUpperCase()}`,
    sku: variance.sku,
    expected: variance.expected,
    counted: variance.counted,
    damaged: variance.damaged,
    thresholdPercent: variance.thresholdPercent,
    variancePercent: variance.variancePercent,
    status: 'COMMITTED',
    committedAt: Date.now(),
    timestamp: new Date().toLocaleTimeString()
  };

  retailLedger.unshift(row);
  retailLedger = retailLedger.slice(0, 12);
  recordAudit(
    variance.requiresManagerGate ? 'RETAIL_COMMIT_MANAGER_APPROVED' : 'RETAIL_LEDGER_COMMITTED',
    'retail',
    variance.requiresManagerGate ? 'HIGH' : 'LOW'
  );

  return res.json({
    ok: true,
    row,
    variance,
    undoDeadline: row.committedAt + 10000,
    ledger: retailLedger,
    auditLog: serverAuditLog
  });
});

app.post('/api/retail/undo', (req, res) => {
  const rowId = String(req.body?.rowId || '');
  const target = rowId
    ? retailLedger.find((r) => r.id === rowId && r.status === 'COMMITTED')
    : retailLedger.find((r) => r.status === 'COMMITTED');

  if (!target) {
    return res.status(404).json({ error: 'No active committed ledger row found to revert.' });
  }

  const elapsed = Date.now() - target.committedAt;
  if (elapsed > 10500) {
    recordAudit('RETAIL_UNDO_EXPIRED', 'retail', 'MEDIUM');
    return res.status(400).json({ error: '10-second undo window has expired.' });
  }

  target.status = 'REVERTED';
  recordAudit(`RETAIL_REVERTED (SKU ${target.sku})`, 'retail', 'LOW');

  return res.json({
    ok: true,
    revertedRow: target,
    ledger: retailLedger,
    auditLog: serverAuditLog
  });
});

app.post('/api/wipe', (_req, res) => {
  serverAuditLog = [];
  confirmedActions = [];
  retailLedger = [];
  return res.json({
    ok: true,
    wipedAt: new Date().toISOString(),
    scope: 'Transient browser state + backend in-memory session queues cleared.'
  });
});

app.get('/api/state', (_req, res) => {
  res.json({
    auditLog: serverAuditLog,
    confirmedActions,
    retailLedger
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'EYE-N.',
    tagline: 'See it. Solve it. Send it.',
    status: 'live-ready',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY),
    webhookConfigured: Boolean(process.env.WEBHOOK_URL)
  });
});

app.get('/api/download/video', (_req, res) => {
  const videoPath = path.resolve(process.cwd(), 'public', 'EYE-N_Laptop_1080p_Voiceover.mp4');
  res.download(videoPath, 'EYE-N_Laptop_1080p_Voiceover.mp4');
});

app.get('/api/download/code', (_req, res) => {
  const archivePath = path.resolve(process.cwd(), 'public', 'EYE-N_Final_Submission.tar.gz');
  res.download(archivePath, 'EYE-N_Final_Submission.tar.gz');
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`EYE-N. Full-Stack Server running on http://0.0.0.0:${port}`);
  });
}

startServer();
