import React, { useState } from 'react';
import { Check, Copy, Download, Radio, Share2, X } from 'lucide-react';

interface VoxArtModalProps {
  content: string;
  onClose: () => void;
}

type VoxArtModule = 'Studio Vocal' | 'Projets' | 'Montage Vidéo';

export const VoxArtModal: React.FC<VoxArtModalProps> = ({ content, onClose }) => {
  const [targetModule, setTargetModule] = useState<VoxArtModule>('Studio Vocal');
  const [copied, setCopied] = useState(false);
  const [sharedStatus, setSharedStatus] = useState<string | null>(null);

  const voxArtPayload = `[VOXART STUDIO · ${targetModule.toUpperCase()}]\nSource : Keman AI Local (Studio RidiaLArt-Vision)\n\n${content}`;

  const handleCopyPayload = async () => {
    await navigator.clipboard.writeText(voxArtPayload);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `VoxArt Studio · ${targetModule}`,
          text: voxArtPayload,
        });
        setSharedStatus('Contenu transmis via le partage système vers VoxArt Studio.');
        return;
      } catch {
        // User cancelled or share unsupported in iframe
      }
    }
    await navigator.clipboard.writeText(voxArtPayload);
    setSharedStatus(
      `Passerelle préparée pour ${targetModule} : texte copié dans le presse-papiers (sur Android, déclenche Intent ACTION_SEND text/plain).`
    );
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([voxArtPayload], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voxart_${targetModule.toLowerCase().replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setSharedStatus(`Fichier prêt pour import dans VoxArt ${targetModule}.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Partager vers VoxArt Studio"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#313244] bg-[#1E1E2E] p-5 sm:p-6 shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#313244] sm:hidden" />

        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#313244]">
          <div className="flex items-center gap-2.5">
            <Radio className="h-5 w-5 text-[#F59E0B]" />
            <h3 className="text-base font-semibold text-[#CDD6F4]">
              Passerelle vers VoxArt Studio
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#A6ADC8] hover:bg-[#313244]/60 hover:text-[#CDD6F4] transition-colors"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <p className="text-xs font-medium text-[#A6ADC8] mb-2">
              Destination dans VoxArt Studio
            </p>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#11111B] p-1 border border-[#313244]">
              {(['Studio Vocal', 'Projets', 'Montage Vidéo'] as VoxArtModule[]).map((mod) => (
                <button
                  key={mod}
                  type="button"
                  onClick={() => setTargetModule(mod)}
                  className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap truncate ${
                    targetModule === mod
                      ? 'bg-[#F59E0B] text-[#11111B] font-semibold'
                      : 'text-[#A6ADC8] hover:text-[#CDD6F4]'
                  }`}
                >
                  {mod}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#313244] bg-[#11111B] p-3.5 max-h-48 overflow-y-auto">
            <p className="font-mono text-xs text-[#A6ADC8] whitespace-pre-wrap leading-relaxed">
              {voxArtPayload.slice(0, 600)}
              {voxArtPayload.length > 600 ? '…' : ''}
            </p>
          </div>

          {sharedStatus && (
            <p className="rounded-lg border border-[#89B4FA]/30 bg-[#89B4FA]/10 px-3 py-2 text-xs text-[#89B4FA]">
              {sharedStatus}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleNativeShare}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F59E0B] px-4 py-2.5 text-sm font-semibold text-[#11111B] hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
            >
              <Share2 className="h-4 w-4" />
              Envoyer vers VoxArt
            </button>
            <button
              type="button"
              onClick={handleCopyPayload}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#313244] bg-[#11111B] px-3.5 py-2.5 text-xs font-medium text-[#CDD6F4] hover:border-[#89B4FA] transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="h-4 w-4 text-[#A6E3A1]" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copié' : 'Copier'}
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#313244] bg-[#11111B] px-3.5 py-2.5 text-xs font-medium text-[#CDD6F4] hover:border-[#89B4FA] transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              .txt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
