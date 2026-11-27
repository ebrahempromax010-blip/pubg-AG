import type { Firestore, Unsubscribe } from 'firebase/firestore';

export declare const db: Firestore;
export declare const STORE_DOC_PATH: string;
export declare function saveCloudData(data: Record<string, unknown>, docPath?: string): Promise<void>;
export declare function subscribeCloudData(
  onData: (data: Record<string, unknown>) => void,
  onError?: (error: unknown) => void,
  docPath?: string
): Unsubscribe;
