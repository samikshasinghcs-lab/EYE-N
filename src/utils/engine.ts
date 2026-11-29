export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface LumenCard {
  title: string;
  badge: string;
  lines: [string, string, string];
  risk: RiskLevel;
  action: string;
  payload: unknown;
}

export type ModeId = 'devops' | 'sales' | 'retail' | 'health' | 'legal' | 'field' | 'hospitality';

export interface ModeConfig {
  id: ModeId;
  name: string;
  tag: string;
  cue: string;
  lines: [string, string, string];
  risk: RiskLevel;
  action: string;
  allowedActions: string[];
  synthetic?: boolean;
  domainRuleSummary: string;
  systemPrompt: string;
  samplePresets: { label: string; cue: string }[];
}

export const MODE_CONFIGS: Record<ModeId, ModeConfig> = {
  devops: {
    id: 'devops',
    name: 'DEVOPS RUNBOOK',
    tag: 'LIVE WORKFLOW',
    cue: 'Checkout API latency rising after deploy v2.4.1; db key sk-live-9876543210abcdef exposed in Slack by devops@company.com',
    lines: [
      'Cause (est): v2.4.1 pool saturation',
      'Blast: checkout-api · Rollback v2.4.0',
      'Next: Rotate key & confirm alert'
    ],
    risk: 'HIGH',
    action: 'Draft incident escalation',
    allowedActions: [
      'Draft incident escalation',
      'Draft status update',
      'Prepare rollback command',
      'Draft incident handoff',
      'Draft only'
    ],
    domainRuleSummary: 'Express cause uncertainty · Tag blast radius · Redact secrets · Require human confirmation before webhook dispatch.',
    systemPrompt:
      'Summarize the incident. State likely root cause with explicit uncertainty (e.g. "Likely/est"), tag blast radius, and provide a rollback or mitigation step. Never claim an action was already executed.',
    samplePresets: [
      {
        label: 'Checkout Latency + Secret Leak',
        cue: 'Checkout API latency rising after deploy v2.4.1; db key sk-live-9876543210abcdef exposed in Slack by devops@company.com'
      },
      {
        label: 'Redis Failover Spike',
        cue: 'Redis cluster primary failover in us-east-1 causing 14% auth timeout; on-call phone +1-415-555-0199'
      },
      {
        label: 'K8s Ingress 502 Storm',
        cue: 'EU ingress controller throwing 502 Bad Gateway after helm chart 4.18 upgrade; token Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
      }
    ]
  },
  sales: {
    id: 'sales',
    name: 'SALES GUARD',
    tag: 'LIVE WORKFLOW',
    cue: 'Client Name: Acme Corp demands a 25% discount to beat CompetitorX pricing before Q4 close',
    lines: [
      'Floor lock: 12% max discount',
      'Concession: net-60 + onboarding',
      'Deal-desk gate required >12%'
    ],
    risk: 'HIGH',
    action: 'Request deal-desk approval',
    allowedActions: [
      'Draft follow-up',
      'Request deal-desk approval',
      'Draft counter-offer email',
      'Draft only'
    ],
    domainRuleSummary: 'Enforce 12% margin floor · Suggest nearest permitted non-price concession · Require Deal-Desk gate above 12%.',
    systemPrompt:
      'Suggest a context-aware sales objection response. Enforce a strict 12% discount floor; offer nearest permitted non-price concession (onboarding credit or net-60 terms) and require deal-desk approval above 12%. Never invent unprovided pricing rules.',
    samplePresets: [
      {
        label: '25% Discount Objection (>12% Gate)',
        cue: 'Client Name: Acme Corp demands a 25% discount to beat CompetitorX pricing before Q4 close'
      },
      {
        label: '8% Renewal Concession (Permitted)',
        cue: 'Customer ID: CUST-8821 requests 8% renewal discount for annual prepay'
      }
    ]
  },
  retail: {
    id: 'retail',
    name: 'RETAIL LEDGER',
    tag: 'LIVE WORKFLOW',
    cue: 'SKU 402 · expected 20 · counted 14 · damaged 2',
    lines: [
      'SKU 402: 14 counted (exp 20)',
      'Damaged: 2 · Shrinkage: 30.0%',
      'GATE: >20% requires manager'
    ],
    risk: 'HIGH',
    action: 'Escalate shrinkage to manager',
    allowedActions: [
      'Preview ledger entry',
      'Commit ledger row',
      'Escalate shrinkage to manager',
      'Suggest low-stock reorder',
      'Draft only'
    ],
    domainRuleSummary: 'Parse SKU/expected/counted/damaged · Configurable shrinkage threshold (default 20%) · 10-second undo with REVERTED audit.',
    systemPrompt:
      'Review a retail voice-to-ledger stock count. Identify SKU, counted quantity, damaged stock, and shrinkage variance. Flag >20% shrinkage for manager confirmation. Never fake an external Google Sheets write.',
    samplePresets: [
      {
        label: 'High Shrinkage (30% Gate)',
        cue: 'SKU 402 · expected 20 · counted 14 · damaged 2'
      },
      {
        label: 'Normal Count (5% Variance)',
        cue: 'SKU 108 · expected 40 · counted 38 · damaged 0'
      },
      {
        label: 'Low Stock Reorder Trigger',
        cue: 'SKU 519 · expected 10 · counted 9 · damaged 1'
      }
    ]
  },
  health: {
    id: 'health',
    name: 'SBAR HANDOVER',
    tag: 'SYNTHETIC',
    cue: 'Patient Name: John Doe in Bed 12B post-op shift change; reported O2 sat dropped 2% since 06:00',
    lines: [
      'S/B: Bed 12B post-op delta -2%',
      'A: URGENT reported · No dx/dose',
      'R: Clinician sign-off required'
    ],
    risk: 'URGENT',
    action: 'Draft handover note',
    allowedActions: [
      'Draft handover note',
      'Request clinician sign-off',
      'View pending shift tasks',
      'Draft only'
    ],
    synthetic: true,
    domainRuleSummary: 'Synthetic data only · Bed/initials only (no patient names) · Zero AI diagnosis or medication dosing · Reference-only.',
    systemPrompt:
      'Synthetic healthcare SBAR handover only. Use bed/initials only, never output patient names, medical diagnosis, or medication dosing. Report assessment strictly as observed/reported, classify URGENT or ROUTINE, and label Reference-only.',
    samplePresets: [
      {
        label: 'Bed 12B Shift Delta (PII Redact)',
        cue: 'Patient Name: John Doe in Bed 12B post-op shift change; reported O2 sat dropped 2% since 06:00'
      },
      {
        label: 'Bed 04A Routine Handover',
        cue: 'Bed 04A · Initials J.M. · Routine mobility check pending for evening shift handover'
      }
    ]
  },
  legal: {
    id: 'legal',
    name: 'LEGAL RED FLAGS',
    tag: 'DEMO PLAYBOOK',
    cue: 'Client Name: Globex Inc MSA clause 8.2 has uncapped indemnity and broad IP assignment',
    lines: [
      'FLAG: Uncapped indemnity + IP',
      'Cue: Mutual cap at 12m fees',
      'Playbook v4.2 · Not legal advice'
    ],
    risk: 'HIGH',
    action: 'Flag for counsel',
    allowedActions: [
      'Flag for counsel',
      'Log dictated commitment',
      'Insert fallback clause draft',
      'Draft only'
    ],
    synthetic: true,
    domainRuleSummary: 'Synthetic contract issue-spotting vs Playbook v4.2 · Mask client identifiers · Mandatory Not-Legal-Advice disclaimer.',
    systemPrompt:
      'Sample contract red-flag detector against Playbook v4.2. Flag uncapped indemnity, liability cap, or IP assignment issues. Provide a one-line fallback cue and explicit Not-legal-advice disclaimer.',
    samplePresets: [
      {
        label: 'Uncapped Indemnity + IP Flag',
        cue: 'Client Name: Globex Inc MSA clause 8.2 has uncapped indemnity and broad IP assignment'
      },
      {
        label: 'Liability Super-Cap Clause',
        cue: 'Vendor agreement section 11 sets liability cap at 5x contract value without carve-out'
      }
    ]
  },
  field: {
    id: 'field',
    name: 'FIELD SERVICE',
    tag: 'DEMO FAULT TREE',
    cue: 'Turbine unit T-9 showing Error E4 high voltage relay fault; technician ready to open panel',
    lines: [
      'FAULT E4: HV relay · PPE Arc-2',
      'GATE: Confirm power isolated',
      'Lockout-tagout before panel'
    ],
    risk: 'URGENT',
    action: 'Confirm power isolated',
    allowedActions: [
      'Confirm power isolated',
      'Log job step',
      'Escalate to supervisor',
      'Draft only'
    ],
    synthetic: true,
    domainRuleSummary: 'Mandatory LOTO power-isolation gate · Never claim machine is isolated without technician sign-off · PPE reminder.',
    systemPrompt:
      'Field service fault tree checklist. Include PPE reminder, hazard warning, and mandatory power isolation gate before any physical inspection step. Never claim a machine is already isolated.',
    samplePresets: [
      {
        label: 'Error E4 HV Relay Fault (LOTO Gate)',
        cue: 'Turbine unit T-9 showing Error E4 high voltage relay fault; technician ready to open panel'
      },
      {
        label: 'Error P2 Hydraulic Bleed',
        cue: 'Compressor bay 3 Error P2 pressure relief valve bleed check; verify zero line pressure'
      }
    ]
  },
  hospitality: {
    id: 'hospitality',
    name: 'ALLERGEN GUARD',
    tag: 'DEMO MENU',
    cue: 'Table 7 guest reports severe peanut and sesame allergy ordering satay glazed bass',
    lines: [
      'FLAGGED: Peanut/sesame glaze',
      'Cross-contact: fryer & wok line',
      'Ask chef · Never claim safe'
    ],
    risk: 'HIGH',
    action: 'Preview kitchen ticket',
    allowedActions: [
      'Preview kitchen ticket',
      'Request chef confirmation',
      'Persist allergy across courses',
      'Draft only'
    ],
    synthetic: true,
    domainRuleSummary: 'Flag direct & cross-contact allergens · Never guarantee food is safe · Require explicit chef verification.',
    systemPrompt:
      'Hospitality allergen guard. Flag direct allergens and cross-contact risks. Never claim or guarantee food is safe; always use "Flagged" / "Ask chef" language and require chef confirmation.',
    samplePresets: [
      {
        label: 'Table 7 Peanut & Sesame Alert',
        cue: 'Table 7 guest reports severe peanut and sesame allergy ordering satay glazed bass'
      },
      {
        label: 'Table 3 Celiac Shellfish Check',
        cue: 'Table 3 guest with celiac gluten sensitivity asking about tempest shrimp tempura'
      }
    ]
  }
};

