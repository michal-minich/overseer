import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { RateLimitGuardrailSettings } from "../../shared/protocol.js";
import {
  DEFAULT_RATE_LIMIT_GUARDRAIL_SETTINGS,
  normalizeRateLimitGuardrailSettings,
} from "./rate-limits.js";

interface StoredRateLimitGuardrails {
  fiveHourStopPercent?: unknown;
  weeklyStopPercent?: unknown;
}

export class RateLimitGuardrailsStore {
  private settings: RateLimitGuardrailSettings = DEFAULT_RATE_LIMIT_GUARDRAIL_SETTINGS;

  constructor(private readonly filePath: string) {}

  loadSync(): void {
    if (!existsSync(this.filePath)) {
      return;
    }

    try {
      const raw = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as StoredRateLimitGuardrails;
      const fiveHourStopPercent = toNumber(parsed.fiveHourStopPercent);
      const weeklyStopPercent = toNumber(parsed.weeklyStopPercent);
      this.settings = normalizeRateLimitGuardrailSettings({
        fiveHourStopPercent: fiveHourStopPercent ?? DEFAULT_RATE_LIMIT_GUARDRAIL_SETTINGS.fiveHourStopPercent,
        weeklyStopPercent: weeklyStopPercent ?? DEFAULT_RATE_LIMIT_GUARDRAIL_SETTINGS.weeklyStopPercent,
      });
    } catch {
      // Ignore malformed files and keep defaults.
    }
  }

  get(): RateLimitGuardrailSettings {
    return {
      ...this.settings,
    };
  }

  async set(nextSettings: RateLimitGuardrailSettings): Promise<RateLimitGuardrailSettings> {
    this.settings = normalizeRateLimitGuardrailSettings(nextSettings);
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(this.settings, null, 2)}\n`, "utf8");
    return this.get();
  }
}

function toNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}
