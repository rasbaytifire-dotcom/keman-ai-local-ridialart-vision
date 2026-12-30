import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Code2,
  Cpu,
  Database,
  Image as ImageIcon,
  MessageSquarePlus,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppTab,
  ChatMessage,
  Conversation,
  DocumentChunk,
  IndexedDocument,
  KnowledgeSheet,
  LocalModelInfo,
  SavedLocalFile,
} from './types/keman';
import {
  deleteConversation,
  deleteKnowledgeSheet,
  deleteSavedOutputFile,
  initializeDatabaseIfEmpty,
  loadAllChunks,
  loadAllDocuments,
  loadConversations,
  loadKnowledgeSheets,
  loadModels,
  loadSavedFiles,
  removeIndexedDocument,
  saveConversation,
  saveIndexedDocument,
  saveKnowledgeSheet,
  saveLocalOutputFile,
  saveModel,
} from './services/storage';
import { extractTextFromFile, parseCulturalSheetsFile } from './services/fileExtractor';
import { generateOfflineResponse } from './services/kemanEngine';
import {
  DEFAULT_APPEARANCE,
  loadAppearanceSettings,
  saveAppearanceSettings,
  type AppearanceSettings,
} from './services/appearance';
import { ChatView } from './components/ChatView';
import { RagDashboardView } from './components/RagDashboardView';
import { ModelManagerView } from './components/ModelManagerView';
import { AndroidCodeView } from './components/AndroidCodeView';
import { AppearanceSheet } from './components/AppearanceSheet';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('chat');
  const [isReady, setIsReady] = useState(false);

  const [documents, setDocuments] = useState<IndexedDocument[]>([]);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [sheets, setSheets] = useState<KnowledgeSheet[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [models, setModels] = useState<LocalModelInfo[]>([]);
  const [activeModelId, setActiveModelId] = useState<string>('gemma-3n-e2b-it-int4');
  const [savedFiles, setSavedFiles] = useState<SavedLocalFile[]>([]);

  const [appearance, setAppearance] = useState<AppearanceSettings>(DEFAULT_APPEARANCE);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [showAppearanceSheet, setShowAppearanceSheet] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [ragStatusBanner, setRagStatusBanner] = useState<string | null>(null);

  const reloadAllData = useCallback(async () => {
    const [docs, chks, shts, convs, mdls, svd, appSettings] = await Promise.all([
      loadAllDocuments(),
      loadAllChunks(),
      loadKnowledgeSheets(),
      loadConversations(),
      loadModels(),
      loadSavedFiles(),
      loadAppearanceSettings(),
    ]);
    setDocuments(docs);
    setChunks(chks);
    setSheets(shts);
    setConversations(convs);
    setModels(mdls);
    setSavedFiles(svd);
    setAppearance(appSettings);

    setActiveConversationId((prev) => {
      if (prev && convs.some((c) => c.id === prev)) return prev;
      return convs[0]?.id ?? null;
    });
    const readyModel = mdls.find((m) => m.status === 'ready' || m.status === 'imported');
    if (readyModel) {
      setActiveModelId((prev) =>
        mdls.some((m) => m.id === prev) ? prev : readyModel.id
      );
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await initializeDatabaseIfEmpty();
      await reloadAllData();
      setIsReady(true);
    })();
  }, [reloadAllData]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const activeModel = useMemo(
    () => models.find((m) => m.id === activeModelId) ?? models[0],
    [models, activeModelId]
  );

  const handleAppearanceChange = (next: AppearanceSettings) => {
    setAppearance(next);
    void saveAppearanceSettings(next);
  };

  const handleNewConversation = () => {
    setActiveConversationId(null);
    setActiveTab('chat');
    setShowDrawer(false);
  };

  const handleDeleteConversation = async (id: string) => {
    await deleteConversation(id);
    const updated = conversations.filter((c) => c.id !== id);
    setConversations(updated);
    if (activeConversationId === id) {
      setActiveConversationId(updated[0]?.id ?? null);
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!activeModel) return;
    setIsGenerating(true);

    const now = Date.now();
    const userMsg: ChatMessage = {
      id: `msg_u_${now}`,
      role: 'user',
      content: text,
      timestamp: now,
    };

    const assistantMsgId = `msg_a_${now + 1}`;
    const streamingPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: now + 1,
      isStreaming: true,
    };

    let targetConv: Conversation;
    if (activeConversation) {
      targetConv = {
        ...activeConversation,
        updatedAt: now,
        messages: [...activeConversation.messages, userMsg, streamingPlaceholder],
      };
    } else {
      targetConv = {
        id: `conv_${now}`,
        title: text.slice(0, 48) + (text.length > 48 ? '…' : ''),
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, streamingPlaceholder],
      };
    }

    setActiveConversationId(targetConv.id);
    setConversations((prev) => {
      const others = prev.filter((c) => c.id !== targetConv.id);
      return [targetConv, ...others];
    });

    const historyBefore = activeConversation?.messages ?? [];

    try {
      const result = await generateOfflineResponse({
        prompt: text,
        history: historyBefore,
        documents,
        chunks,
        sheets,
        activeModel,
        onStreamToken: (partial) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetConv.id
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: partial } : m
                    ),
                  }
                : c
            )
          );
        },
      });

      if (result.fileToSave) {
        await saveLocalOutputFile(result.fileToSave);
        setSavedFiles(await loadSavedFiles());
      }

      const finalAssistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: result.content,
        timestamp: Date.now(),
        citations: result.citations,
        commandAction: result.commandAction,
        isStreaming: false,
      };

      const completedConv: Conversation = {
        ...targetConv,
        updatedAt: Date.now(),
        messages: targetConv.messages.map((m) =>
          m.id === assistantMsgId ? finalAssistantMsg : m
        ),
      };

      await saveConversation(completedConv);
      setConversations((prev) =>
        prev.map((c) => (c.id === completedConv.id ? completedConv : c))
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleIndexFiles = async (fileList: FileList | File[]) => {
    setIsIndexing(true);
    setRagStatusBanner(null);
    const files = Array.from(fileList);
    let indexedCount = 0;
    let skippedCount = 0;

    try {
      for (const file of files) {
        try {
          const { text, extension } = await extractTextFromFile(file);
          if (!text.trim()) {
            skippedCount++;
            continue;
          }
          const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
          const folderPath =
            relPath && relPath.includes('/')
              ? relPath.split('/').slice(0, -1).join('/')
              : 'Documents/Importes';

          const doc: IndexedDocument = {
            id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            folderPath,
            extension,
            sizeBytes: file.size,
            fullText: text,
            chunkCount: 0,
            indexedAt: Date.now(),
          };
          await saveIndexedDocument(doc);
          indexedCount++;
        } catch {
          skippedCount++;
        }
      }

      await reloadAllData();
      setRagStatusBanner(
        `${indexedCount} fichier${indexedCount > 1 ? 's' : ''} indexé${indexedCount > 1 ? 's' : ''} dans la base locale${
          skippedCount > 0 ? ` (${skippedCount} ignoré${skippedCount > 1 ? 's' : ''})` : ''
        }.`
      );
    } finally {
      setIsIndexing(false);
    }
  };

  const handleImportCulturalSheets = async (fileList: FileList | File[]) => {
    setIsIndexing(true);
    let importedCount = 0;
    try {
      for (const file of Array.from(fileList)) {
        const parsedSheets = await parseCulturalSheetsFile(file);
        for (const sheet of parsedSheets) {
          await saveKnowledgeSheet(sheet);
          importedCount++;
        }
      }
      await reloadAllData();
      setRagStatusBanner(
        `${importedCount} fiche${importedCount > 1 ? 's' : ''} culturelle${importedCount > 1 ? 's' : ''} ajoutée${importedCount > 1 ? 's' : ''} à la mémoire RAG permanente.`
      );
    } catch (err) {
      setRagStatusBanner(
        err instanceof Error ? err.message : 'Erreur lors de l’import de la fiche culturelle.'
      );
    } finally {
      setIsIndexing(false);
    }
  };

  const handleReindexAll = async () => {
    setIsIndexing(true);
    try {
      for (const doc of documents) {
        await saveIndexedDocument({ ...doc, indexedAt: Date.now() });
      }
      await reloadAllData();
      setRagStatusBanner(
        `Réindexation complète terminée (${documents.length} fichiers recalculés).`
      );
    } finally {
      setIsIndexing(false);
    }
  };

  const handleReindexSingle = async (docId: string) => {
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;
    setIsIndexing(true);
    try {
      await saveIndexedDocument({ ...doc, indexedAt: Date.now() });
      await reloadAllData();
      setRagStatusBanner(`Document « ${doc.name} » mis à jour dans l’index local.`);
    } finally {
      setIsIndexing(false);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    await removeIndexedDocument(docId);
    await reloadAllData();
  };

  const handleDeleteSheet = async (sheetId: string) => {
    await deleteKnowledgeSheet(sheetId);
    await reloadAllData();
  };

  const handleClearAllIndex = async () => {
    setIsIndexing(true);
    try {
      for (const doc of documents) {
        if (doc.isCulturalSheet && doc.id.startsWith('doc_')) {
          await deleteKnowledgeSheet(doc.id.replace(/^doc_/, ''));
        } else {
          await removeIndexedDocument(doc.id);
        }
      }
      await reloadAllData();
      setRagStatusBanner('Indexation locale effacée à la demande.');
    } finally {
      setIsIndexing(false);
    }
  };

  const handleDeleteSavedFile = async (id: string) => {
    await deleteSavedOutputFile(id);
    setSavedFiles(await loadSavedFiles());
  };

  const handleDownloadModel = (modelId: string) => {
    const target = models.find((m) => m.id === modelId);
    if (!target) return;

    let progress = 0;
    const interval = setInterval(() => {
      progress = Math.min(100, progress + 12);
      setModels((prev) =>
        prev.map((m) =>
          m.id === modelId
            ? {
                ...m,
                status: progress >= 100 ? 'ready' : 'downloading',
                downloadProgress: progress,
              }
            : m
        )
      );
      if (progress >= 100) {
        clearInterval(interval);
        const updatedModel: LocalModelInfo = {
          ...target,
          status: 'ready',
          downloadProgress: 100,
        };
        void saveModel(updatedModel).then(() => {
          setActiveModelId(modelId);
        });
      }
    }, 180);
  };

  const handleImportLocalModelFile = async (file: File) => {
    const ext = file.name.toLowerCase().endsWith('.bin') ? '.bin' : '.task';
    const imported: LocalModelInfo = {
      id: `custom_${Date.now()}`,
      name: file.name.replace(/\.(task|bin)$/i, ''),
      family: 'Custom',
      format: ext,
      sizeMb: Math.max(1, Math.round(file.size / (1024 * 1024))),
      minRamGb: 4,
      quantization: 'Local utilisateur',
      status: 'imported',
      downloadProgress: 100,
      localPath: `/storage/emulated/0/Download/${file.name}`,
      description: 'Modèle local sélectionné manuellement depuis le stockage de l’appareil.',
    };
    await saveModel(imported);
    setModels(await loadModels());
    setActiveModelId(imported.id);
  };

  const glassHeaderStyle: React.CSSProperties = {
    backgroundColor: `rgba(17, 17, 27, ${Math.min(0.85, appearance.glassOpacity * 0.75)})`,
    backdropFilter: `blur(${appearance.glassBlurPx}px)`,
    WebkitBackdropFilter: `blur(${appearance.glassBlurPx}px)`,
  };

  if (!isReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090910] text-[#CDD6F4]">
        <p className="text-sm text-[#A6ADC8]">Initialisation de Keman AI…</p>
      </div>
    );
  }

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-[#08080F] text-[#CDD6F4]">
      {/* Arrière-plan personnalisable depuis la galerie */}
      {appearance.backgroundImageDataUrl ? (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <img
            src={appearance.backgroundImageDataUrl}
            alt="Fond personnalisé"
            className="h-full w-full object-cover transition-transform duration-300"
            style={{
              filter:
                appearance.bgImageBlurPx > 0
                  ? `blur(${appearance.bgImageBlurPx}px)`
                  : undefined,
              transform: appearance.bgImageBlurPx > 0 ? 'scale(1.04)' : undefined,
            }}
          />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: `rgba(8, 8, 16, ${appearance.backdropScrim})` }}
          />
        </div>
      ) : (
        <div
          className="pointer-events-none fixed inset-0 z-0"
          style={{
            background:
              'radial-gradient(ellipse 90% 48% at 50% 100%, rgba(28, 46, 110, 0.42), rgba(8, 8, 15, 0.98) 72%)',
          }}
        />
      )}

      {/* Top Bar minimaliste style Gemini : Menu (=) + Chevon déroulant (v) à gauche · Nouveau chat & Logo à droite */}
      <header
        className="relative z-30 flex h-14 shrink-0 items-center justify-between px-3 sm:px-5"
        style={activeTab === 'chat' ? undefined : glassHeaderStyle}
      >
        <div className="flex items-center gap-1">
          {activeTab !== 'chat' ? (
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-full px-3 text-sm font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
              <span>Retour au chat</span>
            </button>
          ) : (
            <>
              {/* Icône menu 2 traits style Gemini */}
              <button
                type="button"
                onClick={() => setShowDrawer(true)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#CDD6F4] hover:bg-white/10 transition-colors"
                aria-label="Ouvrir le menu et l'historique"
              >
                <span className="flex flex-col gap-1.5 w-4.5">
                  <span className="block h-[1.75px] w-full rounded-full bg-current" />
                  <span className="block h-[1.75px] w-full rounded-full bg-current" />
                </span>
              </button>

              {/* Icône déroulante style Gemini */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowModelDropdown((v) => !v)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
                  aria-expanded={showModelDropdown}
                  aria-label="Sélectionner le modèle ou les outils"
                >
                  <span className="hidden sm:inline">Keman AI</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#A6ADC8] transition-transform ${
                      showModelDropdown ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showModelDropdown && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setShowModelDropdown(false)}
                    />
                    <div
                      className="absolute left-0 top-12 z-50 w-72 rounded-2xl border border-white/15 p-2 shadow-2xl"
                      style={{
                        backgroundColor: `rgba(22, 22, 36, ${Math.max(0.8, appearance.glassOpacity)})`,
                        backdropFilter: `blur(${Math.max(18, appearance.glassBlurPx)}px)`,
                        WebkitBackdropFilter: `blur(${Math.max(18, appearance.glassBlurPx)}px)`,
                      }}
                    >
                      <p className="px-3 py-1.5 text-[11px] font-medium text-[#A6ADC8]">
                        Modèle local hors-ligne
                      </p>
                      {models.map((m) => {
                        const ready = m.status === 'ready' || m.status === 'imported';
                        const isSelected = m.id === activeModelId;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              if (ready) {
                                setActiveModelId(m.id);
                              } else {
                                setActiveTab('models');
                              }
                              setShowModelDropdown(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs hover:bg-white/10 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-[#CDD6F4] truncate">{m.name}</p>
                              <p className="text-[11px] text-[#A6ADC8]">
                                {ready ? `${m.format} · Prêt` : 'Configurer dans Modèles'}
                              </p>
                            </div>
                            {isSelected && <Check className="h-4 w-4 text-[#F59E0B] shrink-0" />}
                          </button>
                        );
                      })}

                      <div className="my-1.5 border-t border-white/10" />

                      <button
                        type="button"
                        onClick={() => {
                          setShowModelDropdown(false);
                          setShowAppearanceSheet(true);
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#CDD6F4] hover:bg-white/10"
                      >
                        <ImageIcon className="h-4 w-4 text-[#F59E0B]" />
                        <span>Fond d’écran & Effet verre</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowModelDropdown(false);
                          setActiveTab('rag');
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#CDD6F4] hover:bg-white/10"
                      >
                        <Database className="h-4 w-4 text-[#89B4FA]" />
                        <span>Tableau de bord RAG ({documents.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowModelDropdown(false);
                          setActiveTab('models');
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#CDD6F4] hover:bg-white/10"
                      >
                        <Cpu className="h-4 w-4 text-[#89B4FA]" />
                        <span>Gérer les modèles (.task / .bin)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowModelDropdown(false);
                          setActiveTab('android');
                        }}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#CDD6F4] hover:bg-white/10"
                      >
                        <Code2 className="h-4 w-4 text-[#F59E0B]" />
                        <span>Code Android Kotlin (.zip)</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* Actions droites : Nouveau chat + Logo circulaire Keman AI (ouvre le réglage fond/verre) */}
        <div className="flex items-center gap-1.5">
          {activeTab === 'chat' && (
            <button
              type="button"
              onClick={handleNewConversation}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#CDD6F4] hover:bg-white/10 transition-colors"
              title="Nouvelle discussion"
              aria-label="Nouvelle discussion"
            >
              <SquarePen className="h-4.5 w-4.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAppearanceSheet(true)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-white/10 transition-colors"
            title="Personnaliser le fond d'écran et l'effet verre"
            aria-label="Personnaliser le fond d'écran et l'effet verre"
          >
            <img
              src="/assets/aistudio/image_bef51855_7d1a5054.jpg"
              alt="Logo Keman AI"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full object-cover border border-[#F59E0B]/50"
            />
          </button>
        </div>
      </header>

      {/* Vue active */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto flex flex-col">
        {activeTab === 'chat' && (
          <ChatView
            activeConversation={activeConversation}
            activeModel={activeModel}
            appearance={appearance}
            isGenerating={isGenerating}
            onSendMessage={handleSendMessage}
            onQuickAttachFiles={handleIndexFiles}
          />
        )}

        {activeTab === 'rag' && (
          <div
            className="flex-1 overflow-y-auto"
            style={{
              backgroundColor: `rgba(17, 17, 27, ${Math.max(0.72, appearance.glassOpacity)})`,
              backdropFilter: `blur(${appearance.glassBlurPx}px)`,
              WebkitBackdropFilter: `blur(${appearance.glassBlurPx}px)`,
            }}
          >
            <RagDashboardView
              documents={documents}
              chunks={chunks}
              sheets={sheets}
              savedFiles={savedFiles}
              isIndexing={isIndexing}
              statusBanner={ragStatusBanner}
              onIndexFiles={handleIndexFiles}
              onImportCulturalSheets={handleImportCulturalSheets}
              onReindexAll={handleReindexAll}
              onReindexSingle={handleReindexSingle}
              onDeleteDocument={handleDeleteDocument}
              onDeleteSheet={handleDeleteSheet}
              onClearAllIndex={handleClearAllIndex}
              onDeleteSavedFile={handleDeleteSavedFile}
            />
          </div>
        )}

        {activeTab === 'models' && (
          <div
            className="flex-1 overflow-y-auto"
            style={{
              backgroundColor: `rgba(17, 17, 27, ${Math.max(0.72, appearance.glassOpacity)})`,
              backdropFilter: `blur(${appearance.glassBlurPx}px)`,
              WebkitBackdropFilter: `blur(${appearance.glassBlurPx}px)`,
            }}
          >
            <ModelManagerView
              models={models}
              activeModelId={activeModelId}
              onSelectActiveModel={setActiveModelId}
              onDownloadModel={handleDownloadModel}
              onImportLocalModelFile={handleImportLocalModelFile}
            />
          </div>
        )}

        {activeTab === 'android' && (
          <div
            className="flex-1 overflow-y-auto"
            style={{
              backgroundColor: `rgba(17, 17, 27, ${Math.max(0.72, appearance.glassOpacity)})`,
              backdropFilter: `blur(${appearance.glassBlurPx}px)`,
              WebkitBackdropFilter: `blur(${appearance.glassBlurPx}px)`,
            }}
          >
            <AndroidCodeView />
          </div>
        )}
      </main>

      {/* Tiroir latéral épuré (Historique + Outils + Fond d'écran) */}
      {showDrawer && (
        <div className="fixed inset-0 z-50 flex bg-black/55">
          <aside
            className="flex h-full w-80 max-w-[85vw] flex-col border-r border-white/15 shadow-2xl"
            style={{
              backgroundColor: `rgba(20, 20, 34, ${Math.max(0.78, appearance.glassOpacity)})`,
              backdropFilter: `blur(${Math.max(20, appearance.glassBlurPx)}px)`,
              WebkitBackdropFilter: `blur(${Math.max(20, appearance.glassBlurPx)}px)`,
            }}
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/image_bef51855_7d1a5054.jpg"
                  alt="Keman AI"
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full object-cover border border-[#F59E0B]/40"
                />
                <span className="text-sm font-semibold text-[#CDD6F4]">
                  Keman AI Local
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowDrawer(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#A6ADC8] hover:bg-white/10"
                aria-label="Fermer le menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3 space-y-1.5 border-b border-white/10">
              <button
                type="button"
                onClick={handleNewConversation}
                className="w-full min-h-[42px] flex items-center gap-2.5 rounded-2xl bg-[#F59E0B] px-3.5 text-xs font-semibold text-[#11111B] hover:bg-[#FBBF24] transition-colors"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Nouvelle discussion
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowDrawer(false);
                  setShowAppearanceSheet(true);
                }}
                className="w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
              >
                <Sparkles className="h-4 w-4 text-[#F59E0B]" />
                Fond d’écran & Effet verre
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('rag');
                  setShowDrawer(false);
                }}
                className="w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
              >
                <Database className="h-4 w-4 text-[#89B4FA]" />
                Tableau de bord RAG ({documents.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('models');
                  setShowDrawer(false);
                }}
                className="w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
              >
                <Cpu className="h-4 w-4 text-[#89B4FA]" />
                Modèles MediaPipe (.task / .bin)
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('android');
                  setShowDrawer(false);
                }}
                className="w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
              >
                <Code2 className="h-4 w-4 text-[#F59E0B]" />
                Code source Android (.zip)
              </button>
            </div>

            <div className="px-4 pt-3 pb-1.5 text-[11px] font-medium text-[#A6ADC8]">
              Discussions récentes ({conversations.length})
            </div>

            <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
              {conversations.length === 0 ? (
                <p className="px-3 py-4 text-xs text-[#6C7086]">
                  Aucune discussion enregistrée.
                </p>
              ) : (
                conversations.map((conv) => {
                  const isSelected = conv.id === activeConversation?.id && activeTab === 'chat';
                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 transition-colors ${
                        isSelected ? 'bg-white/12 text-[#F8FAFC]' : 'text-[#A6ADC8] hover:bg-white/8'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveConversationId(conv.id);
                          setActiveTab('chat');
                          setShowDrawer(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-xs font-medium truncate">{conv.title}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteConversation(conv.id)}
                        className="p-1 rounded-lg text-[#6C7086] hover:text-[#F38BA8]"
                        aria-label={`Supprimer ${conv.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
          <div className="flex-1" onClick={() => setShowDrawer(false)} />
        </div>
      )}

      {showAppearanceSheet && (
        <AppearanceSheet
          settings={appearance}
          onChange={handleAppearanceChange}
          onClose={() => setShowAppearanceSheet(false)}
        />
      )}
    </div>
  );
}
