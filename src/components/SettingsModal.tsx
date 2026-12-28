'use client';

import { X } from 'lucide-react';
import { UserSettings } from '../game/types';

interface SettingsModalProps {
  visible: boolean;
  settings: UserSettings;
  onChange: (next: UserSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ visible, settings, onChange, onClose }: SettingsModalProps) {
  if (!visible) return null;

  const set = <K extends keyof UserSettings>(k: K, v: UserSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[min(640px,94vw)] bg-[#0A0E14] border border-white/15 clip-tac overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/12">
          <h2 className="font-display text-3xl font-bold tracking-wider text-white uppercase">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-1.5 text-slate-400 hover:text-white border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-5 max-h-[75vh] overflow-y-auto tac-scroll">
          {/* Sensitivity */}
          <label className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-mono-num">
              <span className="text-slate-300 uppercase">Mouse Sensitivity</span>
              <span className="text-amber-400">{settings.mouseSensitivity.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.2}
              max={3.0}
              step={0.05}
              value={settings.mouseSensitivity}
              onChange={(e) => set('mouseSensitivity', Number(e.target.value))}
              className="accent-amber-500"
            />
          </label>

          {/* ADS Mult */}
          <label className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-mono-num">
              <span className="text-slate-300 uppercase">ADS Sensitivity Multiplier</span>
              <span className="text-amber-400">{settings.adsSensitivityMult.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1.2}
              step={0.05}
              value={settings.adsSensitivityMult}
              onChange={(e) => set('adsSensitivityMult', Number(e.target.value))}
              className="accent-amber-500"
            />
          </label>

          {/* FOV */}
          <label className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-mono-num">
              <span className="text-slate-300 uppercase">Base Field of View</span>
              <span className="text-amber-400">{settings.baseFov}°</span>
            </div>
            <input
              type="range"
              min={70}
              max={110}
              step={1}
              value={settings.baseFov}
              onChange={(e) => set('baseFov', Number(e.target.value))}
              className="accent-amber-500"
            />
          </label>

          {/* Default Camera Angle */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono-num text-slate-300 uppercase">
              Default Camera Mode
            </span>
            <div className="flex gap-1.5">
              {(['FPP', 'TPP', 'BODYCAM'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => set('defaultCameraMode', m)}
                  className={`px-3 py-1 text-xs font-mono-num border cursor-pointer ${
                    settings.defaultCameraMode === m
                      ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                      : 'bg-slate-900 text-slate-300 border-white/10'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Graphics Quality */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono-num text-slate-300 uppercase">
              Graphics Quality
            </span>
            <div className="flex gap-1.5">
              {(['low', 'balanced', 'ultra'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => set('graphicsQuality', q)}
                  className={`px-3 py-1 text-xs font-mono-num uppercase border cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                      : 'bg-slate-900 text-slate-300 border-white/10'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Audio */}
          <label className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-mono-num">
              <span className="text-slate-300 uppercase">Master Volume</span>
              <span className="text-amber-400">{Math.round(settings.masterVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => set('masterVolume', Number(e.target.value))}
              className="accent-amber-500"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-mono-num">
              <span className="text-slate-300 uppercase">SFX Volume</span>
              <span className="text-amber-400">{Math.round(settings.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => set('sfxVolume', Number(e.target.value))}
              className="accent-amber-500"
            />
          </label>

          {/* Toggles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            <button
              type="button"
              onClick={() => set('invertY', !settings.invertY)}
              className={`py-2 px-3 text-xs font-mono-num border cursor-pointer ${
                settings.invertY
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              Invert Y: {settings.invertY ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => set('toggleAds', !settings.toggleAds)}
              className={`py-2 px-3 text-xs font-mono-num border cursor-pointer ${
                settings.toggleAds
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              ADS: {settings.toggleAds ? 'TOGGLE' : 'HOLD'}
            </button>
            <button
              type="button"
              onClick={() => set('voiceCallouts', !settings.voiceCallouts)}
              className={`py-2 px-3 text-xs font-mono-num border cursor-pointer ${
                settings.voiceCallouts
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              Voice Cues: {settings.voiceCallouts ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => set('showTelemetry', !settings.showTelemetry)}
              className={`py-2 px-3 text-xs font-mono-num border cursor-pointer ${
                settings.showTelemetry
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'bg-slate-900 border-white/10 text-slate-400'
              }`}
            >
              Telemetry: {settings.showTelemetry ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
