import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileUp,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { SectionKey, SectionState } from '../types/campaign';
import {
  buildWhatsAppUrl,
  computeNextSendDelayMs,
  mergeUniquePhones,
  parseBulkNumbers,
  resolveSpintax,
  tokenizeBulkNumbers,
} from '../utils/whatsapp';
import {
  canShareFiles,
  clearSectionMediaFile,
  copyImageFileToClipboard,
  formatMediaSize,
  isImageFile,
  isVideoFile,
  loadSectionMediaFile,
  saveSectionMediaFile,
  shareMediaWithText,
} from '../utils/media';

interface SectionPageProps {
  sectionKey: SectionKey;
  title: string;
  section: SectionState;
  onUpdateSection: (updater: (prev: SectionState) => SectionState) => void;
  onBack: () => void;
}

const INTERVAL_OPTIONS = [
  { value: 3, label: '3 ثواني (± 2 ثانية عشوائي)' },
  { value: 5, label: '5 ثواني (± 2 ثانية عشوائي)' },
  { value: 8, label: '8 ثواني (± 2 ثانية عشوائي) — الافتراضي' },
  { value: 10, label: '10 ثواني (± 2 ثانية عشوائي)' },
  { value: 12, label: '12 ثانية (± 2 ثانية عشوائي)' },
  { value: 15, label: '15 ثانية (± 2 ثانية عشوائي)' },
  { value: 20, label: '20 ثانية (± 2 ثانية عشوائي)' },
  { value: 30, label: '30 ثانية (± 2 ثانية عشوائي)' },
  { value: 60, label: '60 ثانية (± 2 ثانية عشوائي)' },
];

function openDirectWhatsAppLink(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins > 0) {
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  return `${secs} ثانية`;
}

