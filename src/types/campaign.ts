export type SectionKey = 'men' | 'women';

export interface Contact {
  id: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  group: string;
  customNote?: string;
  createdAt: string;
}

export interface CampaignRecipient {
  contactId: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  message: string;
  status: 'pending' | 'sent' | 'failed' | 'skipped';
  sentAt?: string;
  error?: string;
}

export interface SectionState {
  countryCode: string;
  numbersText: string;
  savedPhones: string[];
  sentPhones: string[];
  intervalSeconds: number;
  messageText: string;
  mediaFileName: string;
}

export interface CloudSettings {
  darkMode: boolean;
  serverUrl: string;
  apiKey: string;
}

export interface CloudStoreData {
  men: SectionState;
  women: SectionState;
  settings: CloudSettings;
  updatedAt: string;
}