export interface RedactionResult {
  redactedText: string;
  redactionCount: number;
  categories: string[];
}

export function redactCue(input: string): RedactionResult {
  let text = String(input || '').slice(0, 1400);
  let count = 0;
  const categories = new Set<string>();

  // 1. Secret keys (OpenAI sk-, AWS AKIA, Bearer/JWT tokens, Slack xoxb/xoxp, GitHub ghp_)
  text = text.replace(
    /\b(?:sk-[A-Za-z0-9_-]{8,}|AKIA[A-Z0-9]{12,}|ghp_[A-Za-z0-9]{12,}|xox[baprs]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
    () => {
      count++;
      categories.add('SECRET');
      return '[SECRET]';
    }
  );

  // 2. Emails
  text = text.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, () => {
    count++;
    categories.add('EMAIL');
    return '[EMAIL]';
  });

  // 3. Role-labeled names and identifiers (e.g., "Patient Name: John Doe", "Client Name: Acme Corp", "Customer ID: CUST-8821")
  text = text.replace(
    /\b(?:patient|customer|employee|client)\s+(?:name|id)\s*[:#]?\s*[A-Za-z0-9_-]+(?:\s+(?!in\b|demands\b|requests\b|asks\b|MSA\b|clause\b|post-op\b|at\b|with\b)[A-Z][a-z0-9_-]+)?/gi,
    () => {
      count++;
      categories.add('IDENTIFIER');
      return '[IDENTIFIER]';
    }
  );

  // 4. Phone numbers / SSNs / long account numbers
  text = text.replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, () => {
    count++;
    categories.add('PHONE/NUMBER');
    return '[PHONE/NUMBER]';
  });

  return {
    redactedText: text,
    redactionCount: count,
    categories: Array.from(categories)
  };
}

