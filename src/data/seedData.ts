import type { CloudStoreData } from '../types/campaign';

export const DEFAULT_SEED_DATA: CloudStoreData = {
  men: {
    countryCode: '20',
    numbersText: '',
    savedPhones: [],
    sentPhones: [],
    intervalSeconds: 8,
    messageText: '',
    mediaFileName: '',
  },
  women: {
    countryCode: '20',
    numbersText: '',
    savedPhones: [],
    sentPhones: [],
    intervalSeconds: 8,
    messageText: '',
    mediaFileName: '',
  },
  settings: {
    darkMode: true,
  },
  updatedAt: new Date().toISOString(),
};
