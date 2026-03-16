import { testMissionsModel } from "../apps/missions/tests/missions-model.tests.js";
import { testTaskStartModel } from "../apps/task-detail/tests/task-start-model.tests.js";
import { testOnboardingAuthSubmitModel } from "../system/tests/onboarding-auth-submit-model.tests.js";
import { testSubscriptionRateLimitCopy } from "../system/tests/subscription-rate-limit-copy.tests.js";

async function main(): Promise<void> {
  // Lean contractual client suite.
  testMissionsModel();
  testOnboardingAuthSubmitModel();
  testSubscriptionRateLimitCopy();
  testTaskStartModel();
  console.log("CLIENT_TESTS_OK (lean)");
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