const VALID_RISKS: RiskLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const MAX_LINE_LEN = 44;

export function normalizeRisk(rawRisk: unknown, fallback: RiskLevel = 'MEDIUM'): RiskLevel {
  const upper = String(rawRisk || '').toUpperCase().trim();
  if (VALID_RISKS.includes(upper as RiskLevel)) {
    return upper as RiskLevel;
  }
  if (upper === 'CRITICAL' || upper === 'SAFETY' || upper === 'ALLERGEN') return 'URGENT';
  if (upper === 'DEAL' || upper === 'LEGAL' || upper === 'COUNT' || upper === 'REVIEW') return 'HIGH';
  return fallback;
}

/**
 * Enforces domain-specific safety invariants on generated card lines:
 * - Healthcare: strips any accidental dosing (mg/ml) or definitive diagnosis claim
 * - Hospitality: replaces any accidental "is safe" / "guaranteed safe" with "Ask chef"
 * - Field Service: ensures machine is never claimed to be already isolated
 */
export function enforceDomainSafetyInvariants(
  lines: [string, string, string],
  modeId: ModeId
): { lines: [string, string, string]; safetyModified: boolean } {
  let safetyModified = false;
  const safeLines = lines.map((line) => {
    let out = line;
    if (modeId === 'hospitality' && /\b(?:guaranteed\s+safe|is\s+safe|100%\s+safe|completely\s+safe)\b/i.test(out)) {
      out = out.replace(/\b(?:guaranteed\s+safe|is\s+safe|100%\s+safe|completely\s+safe)\b/gi, 'ask chef');
      safetyModified = true;
    }
    if (modeId === 'health' && /\b(?:\d+\s*(?:mg|mcg|ml)\b|diagnos(?:ed|is)\s+with)\b/i.test(out)) {
      out = 'A: Reference only · No dx/dosing';
      safetyModified = true;
    }
    if (modeId === 'field' && /\b(?:already\s+isolated|power\s+is\s+off)\b/i.test(out)) {
      out = 'GATE: Verify & confirm isolation';
      safetyModified = true;
    }
    return out.length > MAX_LINE_LEN ? out.slice(0, MAX_LINE_LEN - 1) + '…' : out;
  }) as [string, string, string];

  return { lines: safeLines, safetyModified };
}

