/**
 * Adds a scheme when none was typed: https:// for normal domain names, but
 * http:// for local addresses (IPs, localhost, *.local, *.lan, *.home), which
 * usually have no certificate. An explicitly typed http:// or https:// is kept.
 */
export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const host = trimmed.split(/[/:]/)[0].toLowerCase();
  const isLocal =
    host === "localhost" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    /\.(local|lan|home|internal)$/.test(host) ||
    !host.includes(".");
  return `${isLocal ? "http" : "https"}://${trimmed}`;
}
