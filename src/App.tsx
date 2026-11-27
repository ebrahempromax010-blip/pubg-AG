import React, { useState } from 'react';
import { Moon, RotateCcw, Settings, Sun } from 'lucide-react';
import { useCloudStore } from './hooks/useCloudStore';
import type { CloudSettings, SectionKey, SectionState } from './types/campaign';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SectionPage } from './components/SectionPage';
import { SettingsModal } from './components/SettingsModal';

const BG_IMAGE_PATH = '/src/assets/images/pubg_ag_fashion_bg_1795810902284.jpg';

const MenIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="20" r="11" stroke="currentColor" strokeWidth="3.2" />
    <path
      d="M14 54c0-9.941 8.059-18 18-18s18 8.059 18 18"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <path
      d="M23 16c2-4 16-4 18 0"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);

const WomenIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <circle cx="32" cy="20" r="10.5" stroke="currentColor" strokeWidth="3.2" />
    <path
      d="M19 26c0-9 5.5-15.5 13-15.5S45 17 45 26l2.5 8.5c-3.5-1-6.5-2.5-7.5-4.5M19 26l-2.5 8.5c3.5-1 6.5-2.5 7.5-4.5"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M15 54c1-9.5 8-17 17-17s16 7.5 17 17"
      stroke="currentColor"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);

export default function App() {
  const { data, updateStore, reloadFromCloud } = useCloudStore();
  const [activeSection, setActiveSection] = useState<SectionKey | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);

  const handleToggleDarkMode = () => {
    updateStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        darkMode: !prev.settings.darkMode,
      },
    }));
  };

  const handleRestart = () => {
    setActiveSection(null);
    reloadFromCloud();
  };

  const handleUpdateSection = (
    key: SectionKey,
    updater: (prev: SectionState) => SectionState
  ) => {
    updateStore((prev) => ({
      ...prev,
      [key]: updater(prev[key]),
    }));
  };

  const handleSaveSettings = (nextSettings: CloudSettings) => {
    updateStore((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-neutral-950 text-neutral-100">
      {/* Full-Screen Charcoal Black & Gold Fashion Background */}
      <div className="pointer-events-none fixed inset-0 z-0">
        {!bgFailed && (
          <img
            src={BG_IMAGE_PATH}
            alt="خلفية أزياء عصرية باللونين الأسود الفحمي والذهبي"
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        )}
        <div
          className={
            data.settings.darkMode
              ? 'absolute inset-0 bg-gradient-to-b from-neutral-950/85 via-neutral-950/75 to-neutral-950/90'
              : 'absolute inset-0 bg-gradient-to-b from-stone-100/90 via-stone-100/85 to-amber-50/90'
          }
        />
      </div>

      {/* Top Bar */}
      <header className="relative z-20 border-b border-amber-500/20 bg-neutral-950/70 backdrop-blur-md dark:bg-neutral-950/70">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleDarkMode}
              aria-label="تغيير المظهر"
              title="تغيير المظهر"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/30 bg-neutral-900/90 px-3 text-xs font-semibold text-amber-300 transition-colors hover:bg-neutral-800"
            >
              {data.settings.darkMode ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">تغيير المظهر</span>
            </button>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="ريستارت"
              title="ريستارت"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/30 bg-neutral-900/90 px-3 text-xs font-semibold text-amber-300 transition-colors hover:bg-neutral-800"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">ريستارت</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="الإعدادات"
              title="الإعدادات"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/20 bg-neutral-900/60 text-amber-400/70 transition-colors hover:border-amber-400 hover:text-amber-300"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-5xl flex-col items-center px-4 py-6 sm:px-6 sm:py-10">
        {/* Top Center Prominent Logo: PUBG AG */}
        <div className="mb-8 flex flex-col items-center text-center sm:mb-12">
          <div className="inline-flex items-center justify-center rounded-2xl border-2 border-amber-400/80 bg-neutral-950/95 px-7 py-3 shadow-[0_10px_40px_rgba(234,179,8,0.2)]">
            <span
              dir="ltr"
              className="font-display bg-gradient-to-b from-yellow-200 via-amber-400 to-amber-600 bg-clip-text text-2xl font-extrabold tracking-[0.18em] text-transparent sm:text-4xl"
            >
              PUBG AG
            </span>
          </div>
        </div>

        {/* Either Initial Center Two-Circle Choice OR Dedicated Section Page */}
        {activeSection === null ? (
          <div className="my-auto flex w-full flex-col items-center justify-center pb-12">
            <div className="flex flex-wrap items-center justify-center gap-8 sm:gap-14">
              <button
                type="button"
                onClick={() => setActiveSection('men')}
                className="group flex flex-col items-center gap-4 focus:outline-none"
              >
                <span className="flex h-40 w-40 items-center justify-center rounded-full border-2 border-amber-400/80 bg-neutral-950/90 text-amber-400 shadow-[0_12px_35px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105 group-hover:border-amber-300 group-hover:text-yellow-300 group-focus-visible:ring-4 group-focus-visible:ring-amber-400/50 sm:h-48 sm:w-48">
                  <MenIcon className="h-20 w-20 sm:h-24 sm:w-24" />
                </span>
                <span className="rounded-xl bg-neutral-950/85 px-5 py-2 text-lg font-bold text-amber-300 shadow-md border border-amber-500/30 sm:text-xl">
                  راسل الرجال
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('women')}
                className="group flex flex-col items-center gap-4 focus:outline-none"
              >
                <span className="flex h-40 w-40 items-center justify-center rounded-full border-2 border-amber-400/80 bg-neutral-950/90 text-amber-400 shadow-[0_12px_35px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105 group-hover:border-amber-300 group-hover:text-yellow-300 group-focus-visible:ring-4 group-focus-visible:ring-amber-400/50 sm:h-48 sm:w-48">
                  <WomenIcon className="h-20 w-20 sm:h-24 sm:w-24" />
                </span>
                <span className="rounded-xl bg-neutral-950/85 px-5 py-2 text-lg font-bold text-amber-300 shadow-md border border-amber-500/30 sm:text-xl">
                  راسل النساء
                </span>
              </button>
            </div>
          </div>
        ) : (
          <SectionPage
            sectionKey={activeSection}
            title={activeSection === 'men' ? 'راسل الرجال' : 'راسل النساء'}
            section={data[activeSection]}
            settings={data.settings}
            onUpdateSection={(updater) => handleUpdateSection(activeSection, updater)}
            onBack={() => setActiveSection(null)}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      <SettingsModal
        isOpen={settingsOpen}
        settings={data.settings}
        onSaveSettings={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
