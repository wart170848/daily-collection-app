import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'),
);

const rulesText = fs.readFileSync(
  path.resolve(process.cwd(), 'firestore.rules'),
  'utf8',
);

test('firestore.rules covers every collection defined in firebase-blueprint.json', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/workspaces/{workspaceId}'));
  assert.ok(paths.includes('/workspaces/{workspaceId}/customers/{customerId}'));
  assert.ok(paths.includes('/workspaces/{workspaceId}/payments/{paymentId}'));

  assert.match(rulesText, /match \/workspaces\/\{workspaceId\}/);
  assert.match(rulesText, /match \/customers\/\{customerId\}/);
  assert.match(rulesText, /match \/payments\/\{paymentId\}/);
});

test('rules enforce Dirty Dozen security invariants', () => {
  // 1. Default deny catch-all
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  // 2. Email verified gate
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  // 3. Path variable ID hardening
  assert.match(rulesText, /isValidId\(workspaceId\)/);
  assert.match(rulesText, /isValidId\(customerId\)/);
  assert.match(rulesText, /isValidId\(paymentId\)/);
  // 4. Terminal state lock for closed customer
  assert.match(rulesText, /existing\(\)\.status != 'closed'/);
  // 5. Server timestamps enforced
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  // 6. Secure list queries check resource.data.ownerId
  assert.match(rulesText, /allow list:.*resource\.data\.ownerId == request\.auth\.uid/);
  // 7. Strict key allowlists on entities
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  // 8. Safe allow get when resource does not exist yet
  assert.match(rulesText, /allow get:[\s\S]*resource == null/);
});
