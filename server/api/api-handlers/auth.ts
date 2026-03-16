import type {
  AuthChangePasswordRequest,
  AuthChangePasswordResponse,
  AuthStatusResponse,
  AuthUnlockRequest,
  AuthUnlockResponse,
} from "../../../shared/protocol.js";
import { isAuthorizedByBasicAuthPassword, readSessionToken } from "../../http/http.js";
import { writeJson } from "../../http/response.js";
import type { ApiHandlerContext } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";
import { readBodyOrError, writeError } from "../api.js";

export function createAuthApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "getAuthStatus" | "unlockAuth" | "changeAuthPassword"> {
  return {
    getAuthStatus({ request, response }) {
      const setupRequired = context.minimumSetup.isSetupRequired();
      if (!context.basicAuth.enabled) {
        const payload: AuthStatusResponse = {
          authenticated: true,
          setupRequired: false,
          message: "Basic auth is disabled.",
          passwordSource: "disabled",
          passwordSourceDetail: "Auth is disabled for this backend.",
        };
        writeJson(response, 200, payload);
        return;
      }

      const token = readSessionToken(request, request.url);
      const payload: AuthStatusResponse = {
        authenticated: context.authSessions.isValid(token),
        setupRequired,
        message: setupRequired ? "Minimum setup is required before unlock." : "Unlock Overseer to continue.",
        passwordSource: context.basicAuth.source,
        ...describePasswordSource(context),
      };
      writeJson(response, 200, payload);
    },

    async unlockAuth({ request, response }) {
      if (!context.basicAuth.enabled) {
        writeError(response, 409, "Basic auth is disabled.");
        return;
      }

      if (context.minimumSetup.isSetupRequired()) {
        writeError(response, 409, "Minimum setup is required before unlock.");
        return;
      }

      const body = await readBodyOrError<AuthUnlockRequest>(request, response);
      if (!body) {
        return;
      }

      const password = body.password?.trim();
      if (!password) {
        writeError(response, 400, "Password is required.");
        return;
      }

      if (!isAuthorizedByBasicAuthPassword(password, context.basicAuth.password)) {
        writeError(response, 401, "Incorrect password.");
        return;
      }

      const payload: AuthUnlockResponse = {
        authenticated: true,
        sessionToken: context.authSessions.createSessionToken(),
        message: "Unlocked.",
      };
      writeJson(response, 200, payload);
    },

    async changeAuthPassword({ request, response }) {
      if (!context.basicAuth.enabled) {
        writeError(response, 409, "Basic auth is disabled.");
        return;
      }

      if (context.minimumSetup.isSetupRequired()) {
        writeError(response, 409, "Minimum setup is required before changing the password.");
        return;
      }

      if (context.basicAuth.source === "env") {
        writeError(response, 409, "Password is managed by OVERSEER_BASIC_AUTH_PASSWORD. Change the env value instead.");
        return;
      }

      const body = await readBodyOrError<AuthChangePasswordRequest>(request, response);
      if (!body) {
        return;
      }

      const currentPassword = body.currentPassword?.trim();
      const newPassword = body.newPassword?.trim();
      if (!currentPassword) {
        writeError(response, 400, "Current password is required.");
        return;
      }

      if (!newPassword) {
        writeError(response, 400, "New password is required.");
        return;
      }

      if (!isAuthorizedByBasicAuthPassword(currentPassword, context.basicAuth.password)) {
        writeError(response, 401, "Current password is incorrect.");
        return;
      }

      try {
        await context.minimumSetup.changeBasicAuthPassword(newPassword);
      } catch (error) {
        writeError(response, 400, error instanceof Error ? error.message : "Password change failed.");
        return;
      }

      const payload: AuthChangePasswordResponse = {
        message: "Password changed.",
      };
      writeJson(response, 200, payload);
    },
  };
}

function describePasswordSource(context: ApiHandlerContext): Pick<
  AuthStatusResponse,
  "passwordSourceDetail" | "envPasswordKey"
> {
  switch (context.basicAuth.source) {
    case "env":
      return {
        passwordSourceDetail: "This backend password is managed by OVERSEER_BASIC_AUTH_PASSWORD in the server environment.",
        envPasswordKey: "OVERSEER_BASIC_AUTH_PASSWORD",
      };
    case "setup-state":
    case "onboarding":
      return {
        passwordSourceDetail:
          "This backend password is managed by Overseer local setup-state. Remove the local setup-state file to return to first-run setup.",
      };
    case "missing":
      return {
        passwordSourceDetail: "No password is configured yet. Complete first-run setup to create one.",
      };
    case "disabled":
      return {
        passwordSourceDetail: "Auth is disabled for this backend.",
      };
  }
}
