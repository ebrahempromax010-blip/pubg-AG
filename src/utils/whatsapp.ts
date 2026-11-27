import type { CampaignRecipient, Contact } from '../types/campaign';

export interface NormalizedPhoneResult {
  valid: boolean;
  normalized: string;
  formatted: string;
  reason?: string;
}

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

export function toWesternDigits(input: string): string {
  return String(input || '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGITS[ch] ?? ch);
}

export function normalizePhoneNumber(
  raw: string,
  defaultCountryCode = '20'
): NormalizedPhoneResult {
  const cleanCountry = toWesternDigits(defaultCountryCode).replace(/\D/g, '') || '20';
  const western = toWesternDigits(raw).trim();

  if (!western) {
    return { valid: false, normalized: '', formatted: '', reason: 'الرقم فارغ' };
  }

  const hasPlus = western.startsWith('+');
  let digits = western.replace(/\D/g, '');

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (!hasPlus && digits.startsWith('01') && digits.length === 11) {
    digits = `20${digits.slice(1)}`;
  } else if (!hasPlus && digits.startsWith('0')) {
    digits = `${cleanCountry}${digits.slice(1)}`;
  } else if (!hasPlus && digits.length <= 10 && !digits.startsWith(cleanCountry)) {
    digits = `${cleanCountry}${digits}`;
  }

  if (digits.length < 8 || digits.length > 15) {
    return {
      valid: false,
      normalized: digits,
      formatted: digits ? `+${digits}` : '',
      reason: 'طول الرقم غير صالح (يجب أن يكون 8 إلى 15 رقماً)',
    };
  }

  return {
    valid: true,
    normalized: digits,
    formatted: `+${digits}`,
  };
}

export interface ParsedContactsResult {
  added: Omit<Contact, 'id' | 'createdAt'>[];
  duplicates: string[];
  invalid: { line: string; reason: string }[];
}

export function parseContactsInput(
  rawText: string,
  defaultCountryCode = '20',
  defaultGroup = 'عام',
  existingNormalizedPhones: Set<string> = new Set()
): ParsedContactsResult {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seen = new Set(existingNormalizedPhones);
  const added: Omit<Contact, 'id' | 'createdAt'>[] = [];
  const duplicates: string[] = [];
  const invalid: { line: string; reason: string }[] = [];

  for (const line of lines) {
    const parts = line
      .split(/[,;\t|]|\s+-\s+/)
      .map((p) => p.trim())
      .filter(Boolean);

    let name = '';
    let phoneRaw = '';
    let group = defaultGroup;

    if (parts.length === 1) {
      phoneRaw = parts[0];
    } else if (parts.length >= 2) {
      const firstDigits = toWesternDigits(parts[0]).replace(/\D/g, '');
      const secondDigits = toWesternDigits(parts[1]).replace(/\D/g, '');
      if (firstDigits.length >= 7 && secondDigits.length < 7) {
        phoneRaw = parts[0];
        name = parts[1];
      } else {
        name = parts[0];
        phoneRaw = parts[1];
      }
      if (parts[2]) {
        group = parts[2];
      }
    }

    const res = normalizePhoneNumber(phoneRaw, defaultCountryCode);
    if (!res.valid) {
      invalid.push({ line, reason: res.reason || 'رقم غير صالح' });
      continue;
    }

    if (seen.has(res.normalized)) {
      duplicates.push(res.formatted);
      continue;
    }

    seen.add(res.normalized);
    added.push({
      name: name || 'عميل',
      phone: res.formatted,
      normalizedPhone: res.normalized,
      group: group || 'عام',
    });
  }

  return { added, duplicates, invalid };
}

export function parseCsvContacts(
  csvText: string,
  defaultCountryCode = '20',
  defaultGroup = 'مستورد',
  existingNormalizedPhones: Set<string> = new Set()
): ParsedContactsResult {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { added: [], duplicates: [], invalid: [] };
  }

  const firstLower = lines[0].toLowerCase();
  const hasHeader =
    firstLower.includes('phone') ||
    firstLower.includes('name') ||
    firstLower.includes('الهاتف') ||
    firstLower.includes('الرقم') ||
    firstLower.includes('الاسم');

  const dataLines = hasHeader ? lines.slice(1) : lines;
  return parseContactsInput(
    dataLines.join('\n'),
    defaultCountryCode,
    defaultGroup,
    existingNormalizedPhones
  );
}

export function interpolateMessage(
  template: string,
  contact: Partial<Pick<Contact, 'name' | 'phone' | 'group' | 'customNote'>>
): string {
  const displayName = (contact.name || '').trim() || 'عميلنا العزيز';
  const phone = (contact.phone || '').trim();
  const group = (contact.group || '').trim() || 'عام';
  const note = (contact.customNote || '').trim();

  return String(template || '')
    .replace(/\{الاسم\}|\{name\}/gi, displayName)
    .replace(/\{الهاتف\}|\{phone\}/gi, phone)
    .replace(/\{المجموعة\}|\{group\}/gi, group)
    .replace(/\{ملاحظة\}|\{note\}/gi, note);
}

