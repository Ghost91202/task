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
  createDefaultStudioConfig,
  createTasklingSnapshot,
  resolveStudioConfig,
} = await import('../utils/tasklingEngine.ts');
const {
  clampSafePosition,
  isPointInForbiddenZone,
  surfaceRegistry,
} = await import('../features/taskling/avatar/surfaceRegistry.ts');
const {
  pickNextRoamWaypoint,
  selectFamilyMovement,
  stepPhysicsBody,
} = await import('../features/taskling/avatar/movementPhysics.ts');

test('Avatar Studio supports Human, Robot, Animal, and Fantasy families without forcing egg or robot', () => {
  const human = createDefaultStudioConfig('human', 'classic');
  const robot = createDefaultStudioConfig('robot', 'cyber');
  const cat = createDefaultStudioConfig('animal', 'cat');
  const hero = createDefaultStudioConfig('fantasy', 'hero');

  assert.equal(human.family, 'human');
  assert.equal(robot.family, 'robot');
  assert.equal(cat.variant, 'cat');
  assert.equal(hero.hatOrHeadwear, 'mask');

  const snap = createTasklingSnapshot({
    id: 'tkl_6',
    userId: 'u_6',
    name: 'Ari',
    species: 'zen',
    startedAs: 'baby',
    studio: human,
    communicationStyle: 'gentle',
    learningMode: 'self_learning',
  });
  assert.equal(snap.identity.hasHatched, true);
  assert.equal(snap.identity.growthStage, 'toddler');
  assert.equal(resolveStudioConfig(snap.identity.appearance).family, 'human');
});

test('Surface Registry avoids keyboard and forbidden zones during drag-and-drop', () => {
  const surfaces = surfaceRegistry.getSurfacesForScreen('/(tabs)', 390, 844, 44, 34, 0);
  assert.ok(surfaces.length >= 3);

  const zonesWithKeyboard = surfaceRegistry.getForbiddenZones(390, 844, 300);
  assert.equal(isPointInForbiddenZone(150, 700, 72, zonesWithKeyboard), true);

  const safe = clampSafePosition(150, 700, 72, 390, 844, surfaces, zonesWithKeyboard);
  assert.equal(isPointInForbiddenZone(safe.x, safe.y, 72, zonesWithKeyboard), false);
});

test('Screen-Mate physics lands on surfaces, respects presence modes, and maps family motions', () => {
  const surfaces = surfaceRegistry.getSurfacesForScreen('/(tabs)', 390, 844, 44, 34, 0);
  const nav = surfaces.find((s) => s.kind === 'nav_bar');
  let body = {
    x: 100,
    y: 200,
    vx: 0,
    vy: 0,
    facing: 'right',
    onGround: false,
    surfaceId: '',
  };

  for (let i = 0; i < 60; i++) {
    body = stepPhysicsBody(body, { x: 220, y: nav.y - 72 }, surfaces, 72, 0.03);
  }
  assert.equal(body.onGround, true);
  assert.ok(Math.abs(body.y - (nav.y - 72)) < 2);

  assert.equal(selectFamilyMovement('fantasy', 'hero', 'climb'), 'swinging');
  assert.equal(selectFamilyMovement('animal', 'cat', 'jump'), 'pouncing');
  assert.equal(selectFamilyMovement('robot', 'cyber', 'climb'), 'hovering');

  assert.equal(pickNextRoamWaypoint(surfaces, 72, 'hidden'), null);
  assert.equal(pickNextRoamWaypoint(surfaces, 72, 'rest'), null);
  assert.ok(pickNextRoamWaypoint(surfaces, 72, 'free_roam', 0.4) !== null);
});
