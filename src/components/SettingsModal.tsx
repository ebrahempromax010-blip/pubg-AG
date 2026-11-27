import React, { useState } from 'react';
import QRCode from 'qrcode';
import { Check, Eye, EyeOff, KeyRound, Lock, QrCode, Server, X } from 'lucide-react';
import type { CloudSettings } from '../types/campaign';

const SETTINGS_PIN = '1234567890';

interface SettingsModalProps {
  isOpen: boolean;
  settings: CloudSettings;
  onSaveSettings: (next: CloudSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onSaveSettings,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  const [serverUrl, setServerUrl] = useState(settings.serverUrl);
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [showApiKey, setShowApiKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleClose = () => {
    setPinInput('');
    setPinError(null);
    setUnlocked(false);
    setQrDataUrl(null);
    setQrError(null);
    setSavedNotice(false);
    onClose();
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === SETTINGS_PIN) {
      setUnlocked(true);
      setPinError(null);
      setServerUrl(settings.serverUrl);
      setApiKey(settings.apiKey);
    } else {
      setPinError('رمز PIN غير صحيح');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...settings,
      serverUrl: serverUrl.trim().replace(/\/+$/, ''),
      apiKey: apiKey.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleFetchQr = async () => {
    const cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) {
      setQrError('أدخل رابط الخادم (Server URL) أولاً ثم اضغط عرض QR Code.');
      return;
    }

    setQrLoading(true);
    setQrError(null);
    setQrDataUrl(null);

    const headers: Record<string, string> = {};
    if (apiKey.trim()) {
      headers['x-api-key'] = apiKey.trim();
      headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    const candidates = [`${cleanUrl}/qr`, `${cleanUrl}/api/qr`];

    try {
      let lastErr = 'تعذر الاتصال بالخادم لجلب رمز QR';
      for (const endpoint of candidates) {
        try {
          const res = await fetch(endpoint, { headers });
          if (!res.ok) {
            lastErr = `استجاب الخادم بالحالة ${res.status}`;
            continue;
          }
          const contentType = res.headers.get('content-type') || '';
          if (contentType.startsWith('image/')) {
            const blob = await res.blob();
            const objUrl = URL.createObjectURL(blob);
            setQrDataUrl(objUrl);
            setQrLoading(false);
            return;
          }

          const text = await res.text();
          try {
            const json = JSON.parse(text) as Record<string, unknown>;
            const rawQr =
              (json.qrCode as string) ||
              (json.qr as string) ||
              (json.base64 as string) ||
              (json.image as string) ||
              (json.data as string);

            if (typeof rawQr === 'string' && rawQr.trim()) {
              if (rawQr.startsWith('data:image') || rawQr.startsWith('http')) {
                setQrDataUrl(rawQr);
              } else {
                const generated = await QRCode.toDataURL(rawQr, {
                  width: 240,
                  margin: 2,
                  color: { dark: '#0a0a0a', light: '#ffffff' },
                });
                setQrDataUrl(generated);
              }
              setQrLoading(false);
              return;
            }
          } catch {
            if (text.trim()) {
              const generated = await QRCode.toDataURL(text.trim(), {
                width: 240,
                margin: 2,
              });
              setQrDataUrl(generated);
              setQrLoading(false);
              return;
            }
          }
        } catch (err) {
          lastErr = err instanceof Error ? err.message : lastErr;
        }
      }
      setQrError(lastErr);
    } finally {
      setQrLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-neutral-950 p-6 text-neutral-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-500/20 pb-3.5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 id="settings-modal-title" className="text-base font-bold text-amber-400">
              إعدادات الربط والـ API
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق الإعدادات"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!unlocked ? (
          <form onSubmit={handleUnlock} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="settings-pin-input"
                className="block text-xs font-semibold text-neutral-300"
              >
                أدخل رمز PIN لفتح الإعدادات
              </label>
              <input
                id="settings-pin-input"
                type="password"
                dir="ltr"
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(null);
                }}
                placeholder="••••••••••"
                className="font-mono-nums mt-2 w-full min-h-[44px] rounded-xl border border-amber-500/30 bg-neutral-900 px-3.5 text-center text-base tracking-widest text-white placeholder:text-neutral-600 focus:border-amber-400 focus:outline-none"
              />
            </div>

            {pinError && (
              <p role="alert" className="text-xs font-semibold text-red-400">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-amber-500 font-bold text-neutral-950 transition-colors hover:bg-amber-400"
            >
              فتح الإعدادات
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-5">
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label
                  htmlFor="server-url-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300"
                >
                  <Server className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Server URL</span>
                </label>
                <input
                  id="server-url-input"
                  type="url"
                  dir="ltr"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="https://your-server.example.com"
                  className="font-mono-nums mt-1.5 w-full min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 px-3.5 text-sm text-white placeholder:text-neutral-600 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="api-key-input"
                  className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300"
                >
                  <KeyRound className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>API Key</span>
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="api-key-input"
                    type={showApiKey ? 'text' : 'password'}
                    dir="ltr"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="أدخل مفتاح الـ API"
                    className="font-mono-nums w-full min-h-[44px] rounded-xl border border-neutral-700 bg-neutral-900 pl-10 pr-3.5 text-sm text-white placeholder:text-neutral-600 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-1.5 text-neutral-400 hover:text-white"
                  >
                    {showApiKey ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  className="inline-flex flex-1 min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-bold text-neutral-950 transition-colors hover:bg-amber-400"
                >
                  {savedNotice ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>تم الحفظ</span>
                    </>
                  ) : (
                    <span>حفظ الإعدادات</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleFetchQr}
                  disabled={qrLoading}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-neutral-900 px-4 text-sm font-semibold text-amber-300 transition-colors hover:bg-neutral-800 disabled:opacity-50"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>{qrLoading ? 'جاري الجلب...' : 'عرض QR Code'}</span>
                </button>
              </div>
            </form>

            {qrError && (
              <p role="alert" className="rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-300">
                {qrError}
              </p>
            )}

            {qrDataUrl && (
              <div className="flex flex-col items-center gap-2.5 rounded-xl border border-amber-500/30 bg-white p-4 text-center">
                <img
                  src={qrDataUrl}
                  alt="رمز QR لربط واتساب"
                  referrerPolicy="no-referrer"
                  className="h-52 w-52 object-contain"
                />
                <p className="text-xs font-semibold text-neutral-800">
                  امسح الرمز بهاتفك من تطبيق واتساب لربط رقم المرسل
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
