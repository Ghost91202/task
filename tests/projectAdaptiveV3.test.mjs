import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  checkRoomOrGroupAccess,
  classifyContentDomain,
  getPostDomainRelevance,
  getUserDomain,
} = await import('../utils/domainAccess.ts');

test('Class 10 student is blocked from joining a public DSA room without admin approval', () => {
  const decision = checkRoomOrGroupAccess({
    user: { persona: 'student', subtype: 'school', jobRole: 'general_professional' },
    targetTitle: 'DSA & LeetCode Grind',
    targetDescription: 'Public room for data structures and algorithms',
  });
  assert.equal(decision.userDomain, 'school_k12');
  assert.equal(decision.targetDomain, 'software_tech');
  assert.equal(decision.allowed, false);
  assert.equal(decision.requiresAdminApproval, true);
  assert.match(decision.reason, /admin approval/i);
});

test('Working professional is blocked from joining a public Class 10 / JEE study room without admin approval', () => {
  const decision1 = checkRoomOrGroupAccess({
    user: { persona: 'professional', subtype: 'developer', jobRole: 'software_developer' },
    targetTitle: 'Class 10 CBSE Mathematics Study Room',
  });
  assert.equal(decision1.allowed, false);
  assert.equal(decision1.requiresAdminApproval, true);
  assert.match(decision1.reason, /Working professionals need admin approval/i);

  const decision2 = checkRoomOrGroupAccess({
    user: { persona: 'professional', subtype: 'developer', jobRole: 'software_developer' },
    targetTitle: 'JEE Main 2026 Revision Room',
  });
  assert.equal(decision2.allowed, false);
  assert.equal(decision2.requiresAdminApproval, true);
});

test('Same-domain users, hosts, approved members, and general rooms are allowed', () => {
  const jeeUser = { persona: 'student', subtype: 'competitive_exam', jobRole: 'general_professional' };
  const devUser = { persona: 'professional', subtype: 'developer', jobRole: 'software_developer' };

  assert.equal(checkRoomOrGroupAccess({ user: jeeUser, targetTitle: 'JEE Mock Test Review' }).allowed, true);
  assert.equal(checkRoomOrGroupAccess({ user: devUser, targetTitle: 'Backend API Coding Coworking' }).allowed, true);
  assert.equal(checkRoomOrGroupAccess({ user: devUser, targetTitle: 'Quiet Focus Space' }).allowed, true);
  assert.equal(
    checkRoomOrGroupAccess({
      user: jeeUser,
      targetTitle: 'DSA Group',
      isAlreadyApprovedMember: true,
    }).allowed,
    true
  );
  assert.equal(
    checkRoomOrGroupAccess({
      user: devUser,
      targetTitle: 'Class 10 Study Room',
      isAdminOrHost: true,
    }).allowed,
    true
  );
});

test('Domain classification and community feed relevance filter mismatched posts', () => {
  assert.equal(getUserDomain({ persona: 'professional', subtype: 'developer', jobRole: 'software_developer' }), 'software_tech');
  assert.equal(classifyContentDomain('Fixing React API latency bugs'), 'software_tech');
  assert.equal(classifyContentDomain('CBSE Class 10 board exam notes'), 'school_k12');

  const dev = { persona: 'professional', subtype: 'developer', jobRole: 'software_developer' };
  assert.equal(getPostDomainRelevance(dev, 'System design tips for backend engineers').relevant, true);
  assert.equal(getPostDomainRelevance(dev, 'Class 10 trigonometry homework help').relevant, false);
  assert.equal(getPostDomainRelevance(dev, 'NEET UG biology mock test score').relevant, false);

  const class10 = { persona: 'student', subtype: 'school', jobRole: 'general_professional' };
  assert.equal(getPostDomainRelevance(class10, 'Class 10 CBSE Maths revision plan').relevant, true);
  assert.equal(getPostDomainRelevance(class10, 'SaaS revenue pitch deck feedback').relevant, false);
});
