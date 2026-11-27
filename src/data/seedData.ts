import type { CloudStoreData } from '../types/campaign';

export const DEFAULT_SEED_DATA: CloudStoreData = {
  men: {
    countryCode: '20',
    numbersText: '',
    savedPhones: [],
    sentPhones: [],
    intervalSeconds: 10,
    messageText: '',
    mediaFileName: '',
  },
  women: {
    countryCode: '20',
    numbersText: '',
    savedPhones: [],
    sentPhones: [],
    intervalSeconds: 10,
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
