import { testMissionRequestModel } from "../api/tests/mission-request-model.tests.js";
import { testMissionCoordinator } from "../missions/tests/MissionCoordinator.tests.js";
import { testCodexSessionRateLimitReader } from "../rate-limits/tests/CodexSessionRateLimitReader.tests.js";
import { testStateFileCodec } from "../store/tests/StateFileCodec.tests.js";

async function main(): Promise<void> {
  // Lean contractual server suite.
  testMissionRequestModel();
  await testMissionCoordinator();
  await testCodexSessionRateLimitReader();
  testStateFileCodec();
  console.log("SERVER_TESTS_OK (lean)");
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
