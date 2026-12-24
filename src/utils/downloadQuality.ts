export const DOWNLOAD_QUALITIES = [
  { value: "original", label: "Original", detail: "Keeps the original format, including FLAC." },
  { value: "mp3-128", label: "MP3 · 128 kbps", detail: "About 58 MB per hour." },
  { value: "mp3-192", label: "MP3 · 192 kbps", detail: "About 86 MB per hour." },
  { value: "mp3-320", label: "MP3 · 320 kbps", detail: "About 144 MB per hour." },
] as const;
export type DownloadQuality = typeof DOWNLOAD_QUALITIES[number]["value"];

export function normalizeDownloadQuality(value: unknown): DownloadQuality {
  return DOWNLOAD_QUALITIES.find((option) => option.value === value)?.value ?? "original";
}

export function downloadProfile(value: unknown, originalSuffix = "audio") {
  const quality = normalizeDownloadQuality(value);
  if (quality === "original") {
    return { endpoint: "download", params: {}, extension: originalSuffix, quality };
  }
  return {
    endpoint: "stream",
    params: { format: "mp3", maxBitRate: Number(quality.slice(4)), estimateContentLength: "false" },
    extension: "mp3",
    quality,
  };
}
