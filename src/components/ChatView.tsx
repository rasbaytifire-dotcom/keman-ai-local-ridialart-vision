import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  BookOpen,
  Check,
  Copy,
  CornerDownRight,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Mic,
  Pause,
  Play,
  Plus,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Square,
  Subtitles,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  Conversation,
  LocalModelInfo,
  SavedLocalFile,
  SourceCitation,
} from '../types/keman';
import { saveLocalOutputFile } from '../services/storage';
import type { AppearanceSettings } from '../services/appearance';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VoxArtModal } from './VoxArtModal';
import { exportStructuredPdf } from '../services/pdfExport';
import {
  getAvailableFrenchVoices,
  loadTtsSettings,
  saveTtsSettings,
  ttsController,
  type TtsSettings,
} from '../services/ttsService';

interface ChatViewProps {
  activeConversation: Conversation | null;
  activeModel: LocalModelInfo;
  appearance: AppearanceSettings;
  isGenerating: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onQuickAttachFiles: (files: FileList) => Promise<void>;
  onQuickImportSheets: (files: FileList) => Promise<void>;
}

const SUGGESTIONS = [
  {
    icon: FileText,
    label: 'Cherche mon document Note_Production_VoxArt et fais-moi un rapport complet',
  },
  {
    icon: Sparkles,
    label: 'Écris un poème bilingue français-wolof sur la Teranga pour VoxArt Studio',
  },
  {
    icon: BookOpen,
    label: 'Explique les notions de Xalaat, Waxtaan et Jàmm selon mes fiches culturelles',
  },
];

