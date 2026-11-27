import type { CloudStoreData } from '../types/campaign';

export const DEFAULT_SEED_DATA: CloudStoreData = {
  men: {
    countryCode: '20',
    numbersText: '',
    savedPhones: [],
    messageText: '',
    mediaFileName: '',
  },
  women: {
    countryCode: '20',
    numbersText: '',
    savedPhones: [],
    messageText: '',
    mediaFileName: '',
  },
  settings: {
    darkMode: true,
    serverUrl: '',
    apiKey: '',
  },
  updatedAt: new Date().toISOString(),
};
