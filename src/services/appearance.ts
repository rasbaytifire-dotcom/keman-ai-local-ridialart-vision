export interface AppearanceSettings {
  backgroundImageDataUrl: string | null;
  glassOpacity: number; // 0.10 to 0.85 (transparence des surfaces verre)
  glassBlurPx: number; // 0 to 28 (flou effet verre)
  backdropScrim: number; // 0.05 to 0.80 (voile sombre pour lisibilité sur photo)
  bgImageBlurPx: number; // 0 to 16 (flou sur l'image de galerie)
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  backgroundImageDataUrl: null,
  glassOpacity: 0.48,
  glassBlurPx: 18,
  backdropScrim: 0.42,
  bgImageBlurPx: 0,
};

const DB_NAME = 'keman_appearance_db';
const STORE_NAME = 'settings';
const KEY = 'current';

function openAppearanceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAppearanceSettings(): Promise<AppearanceSettings> {
  try {
    const db = await openAppearanceDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(KEY);
      req.onsuccess = () => {
        const val = req.result as Partial<AppearanceSettings> | undefined;
        if (!val) {
          resolve(DEFAULT_APPEARANCE);
          return;
        }
        resolve({
          backgroundImageDataUrl: val.backgroundImageDataUrl ?? null,
          glassOpacity:
            typeof val.glassOpacity === 'number' ? val.glassOpacity : DEFAULT_APPEARANCE.glassOpacity,
          glassBlurPx:
            typeof val.glassBlurPx === 'number' ? val.glassBlurPx : DEFAULT_APPEARANCE.glassBlurPx,
          backdropScrim:
            typeof val.backdropScrim === 'number'
              ? val.backdropScrim
              : DEFAULT_APPEARANCE.backdropScrim,
          bgImageBlurPx:
            typeof val.bgImageBlurPx === 'number'
              ? val.bgImageBlurPx
              : DEFAULT_APPEARANCE.bgImageBlurPx,
        });
      };
      req.onerror = () => resolve(DEFAULT_APPEARANCE);
    });
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export async function saveAppearanceSettings(settings: AppearanceSettings): Promise<void> {
  try {
    const db = await openAppearanceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(settings, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors
  }
}

export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Impossible de lire l'image sélectionnée."));
    reader.readAsDataURL(file);
  });
}
