import assert from "node:assert/strict";
import { shouldSubmitOnboardingAuthFormWithKey } from "../onboarding-auth-submit-model.js";

export function testOnboardingAuthSubmitModel(): void {
  assert.equal(
    shouldSubmitOnboardingAuthFormWithKey({
      key: "Enter",
    }),
    true,
  );
  assert.equal(
    shouldSubmitOnboardingAuthFormWithKey({
      key: "NumpadEnter",
    }),
    true,
  );
  assert.equal(
    shouldSubmitOnboardingAuthFormWithKey({
      key: "a",
    }),
    false,
  );
  assert.equal(
    shouldSubmitOnboardingAuthFormWithKey({
      key: "Enter",
      isComposing: true,
    }),
    false,
  );
  assert.equal(
    shouldSubmitOnboardingAuthFormWithKey({
      key: "Enter",
      defaultPrevented: true,
    }),
    false,
  );
  console.log("ONBOARDING_AUTH_SUBMIT_MODEL_TESTS_OK");
}
