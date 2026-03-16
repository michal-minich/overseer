import type {
  RateLimitGuardrailSettings,
  SubscriptionRateLimitsResponse,
} from "../../shared/protocol.js";
import type {
  CodexSessionRateLimitReadResult,
} from "./CodexSessionRateLimitReader.js";
import { CodexSessionRateLimitReader } from "./CodexSessionRateLimitReader.js";
import { RateLimitGuardrailsStore } from "./RateLimitGuardrailsStore.js";
import { evaluateRateLimitGuardrails } from "./rate-limits.js";

export interface StartAllowanceResult {
  allowed: boolean;
  reason?: string;
  rateLimits: SubscriptionRateLimitsResponse;
}

export interface SubscriptionRateLimitSnapshotReader {
  readLatestSnapshot(): Promise<CodexSessionRateLimitReadResult>;
}

export class SubscriptionRateLimitService {
  constructor(
    private readonly reader: SubscriptionRateLimitSnapshotReader,
    private readonly guardrailsStore: RateLimitGuardrailsStore,
  ) {}

  static create(guardrailsPath: string): SubscriptionRateLimitService {
    const guardrailsStore = new RateLimitGuardrailsStore(guardrailsPath);
    guardrailsStore.loadSync();
    return new SubscriptionRateLimitService(new CodexSessionRateLimitReader(), guardrailsStore);
  }

  settings(): RateLimitGuardrailSettings {
    return this.guardrailsStore.get();
  }

  async updateSettings(nextSettings: RateLimitGuardrailSettings): Promise<SubscriptionRateLimitsResponse> {
    await this.guardrailsStore.set(nextSettings);
    return this.readStatus();
  }

  async readStatus(): Promise<SubscriptionRateLimitsResponse> {
    const snapshotResult = await this.reader.readLatestSnapshot();
    return buildRateLimitStatusResponse(snapshotResult, this.guardrailsStore.get());
  }

  async evaluateStartAllowance(): Promise<StartAllowanceResult> {
    const rateLimits = await this.readStatus();
    if (!rateLimits.status.blocked) {
      return {
        allowed: true,
        rateLimits,
      };
    }

    const blocked: StartAllowanceResult = {
      allowed: false,
      rateLimits,
    };
    if (rateLimits.status.reason) {
      blocked.reason = rateLimits.status.reason;
    }

    return blocked;
  }
}

function buildRateLimitStatusResponse(
  snapshotResult: CodexSessionRateLimitReadResult,
  settings: RateLimitGuardrailSettings,
): SubscriptionRateLimitsResponse {
  const status = evaluateRateLimitGuardrails(settings, snapshotResult.snapshot);
  const response: SubscriptionRateLimitsResponse = {
    settings,
    status,
    available: snapshotResult.available,
    message: snapshotResult.message,
  };

  if (snapshotResult.snapshot) {
    response.snapshot = snapshotResult.snapshot;
  }

  return response;
}
