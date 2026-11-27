import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, saveCloudData, STORE_DOC_PATH, subscribeCloudData } from '../firebase.js';
import { DEFAULT_SEED_DATA } from '../data/seedData';
import type { CloudStoreData, SectionState } from '../types/campaign';
import { useOnlineStatus } from './useOnlineStatus';

const LOCAL_CACHE_KEY = 'pubg_ag_sender_clean_v3';

export type CloudSyncStatus = 'connecting' | 'synced' | 'saving' | 'offline' | 'error';

function normalizeSection(
  rawSection: Partial<SectionState> | undefined,
  fallback: SectionState
): SectionState {
  if (!rawSection || typeof rawSection !== 'object') return fallback;
  return {
    countryCode:
      typeof rawSection.countryCode === 'string' && rawSection.countryCode.trim()
        ? rawSection.countryCode.trim()
        : fallback.countryCode,
    numbersText:
      typeof rawSection.numbersText === 'string' ? rawSection.numbersText : '',
    savedPhones: Array.isArray(rawSection.savedPhones)
      ? rawSection.savedPhones.filter(
          (p): p is string => typeof p === 'string' && p.trim().length > 0
        )
      : [],
    sentPhones: Array.isArray(rawSection.sentPhones)
      ? rawSection.sentPhones.filter(
          (p): p is string => typeof p === 'string' && p.trim().length > 0
        )
      : [],
    intervalSeconds:
      typeof rawSection.intervalSeconds === 'number' &&
      Number.isFinite(rawSection.intervalSeconds) &&
      rawSection.intervalSeconds >= 2
        ? rawSection.intervalSeconds
        : fallback.intervalSeconds,
    messageText:
      typeof rawSection.messageText === 'string' ? rawSection.messageText : '',
    mediaFileName:
      typeof rawSection.mediaFileName === 'string' ? rawSection.mediaFileName : '',
  };
}

function mergeWithDefaults(raw: Partial<CloudStoreData> | null | undefined): CloudStoreData {
  if (!raw || typeof raw !== 'object') return DEFAULT_SEED_DATA;
  const rawSettings = raw.settings as Partial<CloudStoreData['settings']> | undefined;
  return {
    men: normalizeSection(raw.men, DEFAULT_SEED_DATA.men),
    women: normalizeSection(raw.women, DEFAULT_SEED_DATA.women),
    settings: {
      darkMode:
        rawSettings && typeof rawSettings.darkMode === 'boolean'
          ? rawSettings.darkMode
          : DEFAULT_SEED_DATA.settings.darkMode,
    },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

function hasLegacyFakeData(raw: Record<string, unknown>): boolean {
  const men = raw.men as Record<string, unknown> | undefined;
  const women = raw.women as Record<string, unknown> | undefined;
  return Boolean(
    (men && Array.isArray(men.contacts)) || (women && Array.isArray(women.contacts))
  );
}

function readLocalCache(): CloudStoreData {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return DEFAULT_SEED_DATA;
    return mergeWithDefaults(JSON.parse(raw));
  } catch {
    return DEFAULT_SEED_DATA;
  }
}

function writeLocalCache(data: CloudStoreData) {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function useCloudStore() {
  const isOnline = useOnlineStatus();
  const [data, setData] = useState<CloudStoreData>(() => readLocalCache());
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(
    isOnline ? 'connecting' : 'offline'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const dataRef = useRef<CloudStoreData>(data);
  dataRef.current = data;

  useEffect(() => {
    const root = document.documentElement;
    if (data.settings.darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [data.settings.darkMode]);

  useEffect(() => {
    if (!isOnline) {
      setSyncStatus('offline');
    }
  }, [isOnline]);

  useEffect(() => {
    let active = true;

    const ensureCleanDoc = async () => {
      try {
        const parts = STORE_DOC_PATH.split('/').filter(Boolean);
        const ref = doc(db, parts[0], ...parts.slice(1));
        const snap = await getDoc(ref);
        if (!active) return;
        if (!snap.exists() || hasLegacyFakeData(snap.data() as Record<string, unknown>)) {
          await saveCloudData(
            DEFAULT_SEED_DATA as unknown as Record<string, unknown>,
            STORE_DOC_PATH
          );
        }
        if (active) {
          setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          setSyncError(null);
        }
      } catch (err) {
        if (!active) return;
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
        setSyncError(err instanceof Error ? err.message : 'تعذر الاتصال بالسحابة');
      }
    };

    ensureCleanDoc();

    const unsubscribe = subscribeCloudData(
      (cloudData) => {
        if (!active) return;
        if (hasLegacyFakeData(cloudData as Record<string, unknown>)) {
          return;
        }
        const normalized = mergeWithDefaults(cloudData as Partial<CloudStoreData>);
        const currentUpdatedAt = Date.parse(dataRef.current.updatedAt || '');
        const incomingUpdatedAt = Date.parse(normalized.updatedAt || '');
        const hasLocalData =
          Boolean(localStorage.getItem(LOCAL_CACHE_KEY)) &&
          Number.isFinite(currentUpdatedAt) &&
          Number.isFinite(incomingUpdatedAt) &&
          currentUpdatedAt > incomingUpdatedAt;

        if (hasLocalData) {
          return;
        }

        setData(normalized);
        writeLocalCache(normalized);
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');
        setSyncError(null);
      },
      (err) => {
        if (!active) return;
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
        setSyncError(err instanceof Error ? err.message : 'تعذر المزامنة اللحظية');
      },
      STORE_DOC_PATH
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const updateStore = useCallback(
    async (updater: (prev: CloudStoreData) => CloudStoreData) => {
      const next = {
        ...updater(dataRef.current),
        updatedAt: new Date().toISOString(),
      };
      dataRef.current = next;
      setData(next);
      writeLocalCache(next);

      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }

      setSyncStatus('saving');
      try {
        await saveCloudData(next as unknown as Record<string, unknown>, STORE_DOC_PATH);
        setSyncStatus('synced');
        setSyncError(null);
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'تعذر الحفظ في السحابة');
      }
    },
    []
  );

  const reloadFromCloud = useCallback(async () => {
    try {
      setSyncStatus('connecting');
      const parts = STORE_DOC_PATH.split('/').filter(Boolean);
      const ref = doc(db, parts[0], ...parts.slice(1));
      const snap = await getDoc(ref);
      if (snap.exists() && !hasLegacyFakeData(snap.data() as Record<string, unknown>)) {
        const normalized = mergeWithDefaults(snap.data() as Partial<CloudStoreData>);
        setData(normalized);
        writeLocalCache(normalized);
      }
      setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch {
      setSyncStatus(navigator.onLine ? 'error' : 'offline');
    }
  }, []);

  return {
    data,
    syncStatus,
    syncError,
    isOnline,
    updateStore,
    reloadFromCloud,
  };
}
