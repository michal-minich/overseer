export function normalizeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unknown error.";
}

export function formatClockTime(isoTimestamp: string): string {
  return formatDate(isoTimestamp, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDateTime(isoTimestamp: string): string {
  return formatDate(isoTimestamp, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat().format(Math.floor(value));
}

export function readDurationMillisecondsFromIsoRange(
  startIsoTimestamp: string | undefined,
  endIsoTimestamp: string | undefined,
): number | undefined {
  if (!startIsoTimestamp || !endIsoTimestamp) {
    return undefined;
  }

  const startMs = Date.parse(startIsoTimestamp);
  const endMs = Date.parse(endIsoTimestamp);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return undefined;
  }

  return Math.max(0, endMs - startMs);
}

export function formatTaskDuration(milliseconds: number): string {
  return formatDurationMilliseconds(milliseconds, {
    maxUnits: 2,
    suppressSecondsWhenHoursVisible: false,
  });
}

export function formatMissionDuration(milliseconds: number): string {
  return formatDurationMilliseconds(milliseconds, {
    maxUnits: 2,
    suppressSecondsWhenHoursVisible: true,
  });
}

export function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function formatDate(isoTimestamp: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }

  return new Intl.DateTimeFormat(undefined, options).format(date);
}

function formatDurationMilliseconds(
  milliseconds: number,
  options: {
    maxUnits: number;
    suppressSecondsWhenHoursVisible: boolean;
  },
): string {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) {
    return "0s";
  }

  const totalSeconds = Math.floor(milliseconds / 1_000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const units: string[] = [];

  if (days > 0) {
    units.push(`${days}d`);
  }
  if (hours > 0) {
    units.push(`${hours}h`);
  }
  if (minutes > 0) {
    units.push(`${minutes}m`);
  }
  if (seconds > 0 || units.length === 0) {
    const firstUnit = units[0];
    const firstUnitIncludesHoursOrDays = typeof firstUnit === "string" && /[dh]$/.test(firstUnit);
    if (!(options.suppressSecondsWhenHoursVisible && firstUnitIncludesHoursOrDays)) {
      units.push(`${seconds}s`);
    }
  }

  return units.slice(0, Math.max(1, options.maxUnits)).join(" ");
}
