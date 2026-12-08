import type { ExpenseCategory, Member, Stop, TravelMode } from '../types';
import { toCents } from './splits';

export const CURRENCY_META: Record<
  string,
  { symbol: string; code: string; name: string; locale: string }
> = {
  INR: { symbol: '₹', code: 'INR', name: 'Indian Rupee', locale: 'en-IN' },
  USD: { symbol: '$', code: 'USD', name: 'US Dollar', locale: 'en-US' },
  EUR: { symbol: '€', code: 'EUR', name: 'Euro', locale: 'en-IE' },
  GBP: { symbol: '£', code: 'GBP', name: 'British Pound', locale: 'en-GB' },
  JPY: { symbol: '¥', code: 'JPY', name: 'Japanese Yen', locale: 'ja-JP' },
  AUD: { symbol: 'A$', code: 'AUD', name: 'Australian Dollar', locale: 'en-AU' },
  SGD: { symbol: 'S$', code: 'SGD', name: 'Singapore Dollar', locale: 'en-SG' },
};

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; color: string; bgClass: string; textClass: string }
> = {
  stay: {
    label: 'Stay',
    color: '#181C62',
    bgClass:
      'bg-indigo-50 border-indigo-200 dark:bg-indigo-950/60 dark:border-indigo-800',
    textClass: 'text-brand-navy-deep dark:text-indigo-200',
  },
  food: {
    label: 'Food',
    color: '#FF821C',
    bgClass:
      'bg-orange-50 border-orange-200 dark:bg-orange-950/50 dark:border-orange-800',
    textClass: 'text-orange-700 dark:text-orange-300',
  },
  transport: {
    label: 'Transport',
    color: '#1EA7FD',
    bgClass: 'bg-sky-50 border-sky-200 dark:bg-sky-950/50 dark:border-sky-800',
    textClass: 'text-sky-700 dark:text-sky-300',
  },
  activities: {
    label: 'Activities',
    color: '#FF5A5F',
    bgClass: 'bg-rose-50 border-rose-200 dark:bg-rose-950/50 dark:border-rose-800',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
  shopping: {
    label: 'Shopping',
    color: '#8B5CF6',
    bgClass:
      'bg-violet-50 border-violet-200 dark:bg-violet-950/50 dark:border-violet-800',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
  other: {
    label: 'Other',
    color: '#64748B',
    bgClass: 'bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-slate-700',
    textClass: 'text-slate-700 dark:text-slate-300',
  },
};

export const TRAVEL_MODE_META: Record<
  TravelMode,
  { label: string; speedKmh: number; color: string; co2KgPerPassengerKm: number }
> = {
  car: { label: 'Car / Cab', speedKmh: 55, color: '#2563EB', co2KgPerPassengerKm: 0.12 },
  bus: { label: 'Bus', speedKmh: 45, color: '#EA580C', co2KgPerPassengerKm: 0.089 },
  train: { label: 'Train', speedKmh: 72, color: '#0D9488', co2KgPerPassengerKm: 0.035 },
  flight: {
    label: 'Flight',
    speedKmh: 650,
    color: '#7C3AED',
    co2KgPerPassengerKm: 0.255,
  },
  bike: {
    label: 'Bike / Two-Wheeler',
    speedKmh: 42,
    color: '#DB2777',
    co2KgPerPassengerKm: 0.065,
  },
  walking: { label: 'Walking', speedKmh: 4.5, color: '#16A34A', co2KgPerPassengerKm: 0 },
  none: { label: 'Destination', speedKmh: 0, color: '#64748B', co2KgPerPassengerKm: 0 },
};

export const AVATAR_COLORS = [
  '#181C62',
  '#FF821C',
  '#1EA7FD',
  '#FF5A5F',
  '#059669',
  '#7C3AED',
  '#DB2777',
  '#4F46E5',
];

export const CATEGORY_REACTIONS: Record<
  ExpenseCategory,
  { prompt: string; savedToast: string }
> = {
  food: {
    prompt: 'Splitting a tasty meal with the crew?',
    savedToast: 'Tasty! Food expense added and split.',
  },
  stay: {
    prompt: 'Locking in a cozy stay for the group?',
    savedToast: 'Cozy stay locked in and split.',
  },
  transport: {
    prompt: 'Splitting the ride, fuel, or tickets?',
    savedToast: 'Smooth ride! Travel expense logged.',
  },
  activities: {
    prompt: 'Booking an adventure or sightseeing spot?',
    savedToast: 'Sounds fun! Activity expense split.',
  },
  shopping: {
    prompt: 'Picking up souvenirs or supplies?',
    savedToast: 'Nice haul! Shopping expense split.',
  },
  other: {
    prompt: 'Logging a shared group expense?',
    savedToast: 'Sorted! Expense added and split.',
  },
};

export function formatMoney(cents: number, currencyCode = 'INR'): string {
  const meta = CURRENCY_META[currencyCode] ?? {
    symbol: currencyCode + ' ',
    code: currencyCode,
    locale: 'en-IN',
  };
  const absMajor = Math.abs(cents) / 100;
  const formatted = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absMajor);
  const sign = cents < 0 ? '-' : '';
  return `${sign}${meta.symbol}${formatted}`;
}

export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getMemberGreeting(
  member: Member,
  netBalanceCents: number,
  currencyCode: string
): { headline: string; subline: string } {
  const firstName = member.name.split(' ')[0];
  if (netBalanceCents > 0) {
    return {
      headline: `Hello, ${firstName}!`,
      subline: `You're ahead by ${formatMoney(netBalanceCents, currencyCode)} right now.`,
    };
  }
  if (netBalanceCents < 0) {
    return {
      headline: `Hello, ${firstName}!`,
      subline: `Your current share to settle is ${formatMoney(
        Math.abs(netBalanceCents),
        currencyCode
      )}.`,
    };
  }
  return {
    headline: `Hello, ${firstName}!`,
    subline: "You're all squared up on balances so far.",
  };
}

export interface ParsedQuickExpense {
  title: string;
  amountCents: number;
  paidByMemberId: string;
  category: ExpenseCategory;
  stopId: string | null;
}

const CATEGORY_KEYWORDS: Array<{ category: ExpenseCategory; words: string[] }> = [
  {
    category: 'food',
    words: [
      'dinner',
      'lunch',
      'breakfast',
      'food',
      'meal',
      'thali',
      'chai',
      'coffee',
      'cafe',
      'snack',
      'snacks',
      'pizza',
      'biryani',
      'drinks',
      'bar',
    ],
  },
  {
    category: 'stay',
    words: [
      'hotel',
      'hostel',
      'stay',
      'room',
      'airbnb',
      'resort',
      'haveli',
      'lodge',
      'camp',
    ],
  },
  {
    category: 'transport',
    words: [
      'cab',
      'taxi',
      'uber',
      'ola',
      'auto',
      'scooter',
      'bike',
      'petrol',
      'fuel',
      'bus',
      'train',
      'flight',
      'ticket',
      'metro',
      'toll',
      'rental',
    ],
  },
  {
    category: 'activities',
    words: [
      'boat',
      'safari',
      'entry',
      'fort',
      'museum',
      'palace',
      'rafting',
      'trek',
      'guide',
      'activity',
      'ride',
      'ropeway',
    ],
  },
  {
    category: 'shopping',
    words: ['shop', 'shopping', 'souvenir', 'market', 'clothes', 'gift', 'bazaar'],
  },
];

/**
 * 100% deterministic regex parser for quick expense entry (e.g. "Dinner 2400 Riya").
 * Never uses an LLM for money math.
 */
export function parseQuickExpenseInput(
  rawInput: string,
  members: Member[],
  stops: Stop[],
  defaultPayerId: string
): ParsedQuickExpense | null {
  const cleaned = rawInput.trim();
  if (!cleaned) return null;

  const amtMatch = cleaned.match(
    /(?:^|\s)[₹$€£¥]?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?=\s|$)/
  );
  if (!amtMatch) return null;

  const wholePart = amtMatch[1].replace(/,/g, '');
  const decPart = amtMatch[2] ?? '';
  const numericAmount = Number(decPart ? `${wholePart}.${decPart}` : wholePart);
  const amountCents = toCents(numericAmount);
  if (amountCents <= 0) return null;

  let remainder = cleaned.replace(amtMatch[0], ' ').replace(/\s+/g, ' ').trim();

  let paidByMemberId = defaultPayerId;
  const membersByLen = [...members].sort((a, b) => b.name.length - a.name.length);
  for (const m of membersByLen) {
    const first = m.name.split(' ')[0];
    const escapedFull = m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedFirst = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const nameRegex = new RegExp(
      `(?:^|\\s)(?:by\\s+)?(?:${escapedFull}|${escapedFirst})(?=\\s|$)`,
      'i'
    );
    if (nameRegex.test(remainder)) {
      paidByMemberId = m.id;
      remainder = remainder.replace(nameRegex, ' ').replace(/\s+/g, ' ').trim();
      break;
    }
  }

  let stopId: string | null = null;
  for (const s of stops) {
    const escapedStop = s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stopRegex = new RegExp(`(?:^|\\s)(?:at|in)\\s+${escapedStop}(?=\\s|$)`, 'i');
    if (stopRegex.test(remainder)) {
      stopId = s.id;
      remainder = remainder.replace(stopRegex, ' ').replace(/\s+/g, ' ').trim();
      break;
    }
    const bareStopRegex = new RegExp(`(?:^|\\s)${escapedStop}(?=\\s|$)`, 'i');
    if (bareStopRegex.test(remainder)) {
      stopId = s.id;
      const withoutStop = remainder
        .replace(bareStopRegex, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (withoutStop.length >= 2) {
        remainder = withoutStop;
      }
      break;
    }
  }

  const lower = cleaned.toLowerCase();
  let category: ExpenseCategory = 'other';
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
      category = entry.category;
      break;
    }
  }

  const titleRaw = remainder || CATEGORY_META[category].label;
  const title = titleRaw.charAt(0).toUpperCase() + titleRaw.slice(1);

  return {
    title,
    amountCents,
    paidByMemberId,
    category,
    stopId,
  };
}