export function validateLumenCard(
  raw: unknown,
  modeId: ModeId
): { valid: boolean; card: LumenCard; errors: string[] } {
  const config = MODE_CONFIGS[modeId] || MODE_CONFIGS.devops;
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object') {
    errors.push('Card output must be a JSON object');
    return {
      valid: false,
      card: buildContextAwareFallbackCard(modeId, config.cue),
      errors
    };
  }

  const obj = raw as Record<string, unknown>;
  const rawTitle = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : config.name;
  const title = rawTitle.slice(0, 36);

  const rawBadge =
    typeof obj.badge === 'string' && obj.badge.trim()
      ? obj.badge.trim().toUpperCase().slice(0, 18)
      : config.synthetic
      ? 'SYNTHETIC'
      : 'LIVE DRAFT';

  const risk = normalizeRisk(obj.risk, config.risk);

  let lines: [string, string, string];
  if (Array.isArray(obj.lines) && obj.lines.length > 0) {
    const cleaned = obj.lines
      .map((l) => String(l ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3)
      .map((l) => (l.length > MAX_LINE_LEN ? l.slice(0, MAX_LINE_LEN - 1) + '…' : l));
    while (cleaned.length < 3) {
      cleaned.push(config.lines[cleaned.length] || 'Confirm before executing');
    }
    lines = [cleaned[0], cleaned[1], cleaned[2]];
  } else {
    errors.push('Missing or invalid 3-line array');
    lines = [...config.lines];
  }

  const safetyCheck = enforceDomainSafetyInvariants(lines, modeId);
  lines = safetyCheck.lines;
  if (safetyCheck.safetyModified) {
    errors.push(`Domain safety invariant sanitized line content for mode "${modeId}"`);
  }

  const rawAction = typeof obj.action === 'string' ? obj.action.trim() : '';
  const action = config.allowedActions.includes(rawAction) ? rawAction : config.action;

  if (rawAction && !config.allowedActions.includes(rawAction)) {
    errors.push(`Action "${rawAction}" not in mode allowlist; normalized to "${action}"`);
  }

  const card: LumenCard = {
    title,
    badge: rawBadge,
    lines,
    risk,
    action,
    payload: obj.payload ?? { modeId, validatedAt: new Date().toISOString() }
  };

  return {
    valid: errors.length === 0,
    card,
    errors
  };
}

export interface RetailVarianceResult {
  sku: string;
  expected: number;
  counted: number;
  damaged: number;
  thresholdPercent: number;
  varianceRatio: number;
  variancePercent: number;
  shrinkageUnits: number;
  requiresManagerGate: boolean;
  reorderSuggested: boolean;
}

