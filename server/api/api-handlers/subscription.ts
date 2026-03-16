import type {
  SubscriptionRateLimitsResponse,
  UpdateRateLimitGuardrailsRequest,
} from "../../../shared/protocol.js";
import { writeJson } from "../../http/response.js";
import type { ApiHandlerContext } from "../api.js";
import { readBodyOrError, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";

export function createSubscriptionApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "getSubscriptionRateLimits" | "updateSubscriptionRateLimitGuardrails"> {
  return {
    async getSubscriptionRateLimits({ response }) {
      const payload = await context.subscriptionRateLimits.readStatus();
      writeJson(response, 200, payload);
    },
    async updateSubscriptionRateLimitGuardrails({ request, response }) {
      const body = await readBodyOrError<UpdateRateLimitGuardrailsRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const parsed = parseRateLimitGuardrailUpdateRequest(body);
      if (!parsed.ok) {
        writeError(response, 400, parsed.message);
        return;
      }

      const payload: SubscriptionRateLimitsResponse = await context.subscriptionRateLimits.updateSettings(parsed.value);
      writeJson(response, 200, payload);
    },
  };
}

function parseRateLimitGuardrailUpdateRequest(
  body: UpdateRateLimitGuardrailsRequest,
):
  | {
      ok: true;
      value: UpdateRateLimitGuardrailsRequest;
    }
  | {
      ok: false;
      message: string;
    } {
  const fiveHourStopPercent = parseThresholdValue(body.fiveHourStopPercent, "5h");
  if (fiveHourStopPercent === undefined) {
    return {
      ok: false,
      message: "5h limit threshold must be a number from 0 to 100.",
    };
  }

  const weeklyStopPercent = parseThresholdValue(body.weeklyStopPercent, "weekly");
  if (weeklyStopPercent === undefined) {
    return {
      ok: false,
      message: "Weekly limit threshold must be a number from 0 to 100.",
    };
  }

  return {
    ok: true,
    value: {
      fiveHourStopPercent,
      weeklyStopPercent,
    },
  };
}

function parseThresholdValue(value: unknown, _label: string): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }

  if (value < 0 || value > 100) {
    return undefined;
  }

  if (value === 0) {
    return 0;
  }

  const normalized = Math.trunc(value);
  if (normalized <= 0) {
    return 1;
  }

  return Math.max(1, normalized);
}
