import type {
  Conversation,
  DocumentChunk,
  IndexedDocument,
  KnowledgeSheet,
  LocalModelInfo,
  SavedLocalFile,
} from '../types/keman';
import { splitIntoChunks } from './ragEngine';

const DB_NAME = 'keman_ai_local_db';
const DB_VERSION = 1;

const STORES = {
  DOCUMENTS: 'documents',
  CHUNKS: 'chunks',
  SHEETS: 'knowledge_sheets',
  CONVERSATIONS: 'conversations',
  MODELS: 'models',
  SAVED_FILES: 'saved_files',
} as const;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.DOCUMENTS)) {
        db.createObjectStore(STORES.DOCUMENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.CHUNKS)) {
        const chunkStore = db.createObjectStore(STORES.CHUNKS, { keyPath: 'id' });
        chunkStore.createIndex('documentId', 'documentId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.SHEETS)) {
        db.createObjectStore(STORES.SHEETS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.CONVERSATIONS)) {
        db.createObjectStore(STORES.CONVERSATIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.MODELS)) {
        db.createObjectStore(STORES.MODELS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.SAVED_FILES)) {
        db.createObjectStore(STORES.SAVED_FILES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: string, item: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const DEFAULT_MODELS: LocalModelInfo[] = [
  {
    id: 'gemma-3n-e2b-it-int4',
    name: 'Gemma 3n E2B Instruct (INT4)',
    family: 'Gemma 3n',
    format: '.task',
    sizeMb: 1480,
    minRamGb: 4,
    quantization: 'INT4 MediaPipe GenAI',
    status: 'ready',
    downloadProgress: 100,
    localPath: '/storage/emulated/0/Download/KemanModels/gemma-3n-e2b-it-int4.task',
    description:
      'Modèle multimodal léger optimisé pour smartphones ARM64 via Google MediaPipe Tasks GenAI. Excellent équilibre vitesse/qualité en français.',
  },
  {
    id: 'gemma-2b-it-gpu-int4',
    name: 'Gemma 2B Instruct GPU (INT4)',
    family: 'Gemma 2B',
    format: '.bin',
    sizeMb: 1320,
    minRamGb: 4,
    quantization: 'INT4 OpenCL GPU',
    status: 'available',
    downloadProgress: 0,
    localPath: '/storage/emulated/0/Download/KemanModels/gemma-2b-it-gpu-int4.bin',
    description:
      'Format .bin historique pour accélération GPU mobile. Recommandé sur puces Snapdragon et Dimensity avec 6 Go RAM ou plus.',
  },
  {
    id: 'gemma-3n-e4b-it-int4',
    name: 'Gemma 3n E4B Instruct (INT4)',
    family: 'Gemma 3n',
    format: '.task',
    sizeMb: 2650,
    minRamGb: 8,
    quantization: 'INT4 MediaPipe GenAI',
    status: 'available',
    downloadProgress: 0,
    localPath: '/storage/emulated/0/Download/KemanModels/gemma-3n-e4b-it-int4.task',
    description:
      'Modèle haute capacité pour synthèses complexes, rédaction littéraire bilingue et analyse approfondie de corpus documentaires.',
  },
];

const BUILTIN_CULTURAL_SHEETS: KnowledgeSheet[] = [
  {
    id: 'sheet_teranga_ethique',
    title: 'Teranga, Jàmm et Éthique relationnelle au Sénégal',
    regionOrTheme: 'Sociologie & Langue Wolof',
    language: 'fr/wo',
    sourceFormat: 'builtin',
    importedAt: 1735500000000,
    content:
      "La Teranga ne se réduit pas à l'hospitalité touristique : c'est une architecture sociale de réciprocité, de pudeur (kersa) et de respect mutuel. Elle s'articule autour du Jàmm (la paix intérieure et collective) et du Waxtaan (le dialogue posé avant toute décision). Dans l'expression quotidienne, « Jàmm rekk » signifie « la paix uniquement », tandis que « Liggéey ci jàmm » valorise le travail accompli avec droiture et sérénité.",
  },
  {
    id: 'sheet_cinema_dakar_patrimoine',
    title: 'Ousmane Sembène, Djibril Diop Mambéty et le cinéma sénégalais',
    regionOrTheme: 'Cinéma & Création contemporaine',
    language: 'fr',
    sourceFormat: 'builtin',
    importedAt: 1735500000000,
    content:
      "Depuis Borom Sarret (1963) et La Noire de... (1966) d'Ousmane Sembène jusqu'à Touki Bouki (1973) et Hyènes (1992) de Djibril Diop Mambéty, le cinéma sénégalais s'est construit comme une écriture autonome, attentive aux tensions entre mémoire urbaine, langues nationales et justice sociale. Aujourd'hui, cette tradition inspire les studios indépendants de Dakar, Saint-Louis et Ziguinchor dans la production sonore, le doublage et le documentaire.",
  },
  {
    id: 'sheet_figures_historiques',
    title: 'Cheikh Anta Diop et Aline Sitoé Diatta : Savoir et Souveraineté',
    regionOrTheme: 'Histoire & Pensée africaine',
    language: 'fr/wo',
    sourceFormat: 'builtin',
    importedAt: 1735500000000,
    content:
      "Cheikh Anta Diop (1923-1986), physicien, historien et linguiste, a démontré l'importance du développement des langues africaines comme vecteurs scientifiques, traduisant notamment des concepts de physique nucléaire en wolof (Gëstu = recherche scientifique, Xalaat = pensée critique). En Casamance, Aline Sitoé Diatta (1920-1944) incarne la résistance morale, l'autonomie agricole autour du riz local et la dignité spirituelle de Cabrousse.",
  },
];

const STARTER_DOCUMENTS: Array<Omit<IndexedDocument, 'chunkCount'>> = [
  {
    id: 'doc_charte_voxart',
    name: 'Note_Production_VoxArt_2026.md',
    folderPath: 'Documents/Studio_RidiaLArt',
    extension: 'md',
    sizeBytes: 1420,
    indexedAt: 1735500000000,
    fullText: `# Note de Production — Passerelle Keman AI & VoxArt Studio

## Objectif éditorial
Studio RidiaLArt-Vision conçoit des récits audio, des voix off documentaires et des capsules vidéo bilingues français/wolof. Chaque script généré dans Keman AI Local doit pouvoir être transmis en un geste vers VoxArt Studio (modules Studio Vocal, Projets et Montage Vidéo).

## Contraintes de formatage pour VoxArt
1. Structurer les scripts avec des indications de souffle et de rythme [Pause 1s], [Intonation posée].
2. Conserver la graphie officielle du wolof pour les termes clés : Jàmm, Teranga, Waxtaan, Liggéey, Xalaat.
3. Éviter tout exotisme artificiel : privilégier la justesse historique, la clarté acoustique et la précision documentaire.

## Livrables du trimestre
- Série audio « Mémoires de Saint-Louis et Rufisque » (6 épisodes de 4 minutes).
- Capsules pédagogiques sur les langues nationales et la création numérique hors-ligne.`,
  },
  {
    id: 'doc_script_dakar_srt',
    name: 'Episode01_Dakar_Matin.srt',
    folderPath: 'Documents/Scripts_Audio',
    extension: 'srt',
    sizeBytes: 980,
    indexedAt: 1735500000000,
    fullText: `1
00:00:02,000 --> 00:00:07,500
À l'aube sur la corniche ouest, les pirogues de Soumbédioune rentrent avant la chaleur.

2
00:00:08,000 --> 00:00:14,200
Nanga def Dakar. Dans les ateliers, le thé du matin ouvre le waxtaan de la journée.

3
00:00:15,000 --> 00:00:22,000
Chaque voix enregistrée ici garde la cadence réelle de la rue, sans artifice ni commentaire superflu.`,
  },
];

export async function initializeDatabaseIfEmpty(): Promise<void> {
  const existingModels = await getAllFromStore<LocalModelInfo>(STORES.MODELS);
  if (existingModels.length === 0) {
    for (const model of DEFAULT_MODELS) {
      await putInStore(STORES.MODELS, model);
    }
  }

  const existingSheets = await getAllFromStore<KnowledgeSheet>(STORES.SHEETS);
  if (existingSheets.length === 0) {
    for (const sheet of BUILTIN_CULTURAL_SHEETS) {
      await putInStore(STORES.SHEETS, sheet);
    }
    // Index cultural sheets in RAG chunks too
    for (const sheet of BUILTIN_CULTURAL_SHEETS) {
      const sheetDoc: IndexedDocument = {
        id: `doc_${sheet.id}`,
        name: `${sheet.title.slice(0, 42).replace(/\s+/g, '_')}.md`,
        folderPath: 'Memoire_Culturelle/RidiaLArt',
        extension: 'md',
        sizeBytes: new Blob([sheet.content]).size,
        fullText: `# ${sheet.title}\nCatégorie : ${sheet.regionOrTheme}\n\n${sheet.content}`,
        chunkCount: 0,
        indexedAt: sheet.importedAt,
        isCulturalSheet: true,
      };
      const chunks = splitIntoChunks(sheetDoc);
      sheetDoc.chunkCount = chunks.length;
      await putInStore(STORES.DOCUMENTS, sheetDoc);
      for (const ch of chunks) {
        await putInStore(STORES.CHUNKS, ch);
      }
    }
  }

  const existingDocs = await getAllFromStore<IndexedDocument>(STORES.DOCUMENTS);
  const hasStarter = existingDocs.some((d) => !d.isCulturalSheet);
  if (!hasStarter && existingDocs.length <= BUILTIN_CULTURAL_SHEETS.length) {
    for (const starter of STARTER_DOCUMENTS) {
      const chunks = splitIntoChunks(starter);
      const doc: IndexedDocument = {
        ...starter,
        chunkCount: chunks.length,
      };
      await putInStore(STORES.DOCUMENTS, doc);
      for (const ch of chunks) {
        await putInStore(STORES.CHUNKS, ch);
      }
    }
  }
}

export async function loadAllDocuments(): Promise<IndexedDocument[]> {
  const docs = await getAllFromStore<IndexedDocument>(STORES.DOCUMENTS);
  return docs.sort((a, b) => b.indexedAt - a.indexedAt);
}

export async function loadAllChunks(): Promise<DocumentChunk[]> {
  return getAllFromStore<DocumentChunk>(STORES.CHUNKS);
}

export async function saveIndexedDocument(doc: IndexedDocument): Promise<DocumentChunk[]> {
  const chunks = splitIntoChunks(doc);
  const finalDoc: IndexedDocument = { ...doc, chunkCount: chunks.length };
  await putInStore(STORES.DOCUMENTS, finalDoc);

  // Remove old chunks for this documentId if replacing
  const allChunks = await loadAllChunks();
  for (const old of allChunks) {
    if (old.documentId === doc.id) {
      await deleteFromStore(STORES.CHUNKS, old.id);
    }
  }
  for (const ch of chunks) {
    await putInStore(STORES.CHUNKS, ch);
  }
  return chunks;
}

export async function removeIndexedDocument(documentId: string): Promise<void> {
  await deleteFromStore(STORES.DOCUMENTS, documentId);
  const allChunks = await loadAllChunks();
  for (const ch of allChunks) {
    if (ch.documentId === documentId) {
      await deleteFromStore(STORES.CHUNKS, ch.id);
    }
  }
}

export async function deduplicateIndexedDocuments(): Promise<number> {
  const docs = await loadAllDocuments();
  const seenKeys = new Set<string>();
  let removedCount = 0;
  for (const doc of docs) {
    const key = `${doc.folderPath}/${doc.name}`.toLowerCase();
    if (seenKeys.has(key)) {
      await removeIndexedDocument(doc.id);
      removedCount++;
    } else {
      seenKeys.add(key);
    }
  }
  return removedCount;
}

export async function loadKnowledgeSheets(): Promise<KnowledgeSheet[]> {
  const sheets = await getAllFromStore<KnowledgeSheet>(STORES.SHEETS);
  return sheets.sort((a, b) => b.importedAt - a.importedAt);
}

export async function saveKnowledgeSheet(sheet: KnowledgeSheet): Promise<void> {
  await putInStore(STORES.SHEETS, sheet);
  const sheetDoc: IndexedDocument = {
    id: `doc_${sheet.id}`,
    name: `${sheet.title.slice(0, 42).replace(/[^\wÀ-ÿ-]+/g, '_')}.md`,
    folderPath: 'Memoire_Culturelle/Importee',
    extension: 'md',
    sizeBytes: new Blob([sheet.content]).size,
    fullText: `# ${sheet.title}\nThème : ${sheet.regionOrTheme}\n\n${sheet.content}`,
    chunkCount: 0,
    indexedAt: sheet.importedAt,
    isCulturalSheet: true,
  };
  await saveIndexedDocument(sheetDoc);
}

export async function deleteKnowledgeSheet(sheetId: string): Promise<void> {
  await deleteFromStore(STORES.SHEETS, sheetId);
  await removeIndexedDocument(`doc_${sheetId}`);
}

export async function loadConversations(): Promise<Conversation[]> {
  const list = await getAllFromStore<Conversation>(STORES.CONVERSATIONS);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveConversation(conversation: Conversation): Promise<void> {
  await putInStore(STORES.CONVERSATIONS, conversation);
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await deleteFromStore(STORES.CONVERSATIONS, conversationId);
}

export async function loadModels(): Promise<LocalModelInfo[]> {
  return getAllFromStore<LocalModelInfo>(STORES.MODELS);
}

export async function saveModel(model: LocalModelInfo): Promise<void> {
  await putInStore(STORES.MODELS, model);
}

export async function loadSavedFiles(): Promise<SavedLocalFile[]> {
  const files = await getAllFromStore<SavedLocalFile>(STORES.SAVED_FILES);
  return files.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveLocalOutputFile(file: SavedLocalFile): Promise<void> {
  await putInStore(STORES.SAVED_FILES, file);
}

export async function deleteSavedOutputFile(id: string): Promise<void> {
  await deleteFromStore(STORES.SAVED_FILES, id);
}
