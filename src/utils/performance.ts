export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) {
    return "0 мс";
  }

  if (ms < 1000) {
    return `${Math.round(ms)} мс`;
  }

  return `${(ms / 1000).toFixed(2)} с`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 Б";
  }

  const units = ["Б", "КБ", "МБ", "ГБ"];
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function formatMegapixels(width?: number, height?: number): string {
  if (!width || !height) {
    return "Неизвестно";
  }

  return `${(width * height / 1_000_000).toFixed(2)} Мп`;
}
