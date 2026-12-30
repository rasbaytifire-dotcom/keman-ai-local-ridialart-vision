import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import {
  ANDROID_PROJECT_FILES,
  downloadAndroidProjectZip,
  type AndroidSourceFile,
} from '../services/androidProjectBuilder';

type CategoryFilter = 'Tout' | AndroidSourceFile['category'];

export const AndroidCodeView: React.FC = () => {
  const [category, setCategory] = useState<CategoryFilter>('Tout');
  const [selectedPath, setSelectedPath] = useState<string>(ANDROID_PROJECT_FILES[0].path);
  const [copied, setCopied] = useState(false);
  const [downloadNote, setDownloadNote] = useState<string | null>(null);

  const filteredFiles = useMemo(
    () =>
      category === 'Tout'
        ? ANDROID_PROJECT_FILES
        : ANDROID_PROJECT_FILES.filter((f) => f.category === category),
    [category]
  );

  const activeFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) ?? filteredFiles[0];

  const handleCopyFile = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownloadZip = async () => {
    const fileName = await downloadAndroidProjectZip();
    setDownloadNote(`Archive Gradle prête : ${fileName}`);
    setTimeout(() => setDownloadNote(null), 4000);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#CDD6F4]">
            Code Source Android (Kotlin + Jetpack Compose)
          </h2>
          <p className="mt-1 text-sm text-[#A6ADC8]">
            Architecture native complète avec MediaPipe Tasks GenAI, Room SQLite, Extracteurs PDF/DOCX, TTS bilingue FR-Wolof et passerelle VoxArt Studio.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadZip()}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] px-4 py-2 text-sm font-semibold text-[#11111B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Télécharger projet Android (.zip)
        </button>
      </div>

      {downloadNote && (
        <div className="rounded-xl border border-[#89B4FA]/40 bg-[#89B4FA]/10 px-4 py-2.5 text-sm text-[#89B4FA]">
          {downloadNote}
        </div>
      )}

      {/* Identité visuelle Android (Launcher & Compose) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
        <div className="flex items-center gap-4">
          <img
            src="/assets/aistudio/image_bef51855_7d1a5054.jpg"
            alt="Icône circulaire Keman AI Android"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-full object-cover border border-[#F59E0B]/50 bg-[#000000]"
          />
          <img
            src="/assets/aistudio/image_bef51855_7d1a5054.jpg"
            alt="Icône adaptative Keman AI Android"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-2xl object-cover border border-[#313244] bg-[#000000]"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#CDD6F4]">
              Logo & Icône lanceur Android intégrés
            </p>
            <p className="mt-0.5 text-xs text-[#A6ADC8]">
              Inclus dans l’archive Gradle (<span className="font-mono text-[#89B4FA]">res/drawable/keman_logo.jpg</span> + <span className="font-mono text-[#89B4FA]">mipmap-anydpi-v26</span>).
            </p>
          </div>
        </div>
        <a
          href="/assets/aistudio/image_bef51855_7d1a5054.jpg"
          download="keman_logo.jpg"
          className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#313244] bg-[#11111B] px-3.5 py-2 text-xs font-medium text-[#CDD6F4] hover:border-[#F59E0B] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[#F59E0B]" />
          Télécharger logo (.jpg)
        </a>
      </div>

      {/* Filtres de modules Kotlin */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#181825] p-1 border border-[#313244] w-fit">
        {(['Tout', 'Configuration', 'IA & RAG', 'Voix & Export', 'Interface Compose'] as CategoryFilter[]).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-[#1E1E2E] text-[#F59E0B] border border-[#313244]'
                  : 'text-[#A6ADC8] hover:text-[#CDD6F4]'
              }`}
            >
              {cat}
            </button>
          )
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Liste des fichiers Kotlin */}
        <div className="lg:col-span-4 rounded-2xl border border-[#313244] bg-[#1E1E2E] divide-y divide-[#313244] overflow-hidden">
          {filteredFiles.map((file) => {
            const isSelected = activeFile?.path === file.path;
            const shortName = file.path.split('/').pop() ?? file.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full text-left px-4 py-3 transition-colors ${
                  isSelected ? 'bg-[#252637]' : 'hover:bg-[#252637]/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileCode2
                    className={`h-4 w-4 shrink-0 ${
                      isSelected ? 'text-[#F59E0B]' : 'text-[#89B4FA]'
                    }`}
                  />
                  <span className="font-mono text-xs font-semibold text-[#CDD6F4] truncate">
                    {shortName}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#A6ADC8] line-clamp-2">{file.description}</p>
              </button>
            );
          })}
        </div>

        {/* Aperçu du code source */}
        {activeFile && (
          <div className="lg:col-span-8 rounded-2xl border border-[#313244] bg-[#181825] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#313244] bg-[#1E1E2E]">
              <span className="font-mono text-xs text-[#89B4FA] break-all">
                {activeFile.path}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyFile()}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#313244] bg-[#11111B] px-3 py-1 text-xs font-medium text-[#CDD6F4] hover:border-[#F59E0B]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#A6E3A1]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copié' : 'Copier le fichier'}
              </button>
            </div>
            <pre className="p-4 overflow-x-auto max-h-[62vh] font-mono text-xs leading-relaxed text-[#CDD6F4]">
              <code>{activeFile.content}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
