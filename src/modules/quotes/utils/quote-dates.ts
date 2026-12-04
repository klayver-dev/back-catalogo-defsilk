/* Datas do orçamento são dias do calendário (YYYY-MM-DD), sempre no fuso da loja. */

const TIME_ZONE = 'America/Sao_Paulo';
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Dia de hoje no Brasil, no formato YYYY-MM-DD. */
export function todayIso(now = new Date()) {
  return formatter.format(now);
}

export function addDaysIso(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetweenIso(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Coluna DATE do Postgres ↔ string YYYY-MM-DD (o Prisma usa meia-noite UTC). */
export const dateToIso = (date: Date) => date.toISOString().slice(0, 10);
export const isoToDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Válido até o fim do dia `validUntil`; expira a partir do dia seguinte. */
export const isExpired = (validUntil: string, today = todayIso()) => validUntil < today;

export const formatQuoteNumber = (number: number) => String(number).padStart(4, '0');
