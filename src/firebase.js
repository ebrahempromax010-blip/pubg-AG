import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore, doc, setDoc, onSnapshot } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyATtGEGdRrCz0ElJHOrAwOxEE5QXyWGUjY",
  authDomain: "ashraf-gold.firebaseapp.com",
  projectId: "ashraf-gold",
  storageBucket: "ashraf-gold.firebasestorage.app",
  messagingSenderId: "953211886019",
  appId: "1:953211886019:web:82e8e11a7e3b48b9214576",
  measurementId: "G-LBH9N2WX4D"
};

const app = initializeApp(firebaseConfig);
const analytics = typeof window !== "undefined" ? getAnalytics(app) : null;
export const db = getFirestore(app);

function sanitizeForFirestore(value) {
  if (value === undefined || typeof value === "function") {
    return null;
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item));
  }
  const cleaned = {};
  for (const [key, val] of Object.entries(value)) {
    if (val !== undefined && typeof val !== "function") {
      cleaned[key] = sanitizeForFirestore(val);
    }
  }
  return cleaned;
}

export const STORE_DOC_PATH = "pubg_ag_sender/main_data";

function getStoreDocRef(docPath = STORE_DOC_PATH) {
  const cleanPath = String(docPath || "").trim().replace(/^\/+|\/+$/g, "");
  const parts = cleanPath.split("/").filter(Boolean);
  if (parts.length >= 2 && parts.length % 2 === 0) {
    return doc(db, parts[0], ...parts.slice(1));
  }
  return doc(db, "apps_data", parts[0] || "default_app");
}

export async function saveCloudData(data, docPath = STORE_DOC_PATH) {
  const ref = getStoreDocRef(docPath);
  const safeData = sanitizeForFirestore(data);
  await setDoc(ref, safeData, { merge: true });
}

export function subscribeCloudData(onData, onError, docPath = STORE_DOC_PATH) {
  const ref = getStoreDocRef(docPath);
  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists() && typeof onData === "function") {
        onData(snapshot.data());
      }
    },
    (error) => {
      if (typeof onError === "function") {
        onError(error);
      }
    }
  );
}
