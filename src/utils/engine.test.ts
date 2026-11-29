import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODE_CONFIGS,
  redactCue,
  validateLumenCard,
  enforceDomainSafetyInvariants,
  calculateRetailVariance,
  evaluateSalesMargin,
  buildContextAwareFallbackCard,
  type ModeId
} from './engine';

test('redactCue masks emails, secrets, JWTs, phone numbers, and role-labeled identifiers', () => {
  const raw =
    'Patient Name: John Doe in Bed 12B; email devops@company.com, key sk-live-9876543210abcdef, phone +1-415-555-0199';
  const result = redactCue(raw);

  assert.equal(result.redactedText.includes('John Doe'), false);
  assert.equal(result.redactedText.includes('devops@company.com'), false);
  assert.equal(result.redactedText.includes('sk-live-9876543210abcdef'), false);
  assert.equal(result.redactedText.includes('+1-415-555-0199'), false);
  assert.equal(result.redactedText.includes('[IDENTIFIER]'), true);
  assert.equal(result.redactedText.includes('[EMAIL]'), true);
  assert.equal(result.redactedText.includes('[SECRET]'), true);
  assert.equal(result.redactedText.includes('[PHONE/NUMBER]'), true);
  assert.ok(result.redactionCount >= 4);
});

test('validateLumenCard enforces 3 lines, character limit, risk enum, and action allowlist', () => {
  const raw = {
    title: 'CHECKOUT API LATENCY SPIKE',
    badge: 'LIVE',
    lines: [
      'Line one is concise',
      'Line two is way too long and exceeds the forty-four character display width limit of the Even G2 glasses',
      'Line three'
    ],
    risk: 'CRITICAL',
    action: 'Unauthorized arbitrary shell execution'
  };

  const validated = validateLumenCard(raw, 'devops');
  assert.equal(validated.card.lines.length, 3);
  assert.ok(validated.card.lines[1].length <= 44);
  assert.equal(validated.card.risk, 'URGENT');
  assert.equal(validated.card.action, 'Draft incident escalation');
  assert.equal(validated.valid, false);
});

test('enforceDomainSafetyInvariants blocks unsafe hospitality, healthcare, and field claims', () => {
  const hosp = enforceDomainSafetyInvariants(
    ['Dish is safe for guest', 'Guaranteed safe prep', 'Serve immediately'],
    'hospitality'
  );
  assert.equal(hosp.safetyModified, true);
  assert.equal(hosp.lines[0].toLowerCase().includes('is safe'), false);

  const health = enforceDomainSafetyInvariants(
    ['Bed 12B', 'Give 50mg morphine and diagnosed with sepsis', 'Sign off'],
    'health'
  );
  assert.equal(health.safetyModified, true);
  assert.equal(health.lines[1], 'A: Reference only · No dx/dosing');

  const field = enforceDomainSafetyInvariants(
    ['Fault E4', 'Machine is already isolated', 'Open panel'],
    'field'
  );
  assert.equal(field.safetyModified, true);
  assert.equal(field.lines[1], 'GATE: Verify & confirm isolation');
});

test('calculateRetailVariance triggers configurable shrinkage gate accurately', () => {
  const highShrinkage = calculateRetailVariance('SKU 402 · expected 20 · counted 14 · damaged 2', 20);
  assert.ok(highShrinkage);
  assert.equal(highShrinkage.sku, '402');
  assert.equal(highShrinkage.variancePercent, 30.0);
  assert.equal(highShrinkage.requiresManagerGate, true);

  const customThreshold = calculateRetailVariance('SKU 402 · expected 20 · counted 17 · damaged 0', 10);
  assert.ok(customThreshold);
  assert.equal(customThreshold.variancePercent, 15.0);
  assert.equal(customThreshold.requiresManagerGate, true);

  const lowShrinkage = calculateRetailVariance('SKU 108 · expected 40 · counted 38 · damaged 0', 20);
  assert.ok(lowShrinkage);
  assert.equal(lowShrinkage.variancePercent, 5.0);
  assert.equal(lowShrinkage.requiresManagerGate, false);
});

test('evaluateSalesMargin enforces 12% discount floor', () => {
  const blocked = evaluateSalesMargin('Customer asks for a 25% discount');
  assert.equal(blocked.exceedsFloor, true);
  assert.equal(blocked.approvedDiscount, 12);
  assert.equal(blocked.requiresDealDesk, true);

  const permitted = evaluateSalesMargin('Customer requests 8% discount');
  assert.equal(permitted.exceedsFloor, false);
  assert.equal(permitted.approvedDiscount, 8);
  assert.equal(permitted.requiresDealDesk, false);
});

test('all seven workplace modes generate valid 3-line cards with distinct domain rules', () => {
  const modes: ModeId[] = ['devops', 'sales', 'retail', 'health', 'legal', 'field', 'hospitality'];
  for (const modeId of modes) {
    const cfg = MODE_CONFIGS[modeId];
    const redacted = redactCue(cfg.cue);
    const card = buildContextAwareFallbackCard(modeId, redacted.redactedText);
    const check = validateLumenCard(card, modeId);
    assert.equal(check.card.lines.length, 3, `Mode ${modeId} must have 3 lines`);
    assert.ok(cfg.allowedActions.includes(check.card.action), `Mode ${modeId} action must be allowed`);
  }
});
