import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhoneNumber,
  parseContactsInput,
  parseCsvContacts,
  interpolateMessage,
  buildWhatsAppUrl,
  computeCampaignStats,
  parseWhatsAppFormatting,
  parseBulkNumbers,
  tokenizeBulkNumbers,
  mergeUniquePhones,
} from './whatsapp';

test('mergeUniquePhones deduplicates and preserves order across saved and new numbers', () => {
  const merged = mergeUniquePhones(['201012345678', '966551234567'], ['201012345678', '201122334455']);
  assert.deepEqual(merged, ['201012345678', '966551234567', '201122334455']);
});

test('tokenizeBulkNumbers preserves exact text and flags valid vs invalid numbers', () => {
  const tokens = tokenizeBulkNumbers('01012345678\n123, +966551234567', '20');
  assert.equal(tokens.map((t) => t.text).join(''), '01012345678\n123, +966551234567');
  assert.deepEqual(
    tokens.filter((t) => t.kind !== 'separator').map((t) => ({ text: t.text, kind: t.kind })),
    [
      { text: '01012345678', kind: 'valid' },
      { text: '123', kind: 'invalid' },
      { text: '+966551234567', kind: 'valid' },
    ]
  );
});

test('parseBulkNumbers parses unlimited newline/comma numbers and deduplicates', () => {
  const res = parseBulkNumbers('01012345678\n+201012345678, 01122334455\n123', '20');
  assert.deepEqual(res.validPhones, ['201012345678', '201122334455']);
  assert.deepEqual(res.invalidTokens, ['123']);
});

test('normalizePhoneNumber normalizes local, Arabic digits, and international formats', () => {
  const localEg = normalizePhoneNumber('01012345678', '20');
  assert.equal(localEg.valid, true);
  assert.equal(localEg.normalized, '201012345678');
  assert.equal(localEg.formatted, '+201012345678');

  const arabicDigits = normalizePhoneNumber('٠٥٥١٢٣٤٥٦٧', '966');
  assert.equal(arabicDigits.valid, true);
  assert.equal(arabicDigits.normalized, '966551234567');

  const intl = normalizePhoneNumber('+971 50-123-4567', '20');
  assert.equal(intl.valid, true);
  assert.equal(intl.normalized, '971501234567');

  const tooShort = normalizePhoneNumber('1234', '20');
  assert.equal(tooShort.valid, false);
});

test('parseContactsInput handles mixed formats and filters duplicates and invalid numbers', () => {
  const existing = new Set(['201000000001']);
  const input = [
    'أحمد علي, 01012345678',
    '01122334455 - سارة محمود',
    '01000000001',
    'رقم خطأ 123',
    'خالد, +966501234567, VIP',
  ].join('\n');

  const result = parseContactsInput(input, '20', 'العملاء', existing);
  assert.equal(result.added.length, 3);
  assert.equal(result.added[0].name, 'أحمد علي');
  assert.equal(result.added[0].normalizedPhone, '201012345678');
  assert.equal(result.added[1].name, 'سارة محمود');
  assert.equal(result.added[2].group, 'VIP');
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.invalid.length, 1);
});

test('parseCsvContacts skips header row', () => {
  const csv = 'الاسم,الهاتف,المجموعة\nمنى حسن,01234567890,متجر\n';
  const result = parseCsvContacts(csv, '20', 'عام');
  assert.equal(result.added.length, 1);
  assert.equal(result.added[0].name, 'منى حسن');
  assert.equal(result.added[0].group, 'متجر');
});

test('interpolateMessage replaces Arabic and English variables with fallback', () => {
  const msg = interpolateMessage('مرحباً {الاسم}، رقمك {الهاتف} في قائمة {المجموعة}', {
    name: 'يوسف',
    phone: '+201012345678',
    group: 'VIP',
  });
  assert.equal(msg, 'مرحباً يوسف، رقمك +201012345678 في قائمة VIP');

  const fallback = interpolateMessage('أهلاً {name}', { name: '' });
  assert.equal(fallback, 'أهلاً عميلنا العزيز');
});

test('buildWhatsAppUrl constructs proper wa.me link with encoded text', () => {
  const url = buildWhatsAppUrl('+201012345678', 'مرحباً بكم');
  assert.equal(
    url,
    'https://wa.me/201012345678?text=' + encodeURIComponent('مرحباً بكم')
  );
});

test('computeCampaignStats calculates accurate totals and percentage', () => {
  const stats = computeCampaignStats([
    { contactId: '1', name: 'A', phone: '+2010', normalizedPhone: '2010', message: 'hi', status: 'sent' },
    { contactId: '2', name: 'B', phone: '+2011', normalizedPhone: '2011', message: 'hi', status: 'failed' },
    { contactId: '3', name: 'C', phone: '+2012', normalizedPhone: '2012', message: 'hi', status: 'pending' },
    { contactId: '4', name: 'D', phone: '+2013', normalizedPhone: '2013', message: 'hi', status: 'skipped' },
  ]);
  assert.equal(stats.total, 4);
  assert.equal(stats.sent, 1);
  assert.equal(stats.failed, 1);
  assert.equal(stats.pending, 1);
  assert.equal(stats.skipped, 1);
  assert.equal(stats.processed, 3);
  assert.equal(stats.percent, 75);
});

test('parseWhatsAppFormatting splits bold, italic, strike, and code tokens', () => {
  const segments = parseWhatsAppFormatting('مرحباً *أحمد* _عرض_ ~قديم~ `CODE10`');
  assert.deepEqual(segments, [
    { type: 'text', text: 'مرحباً ' },
    { type: 'bold', text: 'أحمد' },
    { type: 'text', text: ' ' },
    { type: 'italic', text: 'عرض' },
    { type: 'text', text: ' ' },
    { type: 'strike', text: 'قديم' },
    { type: 'text', text: ' ' },
    { type: 'code', text: 'CODE10' },
  ]);
});
