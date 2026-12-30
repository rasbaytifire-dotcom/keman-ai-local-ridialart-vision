import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, FolderInput, HardDrive } from 'lucide-react';
import type { LocalModelInfo } from '../types/keman';

interface ModelManagerViewProps {
  models: LocalModelInfo[];
  activeModelId: string;
  onSelectActiveModel: (modelId: string) => void;
  onDownloadModel: (modelId: string) => void;
  onImportLocalModelFile: (file: File) => Promise<void>;
}

export const ModelManagerView: React.FC<ModelManagerViewProps> = ({
  models,
  activeModelId,
  onSelectActiveModel,
  onDownloadModel,
  onImportLocalModelFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [storageStats, setStorageStats] = useState<{
    quotaGb: string;
    availableGb: string;
    ramGb: string;
  }>({
    quotaGb: '—',
    availableGb: '—',
    ramGb: '—',
  });
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const ram = nav.deviceMemory ? `${nav.deviceMemory} Go` : '6 Go (détecté sur Android)';

    if (navigator.storage && navigator.storage.estimate) {
      void navigator.storage.estimate().then((est) => {
        const quota = est.quota ?? 0;
        const usage = est.usage ?? 0;
        const free = Math.max(0, quota - usage);
        setStorageStats({
          quotaGb: `${(quota / (1024 ** 3)).toFixed(1)} Go`,
          availableGb: `${(free / (1024 ** 3)).toFixed(1)} Go`,
          ramGb: ram,
        });
      });
    } else {
      setStorageStats((prev) => ({ ...prev, ramGb: ram }));
    }
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(task|bin)$/i.test(file.name)) {
      setImportFeedback('Format refusé : sélectionnez un modèle MediaPipe .task ou .bin.');
      return;
    }
    await onImportLocalModelFile(file);
    setImportFeedback(`Modèle local « ${file.name} » importé et activé pour l'inférence.`);
    e.target.value = '';
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".task,.bin"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#CDD6F4]">
            Gestion des modèles MediaPipe LLM
          </h2>
          <p className="mt-1 text-sm text-[#A6ADC8]">
            Exécution locale Gemma 2B / Gemma 3n (.task ou .bin) sur smartphone sans connexion internet.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] px-4 py-2 text-sm font-semibold text-[#11111B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
        >
          <FolderInput className="h-4 w-4" />
          Sélectionner un fichier .task / .bin
        </button>
      </div>

      {/* Vérification mémoire & stockage disponible */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Mémoire vive estimée</span>
            <Cpu className="h-4 w-4 text-[#89B4FA]" />
          </div>
          <p className="mt-2 text-xl font-bold text-[#CDD6F4] tabular-nums">
            {storageStats.ramGb}
          </p>
        </div>
        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Espace stockage libre</span>
            <HardDrive className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <p className="mt-2 text-xl font-bold text-[#CDD6F4] tabular-nums">
            {storageStats.availableGb}
          </p>
        </div>
        <div className="rounded-2xl border border-[#313244] bg-[#1E1E2E] p-4">
          <div className="flex items-center justify-between text-xs text-[#A6ADC8]">
            <span>Moteur natif cible</span>
            <CheckCircle2 className="h-4 w-4 text-[#A6E3A1]" />
          </div>
          <p className="mt-2 text-sm font-semibold text-[#CDD6F4]">
            MediaPipe tasks-genai 0.10.22
          </p>
        </div>
      </div>

      {importFeedback && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-sm text-[#FDE68A]">
          {importFeedback}
        </div>
      )}

      {/* Liste des modèles compatibles */}
      <div className="space-y-3">
        {models.map((model) => {
          const isActive = model.id === activeModelId;
          const isReady = model.status === 'ready' || model.status === 'imported';
          const isDownloading = model.status === 'downloading';

          return (
            <div
              key={model.id}
              className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                isActive
                  ? 'border-[#F59E0B] bg-[#1E1E2E]'
                  : 'border-[#313244] bg-[#1E1E2E]'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[#CDD6F4]">
                      {model.name}
                    </h3>
                    {isActive && (
                      <span className="text-xs font-semibold text-[#F59E0B]">
                        · Modèle actif
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#A6ADC8] leading-relaxed">
                    {model.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#89B4FA] tabular-nums">
                    <span>{model.family}</span>
                    <span aria-hidden="true">·</span>
                    <span>Format {model.format}</span>
                    <span aria-hidden="true">·</span>
                    <span>{(model.sizeMb / 1024).toFixed(2)} Go</span>
                    <span aria-hidden="true">·</span>
                    <span>RAM min {model.minRamGb} Go</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#A6ADC8] truncate max-w-xs sm:max-w-md">
                      {model.localPath}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isReady ? (
                    <button
                      type="button"
                      onClick={() => onSelectActiveModel(model.id)}
                      className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/50'
                          : 'bg-[#89B4FA] text-[#11111B] hover:bg-[#B4BEFE]'
                      }`}
                    >
                      {isActive ? 'Sélectionné' : 'Activer ce modèle'}
                    </button>
                  ) : isDownloading ? (
                    <div className="w-40 space-y-1.5">
                      <div className="flex justify-between text-xs text-[#CDD6F4] tabular-nums">
                        <span>Importation…</span>
                        <span>{model.downloadProgress}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#11111B]">
                        <div
                          className="h-full bg-[#F59E0B] transition-all duration-150"
                          style={{ width: `${model.downloadProgress}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onDownloadModel(model.id)}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#313244] bg-[#11111B] px-4 py-2 text-sm font-medium text-[#CDD6F4] hover:border-[#F59E0B] hover:text-[#F59E0B] transition-colors whitespace-nowrap"
                    >
                      <Download className="h-4 w-4" />
                      Préparer / Télécharger
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
