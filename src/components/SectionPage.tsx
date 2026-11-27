import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  FileUp,
  Send,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { CloudSettings, SectionKey, SectionState } from '../types/campaign';
import {
  mergeUniquePhones,
  parseBulkNumbers,
  tokenizeBulkNumbers,
} from '../utils/whatsapp';

interface SectionPageProps {
  sectionKey: SectionKey;
  title: string;
  section: SectionState;
  settings: CloudSettings;
  onUpdateSection: (updater: (prev: SectionState) => SectionState) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

export const SectionPage: React.FC<SectionPageProps> = ({
  sectionKey,
  title,
  section,
  settings,
  onUpdateSection,
  onBack,
  onOpenSettings,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState({
    total: 0,
    sent: 0,
    failed: 0,
    currentPhone: '',
  });
  const [sendNotice, setSendNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  const parsed = useMemo(
    () => parseBulkNumbers(section.numbersText, section.countryCode || '20'),
    [section.numbersText, section.countryCode]
  );

  const tokens = useMemo(
    () => tokenizeBulkNumbers(section.numbersText, section.countryCode || '20'),
    [section.numbersText, section.countryCode]
  );

  const savedPhones = section.savedPhones || [];

  const allTargetPhones = useMemo(
    () => mergeUniquePhones(savedPhones, parsed.validPhones),
    [savedPhones, parsed.validPhones]
  );

  const syncScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    if (!backdropRef.current) return;
    backdropRef.current.scrollTop = e.currentTarget.scrollTop;
    backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
  };

  const handleSaveNumbers = () => {
    setSendError(null);
    if (parsed.validPhones.length === 0) {
      setSendError('لا توجد أرقام صحيحة لحفظها.');
      return;
    }
    const merged = mergeUniquePhones(savedPhones, parsed.validPhones);
    const addedCount = merged.length - savedPhones.length;
    onUpdateSection((prev) => ({
      ...prev,
      savedPhones: merged,
      numbersText: parsed.invalidTokens.join('\n'),
    }));
    setSendNotice(
      addedCount > 0
        ? `تم حفظ ${addedCount} رقم جديد بشكل دائم.`
        : 'جميع الأرقام المدخلة محفوظة مسبقاً.'
    );
  };

  const handleDeleteSavedPhone = (phoneToDelete: string) => {
    onUpdateSection((prev) => ({
      ...prev,
      savedPhones: (prev.savedPhones || []).filter((p) => p !== phoneToDelete),
    }));
  };

  const handleClearAllSavedPhones = () => {
    onUpdateSection((prev) => ({
      ...prev,
      savedPhones: [],
    }));
  };

  const handleClearNumbers = () => {
    onUpdateSection((prev) => ({
      ...prev,
      numbersText: '',
    }));
    setSendNotice(null);
    setSendError(null);
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    onUpdateSection((prev) => ({
      ...prev,
      mediaFileName: file.name,
    }));
    e.target.value = '';
  };

  const handleClearMedia = () => {
    setSelectedFile(null);
    onUpdateSection((prev) => ({
      ...prev,
      mediaFileName: '',
    }));
  };

  const handleStopSending = () => {
    cancelRef.current = true;
    setIsSending(false);
  };

  const handleAutoSendAll = async () => {
    setSendError(null);
    setSendNotice(null);

    if (allTargetPhones.length === 0) {
      setSendError('أضف رقماً واحداً على الأقل قبل الإرسال.');
      return;
    }

    if (!section.messageText.trim() && !selectedFile && !section.mediaFileName) {
      setSendError('اكتب نص الرسالة أو اختر صورة أو فيديو للإرسال.');
      return;
    }

    const cleanServerUrl = settings.serverUrl.trim().replace(/\/+$/, '');
    if (!cleanServerUrl) {
      setSendError('يرجى إدخال Server URL و API Key من أيقونة الإعدادات أولاً.');
      return;
    }

    // Automatically save any newly entered valid numbers permanently
    if (parsed.validPhones.length > 0) {
      onUpdateSection((prev) => ({
        ...prev,
        savedPhones: mergeUniquePhones(prev.savedPhones || [], parsed.validPhones),
        numbersText: parsed.invalidTokens.join('\n'),
      }));
    }

    cancelRef.current = false;
    setIsSending(true);
    setSendProgress({
      total: allTargetPhones.length,
      sent: 0,
      failed: 0,
      currentPhone: '',
    });

    let mediaBase64: string | undefined;
    let mediaMimeType: string | undefined;
    if (selectedFile) {
      try {
        mediaBase64 = await fileToBase64(selectedFile);
        mediaMimeType = selectedFile.type;
      } catch {
        setSendError('تعذر تجهيز الملف المرفق للإرسال.');
        setIsSending(false);
        return;
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (settings.apiKey.trim()) {
      headers['x-api-key'] = settings.apiKey.trim();
      headers['Authorization'] = `Bearer ${settings.apiKey.trim()}`;
    }

    const endpoint = cleanServerUrl.endsWith('/send')
      ? cleanServerUrl
      : `${cleanServerUrl}/send`;

    let sentOk = 0;
    let failedCount = 0;

    for (const phone of allTargetPhones) {
      if (cancelRef.current) break;

      setSendProgress({
        total: allTargetPhones.length,
        sent: sentOk,
        failed: failedCount,
        currentPhone: `+${phone}`,
      });

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            phone,
            formattedPhone: `+${phone}`,
            message: section.messageText,
            section: sectionKey,
            mediaFileName: selectedFile?.name || section.mediaFileName || undefined,
            mediaBase64,
            mediaMimeType,
          }),
        });

        if (res.ok) {
          sentOk++;
        } else {
          failedCount++;
        }
      } catch {
        failedCount++;
      }

      setSendProgress({
        total: allTargetPhones.length,
        sent: sentOk,
        failed: failedCount,
        currentPhone: `+${phone}`,
      });
    }

