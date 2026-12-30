export type AppTab = 'chat' | 'rag' | 'models' | 'android';

export type SupportedExtension =
  | 'txt'
  | 'md'
  | 'srt'
  | 'vtt'
  | 'json'
  | 'csv'
  | 'lrc'
  | 'pdf'
  | 'docx';

export interface IndexedDocument {
  id: string;
  name: string;
  folderPath: string;
  extension: SupportedExtension;
  sizeBytes: number;
  fullText: string;
  chunkCount: number;
  indexedAt: number;
  isCulturalSheet?: boolean;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentName: string;
  folderPath: string;
  chunkIndex: number;
  text: string;
  termFreq: Record<string, number>;
  tokenCount: number;
}

export interface KnowledgeSheet {
  id: string;
  title: string;
  regionOrTheme: string;
  language: 'fr' | 'wo' | 'fr/wo';
  content: string;
  sourceFormat: 'json' | 'md' | 'builtin';
  importedAt: number;
}

export interface SourceCitation {
  documentId: string;
  documentName: string;
  folderPath: string;
  chunkIndex: number;
  score: number;
  excerpt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  citations?: SourceCitation[];
  commandAction?: {
    type: 'report' | 'save' | 'rag_qa' | 'creative' | 'general';
    label: string;
    savedFilePath?: string;
  };
  isStreaming?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface LocalModelInfo {
  id: string;
  name: string;
  family: 'Gemma 2B' | 'Gemma 3n' | 'Custom';
  format: '.task' | '.bin';
  sizeMb: number;
  minRamGb: number;
  quantization: string;
  status: 'ready' | 'available' | 'downloading' | 'imported';
  downloadProgress: number;
  localPath: string;
  description: string;
}

export interface SavedLocalFile {
  id: string;
  fileName: string;
  folderPath: string;
  content: string;
  createdAt: number;
}
