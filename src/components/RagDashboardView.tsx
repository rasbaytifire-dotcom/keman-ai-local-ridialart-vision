import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Database,
  Download,
  FileText,
  FolderPlus,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Cloud,
  X,
} from 'lucide-react';
import type {
  DocumentChunk,
  IndexedDocument,
  KnowledgeSheet,
  SavedLocalFile,
} from '../types/keman';

interface RagDashboardViewProps {
  documents: IndexedDocument[];
  chunks: DocumentChunk[];
  sheets: KnowledgeSheet[];
  savedFiles: SavedLocalFile[];
  isIndexing: boolean;
  statusBanner: string | null;
  onIndexFiles: (files: FileList | File[]) => Promise<void>;
  onImportCulturalSheets: (files: FileList | File[]) => Promise<void>;
  onReindexAll: () => Promise<void>;
  onReindexSingle: (docId: string) => Promise<void>;
  onDeduplicate: () => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onDeleteSheet: (sheetId: string) => Promise<void>;
  onClearAllIndex: () => Promise<void>;
  onDeleteSavedFile: (id: string) => Promise<void>;
}

type RagFilterTab = 'all' | 'documents' | 'sheets' | 'saved';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const RagDashboardView: React.FC<RagDashboardViewProps> = ({
  documents,
  chunks,
  sheets,
  savedFiles,
  isIndexing,
  statusBanner,
  onIndexFiles,
  onImportCulturalSheets,
  onReindexAll,
  onReindexSingle,
  onDeduplicate,
  onDeleteDocument,
  onDeleteSheet,
  onClearAllIndex,
  onDeleteSavedFile,
}) => {
  const [activeFilter, setActiveFilter] = useState<RagFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  const duplicateCount = useMemo(() => {
    const seen = new Set<string>();
    let dupes = 0;
    for (const doc of documents) {
      const key = `${doc.folderPath}/${doc.name}`.toLowerCase();
      if (seen.has(key)) dupes++;
      else seen.add(key);
    }
    return dupes;
  }, [documents]);

  // Calcul réaliste de la taille totale persistée dans la base locale (équivalent Room/SQLite)
  const roomDbBytes = useMemo(() => {
    const docsBytes = documents.reduce(
      (acc, d) => acc + new Blob([d.fullText]).size + 256,
      0
    );
    const chunksBytes = chunks.reduce(
      (acc, c) =>
        acc + new Blob([c.text]).size + Object.keys(c.termFreq).length * 14 + 128,
      0
    );
    return docsBytes + chunksBytes;
  }, [documents, chunks]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (activeFilter === 'documents' && doc.isCulturalSheet) return false;
      if (activeFilter === 'sheets' && !doc.isCulturalSheet) return false;
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        doc.folderPath.toLowerCase().includes(q) ||
        doc.extension.toLowerCase().includes(q)
      );
    });
  }, [documents, activeFilter, searchQuery]);

  const inspectedDoc = useMemo(
    () => documents.find((d) => d.id === inspectedDocId) ?? null,
    [documents, inspectedDocId]
  );

  const inspectedChunks = useMemo(
    () =>
      chunks
        .filter((c) => c.documentId === inspectedDocId)
        .sort((a, b) => a.chunkIndex - b.chunkIndex),
    [chunks, inspectedDocId]
  );

  const handleDownloadSavedFile = (file: SavedLocalFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-6">
      {/* Hidden inputs for real local file/folder/sheet selection */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".txt,.md,.srt,.vtt,.json,.csv,.lrc,.pdf,.docx"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onIndexFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onIndexFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={sheetInputRef}
        type="file"
        multiple
        accept=".json,.md"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onImportCulturalSheets(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* En-tête du tableau de bord RAG */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#CDD6F4]">
            Tableau de bord RAG Local
          </h2>
          <p className="mt-1 text-sm text-[#A6ADC8]">
            Indexation persistante bilingue français/wolof sans internet (.txt, .md, .srt, .vtt, .json, .csv, .lrc, .pdf, .docx).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isIndexing}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] px-4 py-2 text-sm font-semibold text-[#11111B] hover:bg-[#FBBF24] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Indexer fichiers
          </button>
          <button
            type="button"
            disabled={isIndexing}
            onClick={() => folderInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#313244] bg-[#1E1E2E] px-3.5 py-2 text-sm font-medium text-[#CDD6F4] hover:border-[#89B4FA] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4 text-[#89B4FA]" />
            Explorer dossier
          </button>
          <button
            type="button"
            disabled={isIndexing}
            onClick={() => sheetInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#313244] bg-[#1E1E2E] px-3.5 py-2 text-sm font-medium text-[#CDD6F4] hover:border-[#F59E0B] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <BookOpen className="h-4 w-4 text-[#F59E0B]" />
            Fiche culturelle
          </button>
        </div>
      </div>

      {/* Statistiques Room / Base Locale */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Fichiers indexés</span>
            <FileText className="h-4 w-4 text-[#89B4FA]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#CDD6F4] tabular-nums">
            {documents.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Chunks vectoriels</span>
            <Layers className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#CDD6F4] tabular-nums">
            {chunks.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Taille base locale (Room)</span>
            <Database className="h-4 w-4 text-[#89B4FA]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#CDD6F4] tabular-nums">
            {formatBytes(roomDbBytes)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Fiches culturelles</span>
            <BookOpen className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#CDD6F4] tabular-nums">
            {sheets.length}
          </p>
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-xl border border-[#89B4FA]/30 bg-[#89B4FA]/10 px-4 py-3 text-sm text-[#CDD6F4]">
          {statusBanner}
        </div>
      )}

      {/* Contrôles de maintenance de l'index + filtrage */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#181825] p-1 border border-[#313244]">
          {(
            [
              { id: 'all', label: `Tout (${documents.length})` },
              {
                id: 'documents',
                label: `Fichiers (${documents.filter((d) => !d.isCulturalSheet).length})`,
              },
              { id: 'sheets', label: `Culturel (${sheets.length})` },
              { id: 'saved', label: `Enregistrés (${savedFiles.length})` },
            ] as Array<{ id: RagFilterTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeFilter === tab.id
                  ? 'bg-[#1E1E2E] text-[#F59E0B] border border-[#313244]'
                  : 'text-[#A6ADC8] hover:text-[#CDD6F4]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A6ADC8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer par nom, dossier ou format..."
              className="w-full min-h-[42px] rounded-xl border border-[#313244] bg-[#1E1E2E] pl-9 pr-3 text-sm text-[#CDD6F4] placeholder:text-[#6C7086] focus:border-[#89B4FA] focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={isIndexing || documents.length === 0}
            onClick={() => void onReindexAll()}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[#313244] bg-[#1E1E2E] px-3.5 py-2 text-xs font-medium text-[#CDD6F4] hover:border-[#89B4FA] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#89B4FA] ${isIndexing ? 'animate-spin' : ''}`} />
            Mettre à jour l’index
          </button>

          <button
            type="button"
            disabled={isIndexing || documents.length === 0}
            onClick={() => void onDeduplicate()}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[#313244] bg-[#1E1E2E] px-3.5 py-2 text-xs font-medium text-[#CDD6F4] hover:border-[#F59E0B] disabled:opacity-40 transition-colors whitespace-nowrap"
            title="Vérifier et éliminer les documents en doublon"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#F59E0B]" />
            {duplicateCount > 0 ? `Purger ${duplicateCount} doublon${duplicateCount > 1 ? 's' : ''}` : 'Vérifier redondances'}
          </button>

          {!confirmClear ? (
            <button
              type="button"
              disabled={isIndexing || documents.length === 0}
              onClick={() => setConfirmClear(true)}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[#313244] bg-[#1E1E2E] px-3.5 py-2 text-xs font-medium text-[#F38BA8] hover:border-[#F38BA8]/60 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Effacer l’index
            </button>
          ) : (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#F38BA8]/50 bg-[#F38BA8]/10 px-2.5 py-1">
              <span className="text-xs text-[#F38BA8]">Confirmer ?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  void onClearAllIndex();
                }}
                className="rounded-lg bg-[#F38BA8] px-2.5 py-1 text-xs font-semibold text-[#11111B]"
              >
                Oui, vider
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg px-2 py-1 text-xs text-[#CDD6F4]"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Liste principale selon l'onglet actif */}
      {activeFilter === 'saved' ? (
        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] overflow-hidden">
          {savedFiles.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[#CDD6F4]">
                Aucun fichier enregistré via commande vocale ou textuelle.
              </p>
              <p className="mt-1 text-xs text-[#A6ADC8]">
                Dans le chat, essayez : « sauvegarde ce texte dans Documents/MesEcrits sous le nom note_teranga.md »
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#313244]">
              {savedFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#252637]/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#CDD6F4] truncate">
                      {file.fileName}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#A6ADC8] truncate">
                      {file.folderPath} · {new Date(file.createdAt).toLocaleString('fr-FR')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadSavedFile(file)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#313244] bg-[#11111B] px-3 py-1.5 text-xs font-medium text-[#89B4FA] hover:border-[#89B4FA]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Télécharger
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSavedFile(file.id)}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#A6ADC8] hover:text-[#F38BA8]"
                      aria-label={`Supprimer ${file.fileName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] overflow-hidden">
          {filteredDocuments.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-[#CDD6F4]">
                Aucun document indexé ne correspond à ce filtre.
              </p>
              <p className="mt-1 text-xs text-[#A6ADC8]">
                Importez vos fichiers locaux (.pdf, .docx, .txt, .md, .srt, .vtt, .json, .csv, .lrc) ou un dossier complet.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#313244]">
              {filteredDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#252637]/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#CDD6F4] truncate">
                        {doc.name}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A6ADC8] tabular-nums">
                      <span className="font-mono text-[#89B4FA]">{doc.folderPath}</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.extension.toUpperCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.chunkCount} chunk{doc.chunkCount > 1 ? 's' : ''}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(doc.sizeBytes)}</span>
                      {doc.isCulturalSheet && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#F59E0B]">Mémoire culturelle</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setInspectedDocId(doc.id)}
                      className="min-h-[40px] rounded-lg border border-[#313244] bg-[#11111B] px-3 py-1.5 text-xs font-medium text-[#CDD6F4] hover:border-[#89B4FA] transition-colors whitespace-nowrap"
                    >
                      Inspecter
                    </button>
                    <button
                      type="button"
                      disabled={isIndexing}
                      onClick={() => void onReindexSingle(doc.id)}
                      title="Réindexer ce document"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#313244] bg-[#11111B] text-[#89B4FA] hover:border-[#89B4FA] disabled:opacity-40"
                      aria-label={`Réindexer ${doc.name}`}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (doc.isCulturalSheet && doc.id.startsWith('doc_')) {
                          void onDeleteSheet(doc.id.replace(/^doc_/, ''));
                        } else {
                          void onDeleteDocument(doc.id);
                        }
                      }}
                      title="Retirer de l'index local"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#313244] bg-[#11111B] text-[#A6ADC8] hover:text-[#F38BA8] hover:border-[#F38BA8]/50"
                      aria-label={`Supprimer ${doc.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inspecteur de chunks du document sélectionné */}
      {inspectedDoc && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Chunks de ${inspectedDoc.name}`}
        >
          <div className="w-full sm:max-w-2xl max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#313244] bg-[#1E1E2E] shadow-2xl">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#313244]">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#CDD6F4] truncate">
                  {inspectedDoc.name}
                </h3>
                <p className="font-mono text-xs text-[#A6ADC8] truncate">
                  {inspectedDoc.folderPath} · {inspectedChunks.length} segments indexés
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedDocId(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#A6ADC8] hover:text-[#CDD6F4]"
                aria-label="Fermer l'inspecteur"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-3">
              {inspectedChunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="rounded-xl border border-[#313244] bg-[#11111B] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs text-[#89B4FA] font-mono tabular-nums">
                    <span>Chunk #{chunk.chunkIndex + 1}</span>
                    <span>{chunk.tokenCount} jetons bilingues</span>
                  </div>
                  <p className="text-sm leading-relaxed text-[#CDD6F4] whitespace-pre-wrap">
                    {chunk.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
