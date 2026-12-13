import test from "node:test";
import assert from "node:assert/strict";
import {
  getOnboardingSkipDestination,
  ONBOARDING_REVISIT_STEPS,
  ONBOARDING_STEPS,
} from "../utils/onboardingFlow.ts";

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