    setIsSending(false);
    if (!cancelRef.current) {
      setSendNotice(`انتهى الإرسال التلقائي: نجح ${sentOk} · فشل ${failedCount}`);
    } else {
      setSendNotice(`تم إيقاف الإرسال: أُرسل ${sentOk} من ${allTargetPhones.length}`);
    }
  };

  const displayedFileName = selectedFile?.name || section.mediaFileName;
  const percent =
    sendProgress.total === 0
      ? 0
      : Math.round(((sendProgress.sent + sendProgress.failed) / sendProgress.total) * 100);

  return (
    <section
      aria-labelledby="section-page-heading"
      className="mx-auto w-full max-w-2xl rounded-3xl border border-amber-500/30 bg-white/90 p-5 shadow-2xl backdrop-blur-md sm:p-7 dark:bg-neutral-950/90"
    >
      {/* Header with Back Button */}
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-amber-500/20">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-100 dark:border-amber-500/30 dark:bg-neutral-900 dark:text-amber-300 dark:hover:bg-neutral-800"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          <span>رجوع</span>
        </button>

        <h2
          id="section-page-heading"
          className="text-lg sm:text-xl font-bold text-neutral-900 dark:text-amber-400"
        >
          {title}
        </h2>

        <span className="font-mono-nums text-xs font-bold text-neutral-600 dark:text-amber-300/90">
          {allTargetPhones.length} رقم
        </span>
      </div>

      <div className="mt-5 space-y-5">
        {/* Country Code + Numbers Box + Clear Numbers */}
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
              onClick={handleClearNumbers}
              disabled={!section.numbersText}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-50 px-3.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-40 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>مسح الأرقام</span>
            </button>
          </div>

          <div>
            <label
              htmlFor={`numbers-box-${sectionKey}`}
              className="block text-xs font-bold text-neutral-700 dark:text-neutral-300"
            >
              الأرقام (لصق أو كتابة بلا حدود)
            </label>
            <div className="relative mt-1.5 h-44 overflow-hidden rounded-xl border border-neutral-300 bg-white focus-within:border-amber-500 dark:border-amber-500/30 dark:bg-neutral-900">
              {/* Real-time Highlight Backdrop */}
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
                {section.numbersText.endsWith('\n') ? '\n ' : null}
              </div>

              {/* Interactive Transparent Textarea */}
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
                className="font-mono-nums relative z-10 h-full w-full resize-none overflow-y-auto bg-transparent p-3.5 text-sm font-medium leading-[1.6] text-transparent caret-amber-500 selection:bg-amber-500/30 placeholder:text-neutral-400 focus:outline-none dark:caret-amber-400"
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex items-center gap-3">
                <span className="text-emerald-600 dark:text-emerald-400">
                  أرقام صحيحة: <strong className="font-mono-nums">{parsed.validPhones.length}</strong>
                </span>
                {parsed.invalidTokens.length > 0 && (
                  <span className="text-red-600 dark:text-red-400">
                    أرقام خاطئة: <strong className="font-mono-nums">{parsed.invalidTokens.length}</strong>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveNumbers}
                disabled={parsed.validPhones.length === 0}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
              >
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                <span>حفظ الأرقام ({parsed.validPhones.length})</span>
              </button>
            </div>
          </div>

          {/* Dedicated Permanent Saved Numbers Box */}
          <div
            aria-label="الأرقام المحفوظة دائماً"
            className="rounded-xl border border-amber-500/30 bg-neutral-50 p-3.5 dark:bg-neutral-900/80"
          >
            <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-2.5 dark:border-amber-500/20">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h3 className="text-xs font-bold text-neutral-900 dark:text-amber-300">
                  الأرقام المحفوظة دائماً (<span className="font-mono-nums">{savedPhones.length}</span>)
                </h3>
              </div>

              {savedPhones.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllSavedPhones}
                  className="text-xs font-bold text-red-600 hover:underline dark:text-red-400"
                >
                  حذف جميع المحفوظة
                </button>
              )}
            </div>

            {savedPhones.length === 0 ? (
              <p className="py-3 text-center text-xs text-neutral-500 dark:text-neutral-400">
                لا توجد أرقام محفوظة بعد. اكتب الأرقام بالأعلى واضغط «حفظ الأرقام» لتبقى محفوظة دائماً.
              </p>
            ) : (
              <div className="mt-2.5 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                {savedPhones.map((phone) => (
                  <div
                    key={phone}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-900 dark:border-amber-500/30 dark:bg-neutral-950 dark:text-neutral-100"
                  >
                    <span dir="ltr" className="font-mono-nums">
                      +{phone}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedPhone(phone)}
                      aria-label={`حذف الرقم +${phone}`}
                      className="inline-flex h-5 w-5 items-center justify-center rounded text-neutral-400 hover:bg-red-500/15 hover:text-red-500"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Media File Picker (No Preview — File Name Only) */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFilePick}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-100 dark:bg-neutral-900 dark:text-amber-300 dark:hover:bg-neutral-800"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>اختيار صورة أو فيديو من الهاتف</span>
            </button>

            {displayedFileName && (
              <div className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-neutral-100 px-3 py-2 text-xs font-semibold text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200">
                <span className="max-w-[200px] truncate" dir="ltr">
                  {displayedFileName}
                </span>
                <button
                  type="button"
                  onClick={handleClearMedia}
                  aria-label="إزالة الملف"
                  className="text-neutral-500 hover:text-red-500"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Message Box */}
        <div>
          <label
            htmlFor={`message-box-${sectionKey}`}
            className="block text-xs font-bold text-neutral-700 dark:text-neutral-300"
          >
            نص الرسالة
          </label>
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
            placeholder="اكتب الرسالة التي سيتم إرسالها تلقائياً لجميع الأرقام..."
            className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white p-3.5 text-sm leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:border-amber-500 focus:outline-none dark:border-amber-500/30 dark:bg-neutral-900 dark:text-white"
          />
        </div>

        {/* Feedback & Progress */}
        {sendError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300"
          >
            <span className="flex items-center gap-1.5">
              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sendError}</span>
            </span>
            {!settings.serverUrl.trim() && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="underline font-bold"
              >
                فتح الإعدادات
              </button>
            )}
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

        {isSending && (
          <div className="space-y-2 rounded-xl border border-amber-500/30 bg-neutral-100 p-4 dark:bg-neutral-900">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-neutral-800 dark:text-neutral-200">
                جاري الإرسال التلقائي: <span className="font-mono-nums" dir="ltr">{sendProgress.currentPhone}</span>
              </span>
              <span className="font-mono-nums text-amber-600 dark:text-amber-400">
                {sendProgress.sent + sendProgress.failed} / {sendProgress.total}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-300 dark:bg-neutral-800">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Primary Automatic Send Button */}
        {!isSending ? (
          <button
            type="button"
            onClick={handleAutoSendAll}
            className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-500 px-5 py-3 text-sm font-extrabold text-neutral-950 shadow-lg transition-all hover:from-amber-400 hover:to-yellow-400 active:scale-[0.99]"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>إرسال للجميع تلقائياً ({allTargetPhones.length})</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStopSending}
            className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl border border-red-500 bg-red-600 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-red-700"
          >
            <Square className="h-4 w-4" aria-hidden="true" />
            <span>إيقاف الإرسال</span>
          </button>
        )}
      </div>
    </section>
  );
};
