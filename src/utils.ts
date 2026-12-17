const DAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateFromKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const dt = dateFromKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateKey(dt);
}

export function formatShortDate(dateKey: string): string {
  const today = getLocalDateKey();
  if (dateKey === today) return 'Hoy';
  if (dateKey === shiftDateKey(today, -1)) return 'Ayer';
  if (dateKey === shiftDateKey(today, 1)) return 'Mañana';
  const dt = dateFromKey(dateKey);
  return `${DAYS_SHORT[dt.getDay()]} ${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]}`;
}

export function formatDayMonth(iso: string): string {
  const dt = new Date(iso);
  return `${dt.getDate()} ${MONTHS_SHORT[dt.getMonth()]}`;
}

export function getDayLabel(dateKey: string): { short: string; num: number } {
  const dt = dateFromKey(dateKey);
  return { short: DAYS_SHORT[dt.getDay()], num: dt.getDate() };
}

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseDecimal(raw: string): number {
  const n = parseFloat(raw.replace(',', '.').trim());
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseOptionalDecimal(raw: string): number | null {
  const clean = raw.replace(',', '.').trim();
  if (!clean) return null;
  const n = parseFloat(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseIntSafe(raw: string): number {
  const n = parseInt(raw.trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseFirstInt(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = raw.match(/\d+/);
  return match ? match[0] : '';
}

export function formatSetPreview(weight: number, reps: number): string {
  const w = Number.isInteger(weight) ? String(weight) : weight.toFixed(1);
  return `${w} × ${reps}`;
}

/** Fórmula de Epley para estimación de 1RM (devuelve 0 si no hay datos válidos). */
export function calcE1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function formatWeight(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

let seq = 0;
export function uid(): string {
  seq += 1;
  return `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 6)}`;
}