export const SectionPage: React.FC<SectionPageProps> = ({
  sectionKey,
  title,
  section,
  onUpdateSection,
  onBack,
}) => {
  const [isSending, setIsSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [currentPhone, setCurrentPhone] = useState('');
  const [lastUrl, setLastUrl] = useState('');
  const [lastVariedMessage, setLastVariedMessage] = useState('');
  const [mediaClipboardCopied, setMediaClipboardCopied] = useState(false);
  const [waitStatus, setWaitStatus] = useState<{
    remainingSeconds: number;
    isLongBreak: boolean;
  } | null>(null);
  const [sendNotice, setSendNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(250);

  const cancelRef = useRef(false);
  const backdropRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    loadSectionMediaFile(sectionKey).then((storedFile) => {
      if (!active) return;
      setSelectedFile(storedFile);
    });
    return () => {
      active = false;
      cancelRef.current = true;
    };
  }, [sectionKey]);

  const deferredNumbersText = useDeferredValue(section.numbersText);
  const countryCode = section.countryCode || '20';

  const parsed = useMemo(
    () => parseBulkNumbers(deferredNumbersText, countryCode),
    [deferredNumbersText, countryCode]
  );

  const tokens = useMemo(() => {
    if (deferredNumbersText.length > 32000) {
      return [];
    }
    return tokenizeBulkNumbers(deferredNumbersText, countryCode);
  }, [deferredNumbersText, countryCode]);

  const savedPhones = section.savedPhones || [];
  const sentPhones = section.sentPhones || [];
  const intervalSeconds = section.intervalSeconds || 8;

  const allTargetPhones = useMemo(
    () => mergeUniquePhones(savedPhones, parsed.validPhones),
    [savedPhones, parsed.validPhones]
  );

  const sentSet = useMemo(() => new Set(sentPhones), [sentPhones]);

  const sentCount = useMemo(
    () => allTargetPhones.filter((p) => sentSet.has(p)).length,
    [allTargetPhones, sentSet]
  );

  const totalCount = allTargetPhones.length;
  const percent = totalCount === 0 ? 0 : Math.round((sentCount / totalCount) * 100);

  const syncScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (!backdropRef.current) return;
    backdropRef.current.scrollTop = e.currentTarget.scrollTop;
    backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
  };

  const handleSaveNumbersToQueue = () => {
    setSendError(null);
    const liveParsed = parseBulkNumbers(section.numbersText, countryCode);
    if (liveParsed.validPhones.length === 0) {
      setSendError('لا توجد أرقام صحيحة لإضافتها.');
      return;
    }
    const merged = mergeUniquePhones(savedPhones, liveParsed.validPhones);
    const addedCount = merged.length - savedPhones.length;
    onUpdateSection((prev) => ({
      ...prev,
      savedPhones: merged,
      numbersText: liveParsed.invalidTokens.join('\n'),
    }));
    setSendNotice(
      addedCount > 0
        ? `تم حفظ ${addedCount} رقم جديد في القائمة.`
        : 'جميع الأرقام المدخلة محفوظة مسبقاً في القائمة.'
    );
  };

  const handleDeletePhone = (phoneToDelete: string) => {
    onUpdateSection((prev) => ({
      ...prev,
      savedPhones: (prev.savedPhones || []).filter((p) => p !== phoneToDelete),
      sentPhones: (prev.sentPhones || []).filter((p) => p !== phoneToDelete),
    }));
  };

  const handleClearInputBox = () => {
    onUpdateSection((prev) => ({
      ...prev,
      numbersText: '',
    }));
    setSendNotice(null);
    setSendError(null);
  };

  const handleClearAllSavedPhones = () => {
    cancelRef.current = true;
    setIsSending(false);
    setWaitStatus(null);
    onUpdateSection((prev) => ({
      ...prev,
      savedPhones: [],
      sentPhones: [],
      numbersText: '',
    }));
    setSendNotice(null);
    setSendError(null);
  };

  const handleResetSentStatus = () => {
    onUpdateSection((prev) => ({
      ...prev,
      sentPhones: [],
    }));
    setSendNotice('تم تصفير حالة الإرسال لجميع الأرقام المحفوظة.');
    setSendError(null);
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setMediaClipboardCopied(false);
    void saveSectionMediaFile(sectionKey, file);
    if (isImageFile(file)) {
      void copyImageFileToClipboard(file).then((ok) => {
        if (ok) setMediaClipboardCopied(true);
      });
    }
    onUpdateSection((prev) => ({
      ...prev,
      mediaFileName: file.name,
    }));
    setSendError(null);
    e.target.value = '';
  };

  const handleClearMedia = () => {
    setSelectedFile(null);
    setMediaClipboardCopied(false);
    void clearSectionMediaFile(sectionKey);
    onUpdateSection((prev) => ({
      ...prev,
      mediaFileName: '',
    }));
  };

  const handleShareAttachedMedia = async (customText?: string) => {
    if (!selectedFile) return;
    const textToShare = resolveSpintax(customText ?? section.messageText);
    const shared = await shareMediaWithText([selectedFile], textToShare);
    if (!shared) {
      setSendError('متصفح هذا الجهاز لا يدعم المشاركة المباشرة للملفات. يمكنك إرسال الملف يدوياً داخل المحادثة.');
    }
  };

  const handlePauseSending = () => {
    cancelRef.current = true;
    setIsSending(false);
    setWaitStatus(null);
    setSendNotice('تم الإيقاف مؤقتاً. يمكنك متابعة الإرسال في أي وقت من حيث توقفت.');
  };

  const waitWithCancellation = async (delayMs: number, isLongBreak: boolean) => {
    const endTime = Date.now() + delayMs;
    while (!cancelRef.current) {
      const remainingMs = endTime - Date.now();
      if (remainingMs <= 0) {
        setWaitStatus(null);
        return true;
      }
      setWaitStatus({
        remainingSeconds: Math.ceil(remainingMs / 1000),
        isLongBreak,
      });
      await new Promise((resolve) => setTimeout(resolve, Math.min(250, remainingMs)));
    }
    setWaitStatus(null);
    return false;
  };

  const handleStartAutoSend = async () => {
    if (isSending) return;
    setSendError(null);
    setSendNotice(null);

    // Parse fresh directly from current numbersText so instant click right after paste works reliably
    const liveParsed = parseBulkNumbers(section.numbersText, countryCode);
    const mergedQueue = mergeUniquePhones(savedPhones, liveParsed.validPhones);

    if (mergedQueue.length === 0) {
      setSendError('أضف رقماً واحداً صحيحاً على الأقل قبل بدء الإرسال.');
      return;
    }

    const hasMedia = Boolean(selectedFile || section.mediaFileName);
    if (!section.messageText.trim() && !hasMedia) {
      setSendError('اكتب نص الرسالة أو اختر صورة أو فيديو من الهاتف قبل بدء الإرسال.');
      return;
    }

    // Persist queue into savedPhones immediately in localStorage & cloud
    if (liveParsed.validPhones.length > 0) {
      onUpdateSection((prev) => ({
        ...prev,
        savedPhones: mergeUniquePhones(prev.savedPhones || [], liveParsed.validPhones),
        numbersText: liveParsed.invalidTokens.join('\n'),
      }));
    }

    const alreadySent = new Set(section.sentPhones || []);
    const pendingQueue = mergedQueue.filter((phone) => !alreadySent.has(phone));

    if (pendingQueue.length === 0) {
      setSendNotice('تم الإرسال لجميع الأرقام في القائمة مسبقاً. اضغط «تصفير حالة الإرسال» لإعادة الإرسال.');
      return;
    }

    cancelRef.current = false;
    setIsSending(true);
    setWaitStatus(null);

    const messageTemplate = section.messageText;
    const baseDelaySeconds = intervalSeconds;
    let sessionSent = 0;

    for (let i = 0; i < pendingQueue.length; i++) {
      if (cancelRef.current) break;

      const phone = pendingQueue[i];
      const variedMessage = resolveSpintax(messageTemplate);
      const url = buildWhatsAppUrl(phone, variedMessage);

      setCurrentPhone(`+${phone}`);
      setLastUrl(url);
      setLastVariedMessage(variedMessage);

      if (selectedFile && isImageFile(selectedFile)) {
        void copyImageFileToClipboard(selectedFile).then((ok) => {
          if (ok) setMediaClipboardCopied(true);
        });
      }

      openDirectWhatsAppLink(url);

      onUpdateSection((prev) => ({
        ...prev,
        sentPhones: mergeUniquePhones(prev.sentPhones || [], [phone]),
      }));

      sessionSent++;

      if (i < pendingQueue.length - 1 && !cancelRef.current) {
        const { delayMs, isLongBreak } = computeNextSendDelayMs(
          baseDelaySeconds,
          sessionSent
        );
        const completedWait = await waitWithCancellation(delayMs, isLongBreak);
        if (!completedWait) break;
      }
    }

    setIsSending(false);
    setWaitStatus(null);

    if (!cancelRef.current) {
      setSendNotice(`اكتمل الإرسال التلقائي بنجاح لعدد ${sessionSent} رقم.`);
    }
  };

  const visiblePhones = allTargetPhones.slice(0, visibleLimit);
  const hiddenCount = Math.max(0, allTargetPhones.length - visiblePhones.length);

  return (
    <section
      aria-labelledby="section-page-heading"
      className="mx-auto w-full max-w-3xl rounded-3xl border border-amber-500/30 bg-white/95 p-5 shadow-2xl backdrop-blur-md sm:p-7 dark:bg-neutral-950/92"
    >
      {/* Top Bar with Back Button, Title & Progress Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-amber-500/20">
        <button
          type="button"
          onClick={() => {
            cancelRef.current = true;
            onBack();
          }}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-100 dark:border-amber-500/30 dark:bg-neutral-900 dark:text-amber-300 dark:hover:bg-neutral-800"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          <span>رجوع</span>
        </button>

        <h2
          id="section-page-heading"
          className="text-lg font-bold text-neutral-900 sm:text-xl dark:text-amber-400"
        >
          {title}
        </h2>

        <div
          data-testid="send-counter"
          className="rounded-xl border border-emerald-500/30 bg-emerald-50 px-3.5 py-1.5 text-xs font-extrabold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
        >
          تم إرسال <span className="font-mono-nums">{sentCount}</span> من{' '}
          <span className="font-mono-nums">{totalCount}</span>
        </div>
      </div>

      {/* Progress Bar */}
      {totalCount > 0 && (
        <div className="mt-4 space-y-1.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
            <div
              className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-amber-500 transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-5 space-y-5">
        {/* 1. Numbers Entry Box (1000+ support & automatic Egyptian 01 -> 20 formatting) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-32">
              <label
                htmlFor={`country-code-${sectionKey}`}
                className="block text-xs font-bold text-neutral-700 dark:text-neutral-300"
              >
                كود الدولة
              </label>
              <input
                id={`country-code-${sectionKey}`}
                type="text"
                dir="ltr"
                value={section.countryCode}
                onChange={(e) =>
                  onUpdateSection((prev) => ({
                    ...prev,
                    countryCode: e.target.value.replace(/[^\d+]/g, ''),
                  }))
                }
                placeholder="20"
                className="font-mono-nums mt-1.5 w-full min-h-[44px] rounded-xl border border-neutral-300 bg-white px-3 text-center text-sm font-bold text-neutral-900 focus:border-amber-500 focus:outline-none dark:border-amber-500/30 dark:bg-neutral-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleClearInputBox}
              disabled={!section.numbersText}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-50 px-3.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-40 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>مسح مربع الإدخال</span>
            </button>
          </div>

          <div>
            <label
              htmlFor={`numbers-box-${sectionKey}`}
              className="block text-xs font-bold text-neutral-700 dark:text-neutral-300"
            >
              قائمة الأرقام (لصق 1000 رقم أو أكثر — تنسيق مصري 01 تلقائي بـ 20)
            </label>
            <div className="relative mt-1.5 h-40 overflow-hidden rounded-xl border border-neutral-300 bg-white focus-within:border-amber-500 dark:border-amber-500/30 dark:bg-neutral-900">
              {tokens.length > 0 && (
                <div
                  ref={backdropRef}
                  aria-hidden="true"
                  dir="ltr"
                  className="font-mono-nums pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words p-3.5 text-sm font-medium leading-[1.6]"
                >
                  {tokens.map((tok, idx) => {
                    if (tok.kind === 'valid') {
                      return (
                        <span
                          key={idx}
                          data-valid-number="true"
                          className="text-emerald-600 dark:text-emerald-400"
                        >
                          {tok.text}
                        </span>
                      );
                    }
                    if (tok.kind === 'invalid') {
                      return (
                        <span
                          key={idx}
                          data-invalid-number="true"
                          className="text-red-600 underline decoration-red-500/70 dark:text-red-400"
                        >
                          {tok.text}
                        </span>
                      );
                    }
                    return (
                      <span key={idx} className="text-neutral-500 dark:text-neutral-400">
                        {tok.text}
                      </span>
                    );
                  })}
                  {deferredNumbersText.endsWith('\n') ? '\n ' : null}
                </div>
              )}

              <textarea
                id={`numbers-box-${sectionKey}`}
                dir="ltr"
                spellCheck={false}
                value={section.numbersText}
                onScroll={syncScroll}
                onChange={(e) =>
                  onUpdateSection((prev) => ({
                    ...prev,
                    numbersText: e.target.value,
                  }))
                }
                placeholder={'01012345678\n01122334455\n+966551234567'}
                className={`font-mono-nums relative z-10 h-full w-full resize-none overflow-y-auto bg-transparent p-3.5 text-sm font-medium leading-[1.6] caret-amber-500 selection:bg-amber-500/30 placeholder:text-neutral-400 focus:outline-none dark:caret-amber-400 ${
                  tokens.length > 0
                    ? 'text-transparent'
                    : 'text-neutral-900 dark:text-neutral-100'
                }`}
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex items-center gap-3">
                <span className="text-emerald-600 dark:text-emerald-400">
                  صحيحة بالمربع:{' '}
                  <strong className="font-mono-nums">{parsed.validPhones.length}</strong>
                </span>
                {parsed.invalidTokens.length > 0 && (
                  <span className="text-red-600 dark:text-red-400">
                    خاطئة:{' '}
                    <strong className="font-mono-nums">{parsed.invalidTokens.length}</strong>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveNumbersToQueue}
                disabled={parsed.validPhones.length === 0}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
              >
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                <span>حفظ الأرقام ({parsed.validPhones.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* 1b. Phone Image/Video Picker (Filename Only — No Preview) */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-amber-500/20 dark:bg-neutral-900/70">
          <input
            ref={fileInputRef}
            id={`media-input-${sectionKey}`}
            type="file"
            accept="image/*,video/*"
            onChange={handleFilePick}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 dark:bg-neutral-950 dark:text-amber-300 dark:hover:bg-neutral-800"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>اختيار صورة أو فيديو من الهاتف</span>
            </button>

            {(selectedFile || section.mediaFileName) && (
              <div className="flex flex-wrap items-center gap-2">
                <div
                  data-testid="selected-media-badge"
                  className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-800 dark:border-amber-500/30 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    {selectedFile
                      ? isVideoFile(selectedFile)
                        ? 'فيديو'
                        : 'صورة'
                      : 'ملف'}
                  </span>
                  <span className="max-w-[180px] truncate font-mono-nums" dir="ltr">
                    {selectedFile?.name || section.mediaFileName}
                  </span>
                  {selectedFile && (
                    <span className="font-mono-nums text-[10px] text-neutral-400" dir="ltr">
                      ({formatMediaSize(selectedFile.size)})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClearMedia}
                    aria-label="إزالة الملف"
                    className="text-neutral-400 hover:text-red-500"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {selectedFile && canShareFiles([selectedFile]) && (
                  <button
                    type="button"
                    onClick={() => void handleShareAttachedMedia()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>مشاركة مع النص في واتساب</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {(selectedFile || section.mediaFileName) && (
            <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
              {selectedFile && isImageFile(selectedFile)
                ? mediaClipboardCopied
                  ? 'تم نسخ الصورة تلقائياً للحافظة — جاهزة للصق داخل محادثة واتساب.'
                  : 'سيتم نسخ الصورة للحافظة تلقائياً أثناء الإرسال للصقها في واتساب.'
                : 'الملف محفوظ مع الإرسال ويمكن مشاركته مباشرة عبر تطبيق واتساب على الهاتف.'}
            </p>
          )}
        </div>

        {/* 2. Message Textarea with Spintax Support */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`message-box-${sectionKey}`}
              className="block text-xs font-bold text-neutral-700 dark:text-neutral-300"
            >
              نص الرسالة
            </label>
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400/90">
              تنويع تلقائي: <span dir="ltr">{'{أهلاً|مرحباً|مساء الخير}'}</span>
            </span>
          </div>
          <textarea
            id={`message-box-${sectionKey}`}
            rows={4}
            value={section.messageText}
            onChange={(e) =>
              onUpdateSection((prev) => ({
                ...prev,
                messageText: e.target.value,
              }))
            }
            placeholder="{أهلاً|مرحباً|مساء الخير} لدينا عرض خاص لك اليوم..."
            className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white p-3.5 text-sm leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:border-amber-500 focus:outline-none dark:border-amber-500/30 dark:bg-neutral-900 dark:text-white"
          />
        </div>

        {/* 3. Interval Selector + Randomness & 100-Message Break Info */}
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 dark:border-amber-500/20 dark:bg-neutral-900/70">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <label
              htmlFor={`interval-select-${sectionKey}`}
              className="flex items-center gap-1.5 text-xs font-bold text-neutral-800 dark:text-amber-300"
            >
              <Clock className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <span>الفاصل الزمني بين كل رسالة</span>
            </label>

            <select
              id={`interval-select-${sectionKey}`}
              value={intervalSeconds}
              disabled={isSending}
              onChange={(e) => {
                const nextVal = Number(e.target.value) || 8;
                onUpdateSection((prev) => ({
                  ...prev,
                  intervalSeconds: nextVal,
                }));
              }}
              className="min-h-[42px] rounded-xl border border-neutral-300 bg-white px-3 text-xs font-bold text-neutral-900 focus:border-amber-500 focus:outline-none disabled:opacity-50 dark:border-amber-500/30 dark:bg-neutral-950 dark:text-white"
            >
              {INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            الفاصل الافتراضي 8 ثواني (قابل للتعديل) لإعطاء فرصة لتطبيق MacroDroid للإرسال والعودة، مع ±2 ثانية عشوائي واستراحة دقيقتين بعد كل 100 رسالة.
          </p>
        </div>

        {/* Feedback Alerts */}
        {sendError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{sendError}</span>
          </div>
        )}

        {sendNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{sendNotice}</span>
          </div>
        )}

        {/* Active Dispatch / Countdown Banner */}
        {isSending && (
          <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-50/70 p-4 dark:bg-amber-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <span className="text-neutral-900 dark:text-amber-300">
                {waitStatus ? (
                  waitStatus.isLongBreak ? (
                    <>
                      استراحة تلقائية (دقيقتان بعد 100 رسالة): متبقي{' '}
                      <span className="font-mono-nums">
                        {formatCountdown(waitStatus.remainingSeconds)}
                      </span>
                    </>
                  ) : (
                    <>
                      في انتظار الإرسال التالي خلال:{' '}
                      <span className="font-mono-nums">
                        {formatCountdown(waitStatus.remainingSeconds)}
                      </span>
                    </>
                  )
                ) : (
                  <>
                    جاري فتح واتساب للرقم:{' '}
                    <span className="font-mono-nums" dir="ltr">
                      {currentPhone}
                    </span>
                  </>
                )}
              </span>

              <div className="flex flex-wrap items-center gap-3">
                {selectedFile && canShareFiles([selectedFile]) && (
                  <button
                    type="button"
                    onClick={() => void handleShareAttachedMedia(lastVariedMessage)}
                    className="inline-flex items-center gap-1 text-amber-700 underline hover:text-amber-600 dark:text-amber-300"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>إرسال الملف</span>
                  </button>
                )}

                {lastUrl && (
                  <a
                    href={lastUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-400"
                  >
                    <span>فتح الرابط يدوياً</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 4. Primary Control Buttons: Start Auto Send + Pause */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={handleStartAutoSend}
            disabled={isSending}
            className="sm:col-span-2 flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-500 px-5 py-3 text-sm font-extrabold text-neutral-950 shadow-lg transition-all hover:from-amber-400 hover:to-yellow-400 active:scale-[0.99] disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>ابدأ الإرسال التلقائي للجميع</span>
          </button>

          <button
            type="button"
            onClick={handlePauseSending}
            disabled={!isSending}
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-neutral-900 px-4 py-3 text-sm font-bold text-amber-300 transition-colors hover:bg-neutral-800 disabled:opacity-40"
          >
            <Pause className="h-4 w-4" aria-hidden="true" />
            <span>إيقاف مؤقت</span>
          </button>
        </div>

        {/* 5. Persisted Numbers List with ✅ تم الإرسال Status */}
        <div
          aria-label="قائمة الأرقام وحالة الإرسال"
          className="rounded-xl border border-amber-500/30 bg-neutral-50 p-3.5 dark:bg-neutral-900/80"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-2.5 dark:border-amber-500/20">
            <div className="flex items-center gap-2">
              <BookmarkCheck
                className="h-4 w-4 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
              <h3 className="text-xs font-bold text-neutral-900 dark:text-amber-300">
                قائمة الأرقام المحفوظة (
                <span className="font-mono-nums">{allTargetPhones.length}</span>)
              </h3>
            </div>

            <div className="flex items-center gap-3">
              {sentCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetSentStatus}
                  disabled={isSending}
                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 hover:underline disabled:opacity-40 dark:text-amber-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تصفير حالة الإرسال</span>
                </button>
              )}
              {allTargetPhones.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllSavedPhones}
                  className="text-xs font-bold text-red-600 hover:underline dark:text-red-400"
                >
                  حذف جميع الأرقام
                </button>
              )}
            </div>
          </div>

          {allTargetPhones.length === 0 ? (
            <p className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
              لا توجد أرقام في القائمة بعد. الصق الأرقام بالأعلى ثم اضغط «ابدأ الإرسال التلقائي للجميع» أو «حفظ الأرقام».
            </p>
          ) : (
            <div className="mt-2.5 max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {visiblePhones.map((phone, idx) => {
                const isSent = sentSet.has(phone);
                return (
                  <div
                    key={phone}
                    data-phone-row={phone}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                      isSent
                        ? 'border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25'
                        : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-nums text-[11px] font-bold text-neutral-400">
                        #{idx + 1}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-nums font-bold text-neutral-900 dark:text-neutral-100"
                      >
                        +{phone}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isSent ? (
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          ✅ تم الإرسال
                        </span>
                      ) : (
                        <span className="font-medium text-neutral-400">في الانتظار</span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeletePhone(phone)}
                        aria-label={`حذف الرقم +${phone}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-neutral-400 hover:bg-red-500/15 hover:text-red-500"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 500)}
                  className="mt-2 w-full rounded-lg border border-amber-500/30 bg-amber-50 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:bg-neutral-800 dark:text-amber-300"
                >
                  عرض المزيد ({hiddenCount} رقم متبقي)
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
