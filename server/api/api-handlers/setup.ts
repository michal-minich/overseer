import type { CompleteSetupRequest, CompleteSetupResponse, SetupStatusResponse } from "../../../shared/protocol.js";
import type { ApiHandlerContext } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";
import { readBodyOrError, writeError } from "../api.js";
import { writeJson } from "../../http/response.js";

export function createSetupApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "getSetupStatus" | "completeBasicAuthSetup"> {
  return {
    getSetupStatus({ response }) {
      const status: SetupStatusResponse = context.minimumSetup.getStatus();
      writeJson(response, 200, status);
    },
    async completeBasicAuthSetup({ request, response }) {
      if (!context.basicAuth.enabled) {
        writeError(response, 409, "Basic auth is disabled. No setup is required.");
        return;
      }

      const body = await readBodyOrError<CompleteSetupRequest>(request, response);
      if (!body) {
        return;
      }

      const password = resolveSetupPassword(body);
      if (!password) {
        writeError(response, 400, "Basic Auth password is required.");
        return;
      }

      try {
        await context.minimumSetup.completeBasicAuthPassword(password);
      } catch (error) {
        writeError(response, 400, error instanceof Error ? error.message : "Setup failed.");
        return;
      }

      const payload: CompleteSetupResponse = {
        status: context.minimumSetup.getStatus(),
        message: "Minimum setup complete. Basic Auth is now enabled.",
      };
      writeJson(response, 200, payload);
    },
  };
}

function resolveSetupPassword(body: CompleteSetupRequest): string {
  return body.basicAuthPassword?.trim() || body.password?.trim() || "";
}