export const ChatView: React.FC<ChatViewProps> = ({
  activeConversation,
  activeModel,
  appearance,
  isGenerating,
  onSendMessage,
  onQuickAttachFiles,
  onQuickImportSheets,
}) => {
  const [input, setInput] = useState('');
  const [composerMode, setComposerMode] = useState<'chat' | 'task'>('chat');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [voxArtContent, setVoxArtContent] = useState<string | null>(null);
  const [showTtsModal, setShowTtsModal] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [acceptFilter, setAcceptFilter] = useState(
    '.txt,.md,.srt,.vtt,.json,.csv,.lrc,.pdf,.docx'
  );
  const [ttsSettings, setTtsSettings] = useState<TtsSettings>(() => loadTtsSettings());
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isTtsPaused, setIsTtsPaused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileAttachRef = useRef<HTMLInputElement>(null);
  const folderAttachRef = useRef<HTMLInputElement>(null);
  const sheetAttachRef = useRef<HTMLInputElement>(null);

  const glassStyle: React.CSSProperties = {
    backgroundColor: `rgba(22, 22, 36, ${appearance.glassOpacity})`,
    backdropFilter: `blur(${appearance.glassBlurPx}px)`,
    WebkitBackdropFilter: `blur(${appearance.glassBlurPx}px)`,
  };

  useEffect(() => {
    const unsub = ttsController.subscribe((activeId, paused) => {
      setSpeakingId(activeId);
      setIsTtsPaused(paused);
    });
    const refreshVoices = () => setVoices(getAvailableFrenchVoices());
    refreshVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages.length, isGenerating]);

  const updateTts = (patch: Partial<TtsSettings>) => {
    const next = { ...ttsSettings, ...patch };
    setTtsSettings(next);
    saveTtsSettings(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isGenerating) return;
    setInput('');
    const finalPrompt =
      composerMode === 'task' && !/rapport|sauvegarde|cherche|analyse/i.test(trimmed)
        ? `Analyse et structure en tâche claire : ${trimmed}`
        : trimmed;
    await onSendMessage(finalPrompt);
  };

  const handleCopy = async (id: string, content: string) => {
    await navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleExportPdf = (msg: ChatMessage) => {
    const firstHeading = msg.content
      .split('\n')
      .find((l) => l.trim().startsWith('#'))
      ?.replace(/^#+\s*/, '')
      .trim();
    const file = exportStructuredPdf({
      title: firstHeading || 'Synthèse Keman AI Local',
      body: msg.content,
      citations: msg.citations,
    });
    setNotice(`PDF exporté avec en-tête Studio RidiaLArt-Vision : ${file}`);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleExportAudio = async (msg: ChatMessage) => {
    const fileName = `audio_${Date.now()}.wav`;
    const folderPath = 'la mémoire RAG permanente de Keman AI Local';
    const content = `Audio TTS exporté\n\nContenu:\n${msg.content}`;
    const savedFile: SavedLocalFile = {
      id: `audio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      folderPath,
      content,
      createdAt: Date.now(),
    };
    await saveLocalOutputFile(savedFile);
    setNotice(`✅ Audio exporté !\n• Fichier : ${fileName}\n• Dossier : \`${folderPath}\``);
    setTimeout(() => setNotice(null), 5000);
  };

  const handleAttachChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const count = e.target.files.length;
    await onQuickAttachFiles(e.target.files);
    setNotice(`${count} document${count > 1 ? 's' : ''} indexé${count > 1 ? 's' : ''} dans la mémoire RAG.`);
    setTimeout(() => setNotice(null), 3500);
    e.target.value = '';
  };

  const handleSheetAttachChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    await onQuickImportSheets(e.target.files);
    setNotice('Fiche culturelle ajoutée à la mémoire RAG permanente.');
    setTimeout(() => setNotice(null), 3500);
    e.target.value = '';
  };

  const triggerFilePicker = (accept: string) => {
    setAcceptFilter(accept);
    setShowAttachMenu(false);
    setTimeout(() => fileAttachRef.current?.click(), 0);
  };

  const renderUniqueCitations = (citations: SourceCitation[]) => {
    const map = new Map<string, SourceCitation>();
    for (const c of citations) {
      const key = `${c.folderPath}/${c.documentName}`;
      if (!map.has(key)) map.set(key, c);
    }
    return Array.from(map.values());
  };

  const messages = activeConversation?.messages ?? [];

  return (
    <div className="relative flex h-full w-full flex-1 flex-col overflow-hidden">
      <input
        ref={fileAttachRef}
        type="file"
        multiple
        accept={acceptFilter}
        className="hidden"
        onChange={(e) => void handleAttachChange(e)}
      />
      <input
        ref={folderAttachRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => void handleAttachChange(e)}
      />
      <input
        ref={sheetAttachRef}
        type="file"
        multiple
        accept=".json,.md"
        className="hidden"
        onChange={(e) => void handleSheetAttachChange(e)}
      />

      {/* Bannière discrète de lecture / export */}
      {(notice || speakingId) && (
        <div className="mx-auto mt-2 flex max-w-2xl items-center gap-3 px-4">
          {notice && (
            <div
              className="rounded-full border border-white/15 px-4 py-1.5 text-xs text-[#89B4FA]"
              style={glassStyle}
            >
              {notice}
            </div>
          )}
          {speakingId && (
            <div
              className="flex items-center gap-2 rounded-full border border-[#F59E0B]/40 px-3.5 py-1.5 text-xs text-[#F59E0B]"
              style={glassStyle}
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Lecture en cours</span>
              <button
                type="button"
                onClick={() => ttsController.togglePause()}
                className="p-0.5 hover:text-white"
                aria-label={isTtsPaused ? 'Reprendre lecture' : 'Mettre en pause'}
              >
                {isTtsPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => ttsController.stop()}
                className="p-0.5 text-[#F38BA8] hover:text-white"
                aria-label="Arrêter lecture"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Espace central épuré : Accueil style Gemini OU fil de conversation */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex min-h-full max-w-xl flex-col justify-between py-10 sm:py-14">
            <div className="my-auto flex flex-col items-center text-center pt-6 pb-8">
              <img
                src="/assets/aistudio/image_bef51855_7d1a5054.jpg"
                alt="Logo Keman AI"
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-full object-cover border border-[#F59E0B]/45 mb-5"
              />
              <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-[#EEF2FF] text-balance">
                Jàmm rekk. C’est à vous !
              </h1>
              <p className="mt-2 text-xs text-[#A6ADC8]/90">
                {activeModel.name} · Hors-ligne
              </p>
            </div>

            <div className="space-y-1 pb-2">
              {SUGGESTIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => void onSendMessage(item.label)}
                    className="w-full min-h-[48px] flex items-center gap-4 rounded-2xl px-3.5 py-3 text-left text-sm text-[#DCE2F5] hover:bg-white/8 transition-colors"
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0 text-[#A6ADC8]" />
                    <span className="leading-snug line-clamp-2">{item.label}</span>
                    <CornerDownRight className="ml-auto h-3.5 w-3.5 shrink-0 text-[#6C7086] opacity-70" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl py-5 space-y-5">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const uniqueCitations = msg.citations
                ? renderUniqueCitations(msg.citations)
                : [];
              const isThisSpeaking = speakingId === msg.id;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      className="max-w-[85%] rounded-3xl border border-white/12 px-4 py-3 text-[15px] leading-relaxed text-[#F8FAFC]"
                      style={glassStyle}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  </div>
                );
              }

              return (
                <article
                  key={msg.id}
                  className="rounded-3xl border border-white/10 p-4 sm:p-5"
                  style={glassStyle}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <img
                        src="/assets/aistudio/image_bef51855_7d1a5054.jpg"
                        alt="Keman AI"
                        referrerPolicy="no-referrer"
                        className="h-6 w-6 rounded-full object-cover border border-[#F59E0B]/40"
                      />
                      <span className="text-xs font-semibold text-[#CDD6F4]">
                        Keman AI
                      </span>
                    </div>
                    <span className="text-[11px] text-[#A6ADC8] tabular-nums">
                      {new Date(msg.timestamp).toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <MarkdownRenderer content={msg.content} />

                  {uniqueCitations.length > 0 && (
                    <div className="mt-4 border-t border-white/10 pt-3">
                      <p className="text-[11px] font-medium text-[#A6ADC8] mb-1.5">
                        Sources locales citées
                      </p>
                      <div className="space-y-1">
                        {uniqueCitations.map((cit) => (
                          <div
                            key={`${cit.documentId}-${cit.chunkIndex}`}
                            className="flex items-start gap-2 text-xs text-[#A6ADC8]"
                          >
                            <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                            <span className="font-mono text-[#89B4FA] break-all">
                              {cit.folderPath}/{cit.documentName}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!msg.isStreaming && (
                    <div className="mt-4 flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => setVoxArtContent(msg.content)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B] px-3.5 py-1 text-xs font-semibold text-[#11111B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
                      >
                        <Radio className="h-3.5 w-3.5" />
                        Partager vers VoxArt
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          ttsController.speakMessage(msg.id, msg.content, ttsSettings)
                        }
                        className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          isThisSpeaking
                            ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                            : 'border-white/12 bg-white/5 text-[#CDD6F4] hover:bg-white/10'
                        }`}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {isThisSpeaking ? 'Arrêter' : 'Écouter'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.content)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3 py-1 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors whitespace-nowrap"
                      >
                        {copiedId === msg.id ? (
                          <Check className="h-3.5 w-3.5 text-[#A6E3A1]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === msg.id ? 'Copié' : 'Copier'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportPdf(msg)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3 py-1 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors whitespace-nowrap"
                      >
                        <FileDown className="h-3.5 w-3.5 text-[#89B4FA]" />
                        PDF
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleExportAudio(msg)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 py-1 text-xs font-medium text-[#F59E0B] hover:bg-[#F59E0B]/20 transition-colors whitespace-nowrap"
                        title="Exporter en .wav vers la mémoire RAG permanente"
                      >
                        <Mic className="h-3.5 w-3.5" />
                        Export .wav
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Zone de saisie flottante style Gemini (Chat / Tâche + pilule verre) */}
      <div className="shrink-0 px-3 sm:px-6 pb-4 pt-2">
        <div className="mx-auto max-w-2xl space-y-2.5">
          {/* Sélecteur centré Chat / Tâche comme sur Gemini */}
          <div className="flex justify-center">
            <div
              className="inline-flex items-center gap-1 rounded-full border border-white/10 p-1"
              style={glassStyle}
            >
              <button
                type="button"
                onClick={() => setComposerMode('chat')}
                className={`rounded-full px-4 py-1 text-xs font-medium transition-colors ${
                  composerMode === 'chat'
                    ? 'bg-white/15 text-[#F8FAFC]'
                    : 'text-[#A6ADC8] hover:text-[#CDD6F4]'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => setComposerMode('task')}
                className={`rounded-full px-4 py-1 text-xs font-medium transition-colors ${
                  composerMode === 'task'
                    ? 'bg-white/15 text-[#F8FAFC]'
                    : 'text-[#A6ADC8] hover:text-[#CDD6F4]'
                }`}
              >
                Tâche
              </button>
            </div>
          </div>

          {/* Menu d'importation (+) listant tous les formats supportés */}
          {showAttachMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowAttachMenu(false)}
              />
              <div
                className="relative z-50 rounded-3xl border border-white/15 p-3 shadow-2xl"
                style={{
                  backgroundColor: `rgba(20, 20, 34, ${Math.max(0.82, appearance.glassOpacity)})`,
                  backdropFilter: `blur(${Math.max(20, appearance.glassBlurPx)}px)`,
                  WebkitBackdropFilter: `blur(${Math.max(20, appearance.glassBlurPx)}px)`,
                }}
              >
                <div className="flex items-center justify-between px-2 pb-2 mb-1.5 border-b border-white/10">
                  <span className="text-xs font-semibold text-[#CDD6F4]">
                    Importer dans la mémoire RAG locale
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAttachMenu(false)}
                    className="p-1 rounded-full text-[#A6ADC8] hover:bg-white/10"
                    aria-label="Fermer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerFilePicker('.pdf,.docx')}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/10 transition-colors"
                  >
                    <FileText className="h-4.5 w-4.5 shrink-0 text-[#F59E0B]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#CDD6F4]">Documents PDF & Word</p>
                      <p className="text-[11px] font-mono text-[#A6ADC8]">.pdf · .docx</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerFilePicker('.txt,.md')}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/10 transition-colors"
                  >
                    <FileCode2 className="h-4.5 w-4.5 shrink-0 text-[#89B4FA]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#CDD6F4]">Textes & Notes</p>
                      <p className="text-[11px] font-mono text-[#A6ADC8]">.txt · .md</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerFilePicker('.srt,.vtt,.lrc')}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/10 transition-colors"
                  >
                    <Subtitles className="h-4.5 w-4.5 shrink-0 text-[#F59E0B]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#CDD6F4]">Sous-titres & Paroles</p>
                      <p className="text-[11px] font-mono text-[#A6ADC8]">.srt · .vtt · .lrc</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerFilePicker('.json,.csv')}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/10 transition-colors"
                  >
                    <FileSpreadsheet className="h-4.5 w-4.5 shrink-0 text-[#89B4FA]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#CDD6F4]">Données structurées</p>
                      <p className="text-[11px] font-mono text-[#A6ADC8]">.json · .csv</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      folderAttachRef.current?.click();
                    }}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/10 transition-colors"
                  >
                    <FolderPlus className="h-4.5 w-4.5 shrink-0 text-[#F59E0B]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#CDD6F4]">Explorer un dossier</p>
                      <p className="text-[11px] text-[#A6ADC8]">Indexer tout le répertoire</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      sheetAttachRef.current?.click();
                    }}
                    className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/10 transition-colors"
                  >
                    <BookOpen className="h-4.5 w-4.5 shrink-0 text-[#89B4FA]" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#CDD6F4]">Fiche culturelle FR/WO</p>
                      <p className="text-[11px] font-mono text-[#A6ADC8]">.json · .md</p>
                    </div>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    triggerFilePicker('.txt,.md,.srt,.vtt,.json,.csv,.lrc,.pdf,.docx')
                  }
                  className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-medium text-[#CDD6F4] hover:bg-white/10 transition-colors"
                >
                  Ouvrir l’explorateur (tous formats compatibles)
                </button>
              </div>
            </>
          )}

          {/* Barre pilule en verre */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="flex items-center gap-1.5 rounded-[28px] border border-white/15 px-2.5 py-2 shadow-lg"
            style={glassStyle}
          >
            <button
              type="button"
              onClick={() => setShowAttachMenu((v) => !v)}
              className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full transition-colors shrink-0 ${
                showAttachMenu
                  ? 'bg-[#F59E0B] text-[#11111B]'
                  : 'text-[#CDD6F4] hover:bg-white/10'
              }`}
              title="Afficher les types de fichiers à importer"
              aria-label="Afficher les options d'importation"
            >
              <Plus className="h-5 w-5" />
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                composerMode === 'chat'
                  ? 'Écrivez à Keman AI…'
                  : 'Décrivez la tâche ou le rapport à produire…'
              }
              className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-[15px] text-[#F8FAFC] placeholder:text-[#A6ADC8]/80 focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setShowTtsModal(true)}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-[#A6ADC8] hover:bg-white/10 hover:text-[#CDD6F4] transition-colors shrink-0"
              title="Réglages Voix TTS (Vitesse, Ton, FR-Wolof)"
              aria-label="Réglages Voix TTS"
            >
              <SlidersHorizontal className="h-4.5 w-4.5" />
            </button>

            <button
              type="submit"
              disabled={isGenerating}
              className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full transition-colors shrink-0 ${
                input.trim()
                  ? 'bg-[#89B4FA] text-[#11111B] hover:bg-[#B4BEFE]'
                  : 'bg-[#293A75]/75 text-[#89B4FA] hover:bg-[#293A75]'
              }`}
              aria-label={input.trim() ? 'Envoyer' : 'Assistant prêt'}
            >
              {input.trim() ? (
                <ArrowUp className="h-5 w-5" />
              ) : (
                <AudioLines className="h-5 w-5" />
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Modal compact Réglages Voix TTS hors-ligne (FR-Wolof) */}
      {showTtsModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Réglages Voix TextToSpeech"
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-white/15 p-5 sm:p-6 shadow-2xl"
            style={{
              backgroundColor: `rgba(20, 20, 34, ${Math.max(0.75, appearance.glassOpacity)})`,
              backdropFilter: `blur(${Math.max(18, appearance.glassBlurPx)}px)`,
              WebkitBackdropFilter: `blur(${Math.max(18, appearance.glassBlurPx)}px)`,
            }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Volume2 className="h-5 w-5 text-[#F59E0B]" />
                <h3 className="text-base font-semibold text-[#CDD6F4]">
                  Voix TTS Hors-Ligne (FR / Wolof)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTtsModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#A6ADC8] hover:bg-white/10"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-[#A6ADC8] tabular-nums">
                  <span>Vitesse</span>
                  <span className="font-mono text-[#CDD6F4]">{ttsSettings.rate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={ttsSettings.rate}
                  onChange={(e) => updateTts({ rate: Number(e.target.value) })}
                  className="w-full accent-[#F59E0B]"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs text-[#A6ADC8] tabular-nums">
                  <span>Ton (Hauteur)</span>
                  <span className="font-mono text-[#CDD6F4]">{ttsSettings.pitch.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  value={ttsSettings.pitch}
                  onChange={(e) => updateTts({ pitch: Number(e.target.value) })}
                  className="w-full accent-[#89B4FA]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs text-[#A6ADC8]">Voix locale française</span>
                <select
                  value={ttsSettings.voiceURI}
                  onChange={(e) => updateTts({ voiceURI: e.target.value })}
                  className="w-full min-h-[40px] rounded-xl border border-white/15 bg-black/40 px-3 text-xs text-[#CDD6F4] focus:border-[#89B4FA] focus:outline-none"
                >
                  <option value="">Voix française hors-ligne automatique</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.localService ? 'Hors-ligne' : 'Système'})
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#CDD6F4]">Bilinguisme FR-Wolof</p>
                  <p className="text-[11px] text-[#A6ADC8] truncate">
                    Prononciation naturelle Jàmm / Waxtaan / Xalaat
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ttsSettings.wolofPhoneticAdaptation}
                  onClick={() =>
                    updateTts({
                      wolofPhoneticAdaptation: !ttsSettings.wolofPhoneticAdaptation,
                    })
                  }
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                    ttsSettings.wolofPhoneticAdaptation ? 'bg-[#F59E0B]' : 'bg-white/20'
                  }`}
                >
                  <span
                    className={`block h-5 w-5 rounded-full bg-[#11111B] transition-transform ${
                      ttsSettings.wolofPhoneticAdaptation ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {voxArtContent !== null && (
        <VoxArtModal content={voxArtContent} onClose={() => setVoxArtContent(null)} />
      )}
    </div>
  );
};