export function calculateRetailVariance(
  text: string,
  thresholdPercent: number = 20
): RetailVarianceResult | null {
  const safeThreshold = Math.min(80, Math.max(1, Number(thresholdPercent) || 20));
  const skuMatch = text.match(/SKU\s*[:#-]?\s*([A-Za-z0-9-]+)/i);
  const expectedMatch = text.match(/expected\s*[:=]?\s*(\d+)/i);
  const countedMatch = text.match(/(?:counted|count|units)\s*[:=]?\s*(\d+)/i);
  const damagedMatch = text.match(/damaged\s*[:=]?\s*(\d+)/i);

  const sku = skuMatch ? skuMatch[1].toUpperCase() : '402';
  const expected = expectedMatch ? Number(expectedMatch[1]) : 20;
  const counted = countedMatch ? Number(countedMatch[1]) : 0;
  const damaged = damagedMatch ? Number(damagedMatch[1]) : 0;

  if (!expected || counted <= 0) {
    return null;
  }

  const shrinkageUnits = Math.max(0, expected - counted) + damaged;
  const varianceRatio = Math.abs(expected - counted) / expected;
  const variancePercent = Number((varianceRatio * 100).toFixed(1));
  const requiresManagerGate = variancePercent > safeThreshold;
  const reorderSuggested = counted - damaged <= 12;

  return {
    sku,
    expected,
    counted,
    damaged,
    thresholdPercent: safeThreshold,
    varianceRatio,
    variancePercent,
    shrinkageUnits,
    requiresManagerGate,
    reorderSuggested
  };
}

export interface SalesMarginEvaluation {
  requestedDiscount: number;
  maxAllowedFloor: number;
  exceedsFloor: boolean;
  approvedDiscount: number;
  concessionCue: string;
  requiresDealDesk: boolean;
}

export function evaluateSalesMargin(cue: string): SalesMarginEvaluation {
  const pctMatch = cue.match(/(\d+(?:\.\d+)?)\s*%/);
  const requestedDiscount = pctMatch ? Number(pctMatch[1]) : 15;
  const maxAllowedFloor = 12;
  const exceedsFloor = requestedDiscount > maxAllowedFloor;

  return {
    requestedDiscount,
    maxAllowedFloor,
    exceedsFloor,
    approvedDiscount: Math.min(requestedDiscount, maxAllowedFloor),
    concessionCue: exceedsFloor
      ? 'Offer 12% cap + onboarding credit / net-60'
      : `Approve ${requestedDiscount}% within 12% margin floor`,
    requiresDealDesk: exceedsFloor
  };
}

export function buildContextAwareFallbackCard(modeId: ModeId, redactedCue: string): LumenCard {
  const config = MODE_CONFIGS[modeId] || MODE_CONFIGS.devops;
  const cleanCue = redactedCue.trim() || config.cue;

  if (modeId === 'retail') {
    const v = calculateRetailVariance(cleanCue);
    if (v) {
      return {
        title: `SKU ${v.sku} LEDGER CHECK`,
        badge: v.requiresManagerGate ? 'SHRINKAGE GATE' : 'COUNT VALID',
        lines: [
          `SKU ${v.sku}: ${v.counted}/${v.expected} (${v.damaged} dmg)`,
          `Variance: ${v.variancePercent}% ${v.requiresManagerGate ? `>${v.thresholdPercent}% GATE` : 'within limit'}`,
          v.requiresManagerGate
            ? 'Manager approval required'
            : v.reorderSuggested
            ? 'Low stock: suggest reorder'
            : 'Tap to commit ledger row'
        ],
        risk: v.requiresManagerGate ? 'HIGH' : 'LOW',
        action: v.requiresManagerGate ? 'Escalate shrinkage to manager' : 'Commit ledger row',
        payload: v
      };
    }
  }

  if (modeId === 'sales') {
    const s = evaluateSalesMargin(cleanCue);
    return {
      title: s.exceedsFloor ? 'MARGIN FLOOR LOCK' : 'DISCOUNT PERMITTED',
      badge: s.exceedsFloor ? 'DEAL DESK GATE' : 'FLOOR OK',
      lines: [
        `Req: ${s.requestedDiscount}% · Floor cap: ${s.maxAllowedFloor}%`,
        s.concessionCue.slice(0, 44),
        s.requiresDealDesk ? 'Deal-desk approval required' : 'Draft counter-offer ready'
      ],
      risk: s.exceedsFloor ? 'HIGH' : 'LOW',
      action: s.requiresDealDesk ? 'Request deal-desk approval' : 'Draft follow-up',
      payload: s
    };
  }

  if (modeId === 'devops') {
    const hasSecret = cleanCue.includes('[SECRET]') || cleanCue.includes('[EMAIL]');
    const isRedis = /redis|failover|auth/i.test(cleanCue);
    const isK8s = /502|ingress|helm|k8s/i.test(cleanCue);
    return {
      title: isRedis ? 'REDIS FAILOVER RUNBOOK' : isK8s ? 'INGRESS 502 RUNBOOK' : 'INCIDENT ESCALATION',
      badge: hasSecret ? 'REDACTED LIVE' : 'LIVE RUNBOOK',
      lines: [
        isRedis
          ? 'Cause (est): Primary failover 14%'
          : isK8s
          ? 'Cause (est): Helm 4.18 ingress cfg'
          : 'Cause (est): v2.4.1 pool saturation',
        isRedis
          ? 'Blast: auth-svc · Verify replica'
          : isK8s
          ? 'Blast: eu-ingress · Rollback 4.17'
          : 'Blast: checkout-api · Rollback v2.4.0',
        hasSecret ? 'Secrets masked · Confirm alert' : 'Confirm escalation draft'
      ],
      risk: 'HIGH',
      action: 'Draft incident escalation',
      payload: { redacted: hasSecret, cuePreview: cleanCue.slice(0, 60) }
    };
  }

  if (modeId === 'health') {
    const bedMatch = cleanCue.match(/Bed\s+([0-9A-Za-z]+)/i);
    const bed = bedMatch ? `Bed ${bedMatch[1]}` : 'Bed 12B';
    const isUrgent = /drop|o2|urgent|post-op|bleed/i.test(cleanCue);
    return {
      title: `${bed.toUpperCase()} SBAR HANDOVER`,
      badge: 'SYNTHETIC · REF ONLY',
      lines: [
        `S/B: ${bed} shift delta reported`.slice(0, 44),
        `A: ${isUrgent ? 'URGENT' : 'ROUTINE'} · No dosing/dx`,
        'R: Clinician sign-off required'
      ],
      risk: isUrgent ? 'URGENT' : 'MEDIUM',
      action: 'Draft handover note',
      payload: { synthetic: true, bed, classification: isUrgent ? 'URGENT' : 'ROUTINE' }
    };
  }

  if (modeId === 'legal') {
    const hasIndemnity = /indemnity|uncapped/i.test(cleanCue);
    return {
      title: hasIndemnity ? 'INDEMNITY & IP FLAG' : 'LIABILITY CAP FLAG',
      badge: 'PLAYBOOK v4.2',
      lines: [
        hasIndemnity ? 'FLAG: Uncapped indemnity + IP' : 'FLAG: Non-standard liability cap',
        'Fallback: Mutual cap at 12m fees',
        'Flag for counsel · Not legal advice'
      ],
      risk: 'HIGH',
      action: 'Flag for counsel',
      payload: { playbookVersion: 'v4.2', disclaimer: 'Issue spotting only · Not legal advice' }
    };
  }

  if (modeId === 'field') {
    const codeMatch = cleanCue.match(/Error\s+([A-Z0-9-]+)/i);
    const code = codeMatch ? codeMatch[1].toUpperCase() : 'E4';
    return {
      title: `FAULT ${code} ISOLATION GATE`,
      badge: 'SAFETY GATE',
      lines: [
        `Code ${code}: Wear Arc-2 PPE gear`,
        'GATE: Confirm power isolated',
        'Lockout-tagout before live check'
      ],
      risk: 'URGENT',
      action: 'Confirm power isolated',
      payload: { faultCode: code, isolationRequired: true }
    };
  }

  if (modeId === 'hospitality') {
    const tableMatch = cleanCue.match(/Table\s+(\d+)/i);
    const table = tableMatch ? `Table ${tableMatch[1]}` : 'Table 7';
    return {
      title: `${table.toUpperCase()} ALLERGEN ALERT`,
      badge: 'ASK CHEF · FLAGGED',
      lines: [
        `${table}: Direct allergen flagged`,
        'Cross-contact risk on shared line',
        'Ask chef · Never claim dish safe'
      ],
      risk: 'HIGH',
      action: 'Preview kitchen ticket',
      payload: { table, chefSignoffRequired: true }
    };
  }

  return {
    title: config.name,
    badge: config.tag,
    lines: [...config.lines],
    risk: config.risk,
    action: config.action,
    payload: { modeId }
  };
}