export function resolveSpintax(
  template: string,
  rng: () => number = Math.random
): string {
  let result = String(template || '');
  const spintaxPattern = /\{([^{}]*\|[^{}]*)\}/g;

  // Iteratively resolve innermost spintax blocks to support nested choices
  let guard = 0;
  while (spintaxPattern.test(result) && guard < 20) {
    spintaxPattern.lastIndex = 0;
    result = result.replace(spintaxPattern, (_full, group: string) => {
      const options = group.split('|');
      const idx = Math.min(
        options.length - 1,
        Math.max(0, Math.floor(rng() * options.length))
      );
      return options[idx] ?? '';
    });
    guard++;
  }

  return result;
}

export interface SendDelayResult {
  delayMs: number;
  isLongBreak: boolean;
}

export function computeNextSendDelayMs(
  baseSeconds: number,
  sentCountAfterCurrent: number,
  rng: () => number = Math.random
): SendDelayResult {
  if (sentCountAfterCurrent > 0 && sentCountAfterCurrent % 100 === 0) {
    return {
      delayMs: 120_000,
      isLongBreak: true,
    };
  }

  const safeBase = Number.isFinite(baseSeconds) && baseSeconds >= 3 ? baseSeconds : 10;
  const jitterSeconds = rng() * 4 - 2; // +/- 2 seconds
  const delayMs = Math.max(1000, Math.round((safeBase + jitterSeconds) * 1000));
  return {
    delayMs,
    isLongBreak: false,
  };
}

export function buildWhatsAppUrl(normalizedPhone: string, message: string): string {
  const digits = toWesternDigits(normalizedPhone).replace(/\D/g, '');
  const encodedText = encodeURIComponent(message || '');
  return `https://api.whatsapp.com/send?phone=${digits}&text=${encodedText}`;
}

export interface CampaignStats {
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  pending: number;
  processed: number;
  percent: number;
}

export function computeCampaignStats(recipients: CampaignRecipient[]): CampaignStats {
  const total = recipients.length;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let pending = 0;

  for (const r of recipients) {
    if (r.status === 'sent') sent++;
    else if (r.status === 'failed') failed++;
    else if (r.status === 'skipped') skipped++;
    else pending++;
  }

  const processed = sent + failed + skipped;
  const percent = total === 0 ? 0 : Math.round((processed / total) * 100);

  return { total, sent, failed, skipped, pending, processed, percent };
}

export interface FormattedSegment {
  type: 'text' | 'bold' | 'italic' | 'strike' | 'code';
  text: string;
}

export function parseWhatsAppFormatting(input: string): FormattedSegment[] {
  const text = String(input || '');
  if (!text) return [];

  const tokenRegex = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g;
  const segments: FormattedSegment[] = [];
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    const inner = token.slice(1, -1);
    if (token.startsWith('*')) segments.push({ type: 'bold', text: inner });
    else if (token.startsWith('_')) segments.push({ type: 'italic', text: inner });
    else if (token.startsWith('~')) segments.push({ type: 'strike', text: inner });
    else if (token.startsWith('`')) segments.push({ type: 'code', text: inner });

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return segments;
}

export interface BulkNumbersResult {
  validPhones: string[];
  invalidTokens: string[];
}

export function parseBulkNumbers(
  rawText: string,
  defaultCountryCode = '20'
): BulkNumbersResult {
  const tokens = String(rawText || '')
    .split(/[\r\n,;\t|]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const validPhones: string[] = [];
  const invalidTokens: string[] = [];

  for (const token of tokens) {
    const res = normalizePhoneNumber(token, defaultCountryCode);
    if (!res.valid) {
      invalidTokens.push(token);
      continue;
    }
    if (!seen.has(res.normalized)) {
      seen.add(res.normalized);
      validPhones.push(res.normalized);
    }
  }

  return { validPhones, invalidTokens };
}

export interface NumberToken {
  text: string;
  kind: 'separator' | 'valid' | 'invalid';
  normalized?: string;
}

export function tokenizeBulkNumbers(
  rawText: string,
  defaultCountryCode = '20'
): NumberToken[] {
  const input = String(rawText || '');
  if (!input) return [];

  const parts = input.split(/([\r\n,;\t|]+)/);
  const tokens: NumberToken[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (/^[\r\n,;\t|]+$/.test(part)) {
      tokens.push({ text: part, kind: 'separator' });
      continue;
    }

    const match = part.match(/^(\s*)(.*?)(\s*)$/);
    const lead = match?.[1] ?? '';
    const core = match?.[2] ?? '';
    const trail = match?.[3] ?? '';

    if (lead) tokens.push({ text: lead, kind: 'separator' });
    if (core) {
      const res = normalizePhoneNumber(core, defaultCountryCode);
      tokens.push({
        text: core,
        kind: res.valid ? 'valid' : 'invalid',
        normalized: res.valid ? res.normalized : undefined,
      });
    }
    if (trail) tokens.push({ text: trail, kind: 'separator' });
  }

  return tokens;
}

export function mergeUniquePhones(existing: string[], incoming: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const phone of [...existing, ...incoming]) {
    const clean = String(phone || '').replace(/\D/g, '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function exportContactsCsv(contacts: Contact[]): string {
  const header = 'الاسم,الهاتف,المجموعة,ملاحظة';
  const rows = contacts.map((c) => {
    const escape = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    return [escape(c.name), escape(c.phone), escape(c.group), escape(c.customNote || '')].join(',');
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}
