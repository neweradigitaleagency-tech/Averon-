export function formatFCFA(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${formatted} F`;
}

function currentLocaleTag(): string {
  if (typeof document !== 'undefined' && document.documentElement.lang) {
    return document.documentElement.lang === 'fr' ? 'fr-FR' : 'en-US';
  }
  return typeof navigator !== 'undefined' ? navigator.language : 'en-US';
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(currentLocaleTag(), { maximumFractionDigits: 0 }).format(
    Math.round(value)
  );
}

export function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString(currentLocaleTag(), { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(currentLocaleTag(), {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatElapsed(iso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins < 60) return `${mins}m ${secs.toString().padStart(2, '0')}s`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}
