import type { SetupStatusResponse } from "../../shared/protocol.js";
import type { BasicAuthConfig } from "../config.js";
import { writeSetupStatePassword } from "./setup.js";

export class MinimumSetupService {
  constructor(
    private readonly basicAuth: BasicAuthConfig,
    private readonly setupStatePath: string,
  ) {
  }

  getStatus(): SetupStatusResponse {
    if (!this.basicAuth.enabled) {
      return {
        setupRequired: false,
        basicAuthEnabled: false,
        authConfigured: true,
        requiredFields: [],
        message: "Basic auth is disabled. No minimum setup required.",
      };
    }

    if (this.basicAuth.setupRequired) {
      return {
        setupRequired: true,
        basicAuthEnabled: true,
        authConfigured: false,
        ...(this.basicAuth.setupReason ? { reason: this.basicAuth.setupReason } : {}),
        requiredFields: [
          {
            key: "basicAuthPassword",
            label: "Basic Auth password",
            description: "Set the minimum required password so Overseer can protect API access.",
          },
        ],
        message: "Complete minimum setup to continue.",
      };
    }

    return {
      setupRequired: false,
      basicAuthEnabled: true,
      authConfigured: true,
      requiredFields: [],
      message: "Minimum setup complete.",
    };
  }

  isSetupRequired(): boolean {
    return this.getStatus().setupRequired;
  }

  async completeBasicAuthPassword(password: string): Promise<void> {
    const normalized = validateBasicAuthPassword(password);

    this.basicAuth.password = normalized;
    this.basicAuth.setupRequired = false;
    delete this.basicAuth.setupReason;
    this.basicAuth.source = "onboarding";

    await writeSetupStatePassword(this.setupStatePath, normalized);
  }

  async changeBasicAuthPassword(password: string): Promise<void> {
    const normalized = validateBasicAuthPassword(password);

    this.basicAuth.password = normalized;
    this.basicAuth.setupRequired = false;
    delete this.basicAuth.setupReason;

    if (this.basicAuth.source !== "env") {
      this.basicAuth.source = "setup-state";
    }

    await writeSetupStatePassword(this.setupStatePath, normalized);
  }
}

function validateBasicAuthPassword(password: string): string {
  const normalized = password.trim();
  if (!normalized) {
    throw new Error("Basic Auth password is required.");
  }

  if (normalized.length < 8) {
    throw new Error("Basic Auth password must be at least 8 characters.");
  }

  return normalized;
}
