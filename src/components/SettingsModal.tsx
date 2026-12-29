'use client';

import { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_KEYBINDS,
  KEYBIND_LABELS,
  KeybindAction,
  findKeybindConflicts,
  formatKeyCode,
} from '../game/core/InputManager';
import { DEFAULT_CROSSHAIR } from '../game/storage/Persistence';
import { ColorblindMode, CrosshairStyle, UserSettings } from '../game/types';

interface SettingsModalProps {
  visible: boolean;
  settings: UserSettings;
  onChange: (next: UserSettings) => void;
  onClose: () => void;
}

type SettingsTab = 'controls' | 'display' | 'audio' | 'keybinds';

const CROSSHAIR_COLORS = ['#f8fafc', '#22d3ee', '#f59e0b', '#4ade80', '#fb7185'];

export function SettingsModal({ visible, settings, onChange, onClose }: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('controls');
  const [rebindingAction, setRebindingAction] = useState<KeybindAction | null>(null);

  useEffect(() => {
    if (!rebindingAction || !visible) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRebindingAction(null);
        return;
      }
      onChange({
        ...settings,
        keybinds: { ...settings.keybinds, [rebindingAction]: e.code },
      });
      setRebindingAction(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [rebindingAction, visible, settings, onChange]);

  if (!visible) return null;

  const set = <K extends keyof UserSettings>(k: K, v: UserSettings[K]) => {
    onChange({ ...settings, [k]: v });
  };

  const mergedBinds = { ...DEFAULT_KEYBINDS, ...(settings.keybinds ?? {}) };
  const conflicts = findKeybindConflicts(mergedBinds);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-[min(700px,95vw)] bg-[#0A0E14] border border-white/15 clip-tac overflow-hidden">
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

        {/* Section Tabs */}
        <div className="flex border-b border-white/10 px-6 gap-5 bg-slate-950/60">
          {(['controls', 'display', 'audio', 'keybinds'] as SettingsTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setRebindingAction(null);
              }}
              className={`py-2.5 text-xs font-display font-bold tracking-widest uppercase border-b-2 cursor-pointer ${
                tab === t
                  ? 'text-amber-400 border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="p-6 flex flex-col gap-5 max-h-[68vh] overflow-y-auto tac-scroll">
          {tab === 'controls' && (
            <>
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

              <div className="grid grid-cols-2 gap-2 pt-1">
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
              </div>
            </>
          )}

          {tab === 'display' && (
            <>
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

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-mono-num text-slate-300 uppercase">
                  Colorblind Palette
                </span>
                <div className="flex gap-1.5 flex-wrap">
                  {(['standard', 'deuteranopia', 'protanopia', 'tritanopia'] as ColorblindMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => set('colorblindMode', mode)}
                      className={`px-2.5 py-1 text-[11px] font-mono-num uppercase border cursor-pointer ${
                        settings.colorblindMode === mode
                          ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                          : 'bg-slate-900 text-slate-300 border-white/10'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs font-mono-num">
                    <span className="text-slate-300 uppercase">HUD Scale</span>
                    <span className="text-amber-400">{Math.round(settings.hudScale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.25}
                    step={0.05}
                    value={settings.hudScale}
                    onChange={(e) => set('hudScale', Number(e.target.value))}
                    className="accent-amber-500"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs font-mono-num">
                    <span className="text-slate-300 uppercase">Screen Shake</span>
                    <span className="text-amber-400">{Math.round(settings.screenShakeScale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.screenShakeScale}
                    onChange={(e) => set('screenShakeScale', Number(e.target.value))}
                    className="accent-amber-500"
                  />
                </label>
              </div>

              {/* Crosshair Customization */}
              <div className="border-t border-white/10 pt-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono-num text-amber-400 uppercase tracking-widest">
                    Crosshair
                  </span>
                  <button
                    type="button"
                    onClick={() => set('crosshair', { ...DEFAULT_CROSSHAIR })}
                    className="text-[11px] font-mono-num text-slate-400 hover:text-white cursor-pointer"
                  >
                    Reset Crosshair
                  </button>
                </div>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex gap-1.5">
                    {(['classic', 'dot', 't_shape', 'dynamic'] as CrosshairStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => set('crosshair', { ...settings.crosshair, style: st })}
                        className={`px-2.5 py-1 text-[11px] font-mono-num uppercase border cursor-pointer ${
                          settings.crosshair.style === st
                            ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                            : 'bg-slate-900 text-slate-300 border-white/10'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    {CROSSHAIR_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Crosshair color ${hex}`}
                        onClick={() => set('crosshair', { ...settings.crosshair, color: hex })}
                        className={`w-6 h-6 border-2 cursor-pointer ${
                          settings.crosshair.color === hex ? 'border-white scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1 text-[11px] font-mono-num text-slate-400">
                    <span>Gap: {settings.crosshair.gap}px</span>
                    <input
                      type="range"
                      min={2}
                      max={16}
                      step={1}
                      value={settings.crosshair.gap}
                      onChange={(e) => set('crosshair', { ...settings.crosshair, gap: Number(e.target.value) })}
                      className="accent-cyan-400"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-mono-num text-slate-400">
                    <span>Width: {settings.crosshair.thickness}px</span>
                    <input
                      type="range"
                      min={1}
                      max={4}
                      step={1}
                      value={settings.crosshair.thickness}
                      onChange={(e) => set('crosshair', { ...settings.crosshair, thickness: Number(e.target.value) })}
                      className="accent-cyan-400"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-mono-num text-slate-400">
                    <span>Alpha: {Math.round(settings.crosshair.opacity * 100)}%</span>
                    <input
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={settings.crosshair.opacity}
                      onChange={(e) => set('crosshair', { ...settings.crosshair, opacity: Number(e.target.value) })}
                      className="accent-cyan-400"
                    />
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={() => set('showTelemetry', !settings.showTelemetry)}
                className={`py-2 px-3 text-xs font-mono-num border cursor-pointer ${
                  settings.showTelemetry
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-slate-900 border-white/10 text-slate-400'
                }`}
              >
                Developer Diagnostics Overlay: {settings.showTelemetry ? 'ON' : 'OFF'}
              </button>
            </>
          )}

          {tab === 'audio' && (
            <>
              {(
                [
                  { k: 'masterVolume', label: 'Master Volume' },
                  { k: 'sfxVolume', label: 'Combat & Weapon SFX' },
                  { k: 'ambientVolume', label: 'Storm & Ambient Bed' },
                  { k: 'uiVolume', label: 'Interface Cues' },
                  { k: 'voiceVolume', label: 'Radio Callout Volume' },
                ] as const
              ).map((row) => (
                <label key={row.k} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs font-mono-num">
                    <span className="text-slate-300 uppercase">{row.label}</span>
                    <span className="text-amber-400">{Math.round(settings[row.k] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings[row.k]}
                    onChange={(e) => set(row.k, Number(e.target.value))}
                    className="accent-amber-500"
                  />
                </label>
              ))}
              <button
                type="button"
                onClick={() => set('voiceCallouts', !settings.voiceCallouts)}
                className={`py-2 px-3 text-xs font-mono-num border cursor-pointer ${
                  settings.voiceCallouts
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-slate-900 border-white/10 text-slate-400'
                }`}
              >
                Radio Voice Callouts: {settings.voiceCallouts ? 'ON' : 'OFF'}
              </button>
            </>
          )}

          {tab === 'keybinds' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono-num text-slate-400">
                  Click any key button and press a new key. Press Esc to cancel.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRebindingAction(null);
                    set('keybinds', { ...DEFAULT_KEYBINDS });
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono-num text-amber-400 border border-amber-500/40 hover:bg-amber-500/15 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Defaults
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(KEYBIND_LABELS) as KeybindAction[]).map((action) => {
                  const active = rebindingAction === action;
                  const hasConflict = Boolean(conflicts[action]?.length);
                  return (
                    <div
                      key={action}
                      className={`flex items-center justify-between px-3 py-1.5 bg-slate-900/70 border ${
                        hasConflict ? 'border-red-500/60' : 'border-white/10'
                      }`}
                    >
                      <span className="text-xs text-slate-300">{KEYBIND_LABELS[action]}</span>
                      <button
                        type="button"
                        onClick={() => setRebindingAction(active ? null : action)}
                        className={`px-2.5 py-0.5 text-[11px] font-mono-num border min-w-[78px] text-center cursor-pointer ${
                          active
                            ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                            : hasConflict
                              ? 'bg-red-950 text-red-300 border-red-400/60'
                              : 'bg-slate-950 text-cyan-300 border-white/15 hover:border-amber-400/60'
                        }`}
                      >
                        {active ? 'PRESS KEY...' : formatKeyCode(mergedBinds[action])}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
