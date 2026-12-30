import React, { useRef } from 'react';
import { ImagePlus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import {
  DEFAULT_APPEARANCE,
  readImageFileAsDataUrl,
  type AppearanceSettings,
} from '../services/appearance';

interface AppearanceSheetProps {
  settings: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  onClose: () => void;
}

export const AppearanceSheet: React.FC<AppearanceSheetProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readImageFileAsDataUrl(file);
    onChange({
      ...settings,
      backgroundImageDataUrl: dataUrl,
    });
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Personnaliser le fond et l'effet verre"
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-white/15 p-5 sm:p-6 shadow-2xl"
        style={{
          backgroundColor: `rgba(20, 20, 34, ${Math.max(0.68, settings.glassOpacity)})`,
          backdropFilter: `blur(${Math.max(16, settings.glassBlurPx)}px)`,
          WebkitBackdropFilter: `blur(${Math.max(16, settings.glassBlurPx)}px)`,
        }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" />

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handlePickImage(e)}
        />

        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[#F59E0B]" />
            <h3 className="text-base font-semibold text-[#CDD6F4]">
              Fond d’écran & Effet Verre
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-[#A6ADC8] hover:bg-white/10 hover:text-[#CDD6F4]"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {/* Choix d'image depuis la galerie */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#A6ADC8]">
              Image de fond (Galerie du téléphone / appareil)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#F59E0B] px-4 py-2.5 text-sm font-semibold text-[#11111B] hover:bg-[#FBBF24] transition-colors"
              >
                <ImagePlus className="h-4 w-4" />
                Choisir dans la galerie
              </button>
              {settings.backgroundImageDataUrl && (
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, backgroundImageDataUrl: null })}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-[#F38BA8] hover:bg-white/10"
                  title="Retirer l'image de fond"
                  aria-label="Retirer l'image de fond"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Réglages de transparence et flou verre en direct */}
          <div className="space-y-3.5">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs text-[#A6ADC8] tabular-nums">
                <span>Transparence des bulles (Effet verre)</span>
                <span className="font-mono text-[#CDD6F4]">
                  {Math.round((1 - settings.glassOpacity) * 100)}% visible
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={settings.glassOpacity}
                onChange={(e) =>
                  onChange({ ...settings, glassOpacity: Number(e.target.value) })
                }
                className="w-full accent-[#F59E0B]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs text-[#A6ADC8] tabular-nums">
                <span>Flou du verre (Glassmorphism)</span>
                <span className="font-mono text-[#CDD6F4]">{settings.glassBlurPx} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={28}
                step={1}
                value={settings.glassBlurPx}
                onChange={(e) =>
                  onChange({ ...settings, glassBlurPx: Number(e.target.value) })
                }
                className="w-full accent-[#89B4FA]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs text-[#A6ADC8] tabular-nums">
                <span>Voile de contraste sur l’image</span>
                <span className="font-mono text-[#CDD6F4]">
                  {Math.round(settings.backdropScrim * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.05}
                value={settings.backdropScrim}
                onChange={(e) =>
                  onChange({ ...settings, backdropScrim: Number(e.target.value) })
                }
                className="w-full accent-[#89B4FA]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs text-[#A6ADC8] tabular-nums">
                <span>Flou de l’image d’arrière-plan</span>
                <span className="font-mono text-[#CDD6F4]">{settings.bgImageBlurPx} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={settings.bgImageBlurPx}
                onChange={(e) =>
                  onChange({ ...settings, bgImageBlurPx: Number(e.target.value) })
                }
                className="w-full accent-[#F59E0B]"
              />
            </label>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...DEFAULT_APPEARANCE,
                  backgroundImageDataUrl: settings.backgroundImageDataUrl,
                })
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs text-[#A6ADC8] hover:text-[#CDD6F4]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Réinitialiser le verre
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-[#CDD6F4] hover:bg-white/15"
            >
              Appliquer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
