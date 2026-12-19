import test from "node:test";
import assert from "node:assert/strict";
import {
  getOnboardingSkipDestination,
  ONBOARDING_REVISIT_STEPS,
  ONBOARDING_STEPS,
} from "../utils/onboardingFlow.ts";
import {
  ONBOARDING_STATE_VERSION,
  createOnboardingState,
  getSceneId,
  getVisibleSceneIds,
  normalizeOnboardingState,
} from "../utils/onboardingState.ts";

test("first-run permissions are presented before personalization and completion", () => {
  assert.ok(ONBOARDING_STEPS.permissions < ONBOARDING_STEPS.goals);
  assert.equal(ONBOARDING_STEPS.permissions + 1, ONBOARDING_STEPS.goals);
  assert.ok(ONBOARDING_STEPS.permissions < ONBOARDING_STEPS.ready);
  assert.equal(ONBOARDING_STEPS.featureTour + 1, ONBOARDING_STEPS.ready);
});

test("revisiting onboarding keeps its existing five-step flow", () => {
  assert.equal(ONBOARDING_REVISIT_STEPS.goals, 1);
  assert.equal(ONBOARDING_REVISIT_STEPS.theme, ONBOARDING_REVISIT_STEPS.last);
});

test("versioned onboarding state resumes and normalizes partial progress", () => {
  const state = normalizeOnboardingState({
    sceneIndex: 6,
    challenges: ["scrolling", 42],
    goals: ["study", null],
    completed: false,
  });

  assert.equal(state.version, ONBOARDING_STATE_VERSION);
  assert.equal(getSceneId(state), "routine");
  assert.deepEqual(state.challenges, ["scrolling"]);
  assert.deepEqual(state.goals, ["study"]);
});

test("quick onboarding exposes a five scene core path", () => {
  const state = createOnboardingState({ quickPath: true });
  assert.deepEqual(getVisibleSceneIds(state), [
    "awakening",
    "goals",
    "routine",
    "plan",
    "welcome",
  ]);
});

test("skipping before permissions routes to permissions; later skips finish or close", () => {
  assert.equal(
    getOnboardingSkipDestination(ONBOARDING_STEPS.welcome, false),
    "permissions",
  );
  assert.equal(
    getOnboardingSkipDestination(ONBOARDING_STEPS.permissions, false),
    "finish",
  );
  assert.equal(
    getOnboardingSkipDestination(ONBOARDING_STEPS.goals, false),
    "finish",
  );
  assert.equal(getOnboardingSkipDestination(0, true), "close");
});
