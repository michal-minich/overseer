export function resolvePasswordManagerUsername(hostname: string | undefined): string {
  const normalizedHostname = (hostname || "").trim().toLowerCase();
  if (!normalizedHostname) {
    return "overseer-local";
  }

  return `overseer@${normalizedHostname}`;
}
