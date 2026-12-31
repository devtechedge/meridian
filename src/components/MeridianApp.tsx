'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from '../game/core/GameEngine';
import { MAP_LIST } from '../game/data/maps';
import {
  applyMatchToProfile,
  applyPrestigeReset,
  createDefaultProfile,
  loadProfile,
  resetCareerProfile,
  saveProfile,
  upsertRangeBestScore,
} from '../game/storage/Persistence';
import { FullMatchReplay } from '../game/core/ReplayTheater';
import {
  AppScreen,
  BotDifficulty,
  GameHUDState,
  GameMode,
  LoadoutSlot,
  MapId,
  MatchSummaryData,
  SavedProfile,
  ScorestreakId,
  UserSettings,
} from '../game/types';
import { BarracksModal } from './BarracksModal';
import { GameHUD } from './GameHUD';
import { GunsmithModal } from './GunsmithModal';
import { KillcamBar } from './KillcamBar';
import { MainMenu } from './MainMenu';
import { MatchSummary } from './MatchSummary';
import { PauseOverlay } from './PauseOverlay';
import { RadialOrderWheel } from './RadialOrderWheel';
import { ReplayModal } from './ReplayModal';
import { Scoreboard } from './Scoreboard';
import { SearchBuyOverlay } from './SearchBuyOverlay';
import { SettingsModal } from './SettingsModal';
import { TouchControls, VirtualAction } from './TouchControls';

export function MeridianApp() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [profile, setProfile] = useState<SavedProfile>(createDefaultProfile);
  const [screen, setScreen] = useState<AppScreen>('menu');
  const [previousScreen, setPreviousScreen] = useState<AppScreen>('menu');
  const [selectedMap, setSelectedMap] = useState<MapId>('drydock');
  const [selectedMode, setSelectedMode] = useState<GameMode>('TDM');
  const [selectedDifficulty, setSelectedDifficulty] = useState<BotDifficulty>('regular');
  const [hud, setHud] = useState<GameHUDState | null>(null);
  const [paused, setPaused] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [summary, setSummary] = useState<MatchSummaryData | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showReplay, setShowReplay] = useState(false);
  const [loadedReplay, setLoadedReplay] = useState<FullMatchReplay | null>(null);
  const [showOrders, setShowOrders] = useState(false);

  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const isModal = screen === 'gunsmith' || screen === 'barracks' || screen === 'settings';
    engineRef.current?.setModalOpen(isModal);
  }, [screen]);

  useEffect(() => {
    const stateMap: Record<AppScreen, string> = {
      menu: 'title',
      gunsmith: 'gunsmith',
      barracks: 'barracks',
      settings: 'settings',
      paused: 'paused',
      summary: 'gameover',
      playing: hud?.mode === 'RANGE' ? 'range' : 'playing',
    };
    document.body.dataset.state = stateMap[screen];
  }, [screen, hud?.mode]);

  const persistProfile = useCallback(
    (next: SavedProfile) => {
      const res = saveProfile(next);
      if (!res.ok) {
        showToast(res.error ? `Save failed: ${res.error}` : 'Unable to save profile.');
      }
    },
    [showToast]
  );

  // Mount GameEngine once and hydrate saved profile from localStorage
  useEffect(() => {
    if (!canvasMountRef.current) return;
    const active = loadProfile();
    profileRef.current = active;
    queueMicrotask(() => setProfile(active));

    const engine = new GameEngine(
      canvasMountRef.current,
      {
        mode: 'TDM',
        mapId: 'drydock',
        difficulty: 'regular',
        loadout: active.loadouts[active.activeLoadoutIndex],
      },
      active.settings,
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onMatchEnd: (matchSummary, weaponKillsDelta, weaponStatsDelta) => {
          const replay = engine.getLastMatchReplay();
          const { profile: updatedBase, newlyCompletedChallenges, challengeXpAwarded, dailyXpAwarded } =
            applyMatchToProfile(profileRef.current, matchSummary, weaponKillsDelta, weaponStatsDelta);
          const updated: SavedProfile = replay
            ? {
                ...updatedBase,
                savedReplays: [
                  {
                    id: replay.id,
                    mode: replay.mode,
                    mapId: replay.mapId,
                    dateIso: replay.dateIso,
                    durationSec: replay.durationSec,
                    playerKills: replay.playerKills,
                    playerDeaths: replay.playerDeaths,
                    victory: replay.victory,
                  },
                  ...(updatedBase.savedReplays ?? []).filter((r) => r.id !== replay.id),
                ].slice(0, 5),
              }
            : updatedBase;
          profileRef.current = updated;
          setProfile(updated);
          persistProfile(updated);
          if (newlyCompletedChallenges.length > 0) {
            showToast(
              `Challenge complete (+${challengeXpAwarded} XP): ${newlyCompletedChallenges[0].label}`
            );
          } else if (dailyXpAwarded > 0) {
            showToast(`Daily contract complete (+${dailyXpAwarded} XP)`);
          }
          engine.setCareerInfo(updated.callsign, updated.career.rank, updated.career.xp, updated.career.weaponKills);
          setSummary({
            ...matchSummary,
            newlyCompletedChallenges,
            challengeXpAwarded,
          });
          setLoadedReplay(replay);
          setScreen('summary');
          setPaused(false);
        },
        onRangeDrillComplete: (result) => {
          const { profile: updated, isNewBest } = upsertRangeBestScore(profileRef.current, result);
          if (isNewBest) {
            profileRef.current = updated;
            setProfile(updated);
            persistProfile(updated);
            showToast(`New ${result.drillId.toUpperCase()} Best: ${result.score} PTS (${result.accuracyPct}%)`);
          }
        },
        onPauseChange: (isPaused) => {
          setPaused(isPaused);
          if (isPaused) setScreen('paused');
          else setScreen('playing');
        },
        onNotification: (msg) => showToast(msg),
      }
    );

    engine.setCareerInfo(active.callsign, active.career.rank, active.career.xp, active.career.weaponKills);
    engineRef.current = engine;

    // Support ?autostart=1 for instant gameplay entry
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      engine.startMatch({
        mode: 'TDM',
        mapId: 'drydock',
        difficulty: 'regular',
        loadout: active.loadouts[active.activeLoadoutIndex],
      });
      queueMicrotask(() => setScreen('playing'));
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [showToast, persistProfile]);

  const closeModal = useCallback(() => {
    setScreen(previousScreen);
  }, [previousScreen]);

  // Tab scoreboard listener + window blur reset + Escape modal dismissal + Enter/Space quick start on menu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && (screen === 'gunsmith' || screen === 'barracks' || screen === 'settings')) {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.code === 'Tab' && screen === 'playing') {
        e.preventDefault();
        setShowScoreboard(true);
      } else if (screen === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        engineRef.current?.startMatch({
          mode: selectedMode,
          mapId: selectedMap,
          difficulty: selectedDifficulty,
          loadout: profileRef.current.loadouts[profileRef.current.activeLoadoutIndex],
        });
        setSummary(null);
        setScreen('playing');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        setShowScoreboard(false);
      }
    };
    const onWindowBlur = () => {
      setShowScoreboard(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [screen, closeModal, selectedMap, selectedMode, selectedDifficulty]);

  const handleSelectMap = useCallback((id: MapId) => {
    setSelectedMap(id);
    engineRef.current?.playUiCue('confirm');
    engineRef.current?.enterMenuShowcase(id, profileRef.current.loadouts[profileRef.current.activeLoadoutIndex]);
  }, []);

  const handleDeploy = useCallback(
    (overrideMode?: GameMode, overrideMap?: MapId) => {
      const mode = overrideMode ?? selectedMode;
      const mapId = overrideMap ?? selectedMap;
      if (typeof document !== 'undefined') {
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      engineRef.current?.playUiCue('confirm');
      setSummary(null);
      setPaused(false);
      setShowScoreboard(false);
      setScreen('playing');
      engineRef.current?.startMatch({
        mode,
        mapId,
        difficulty: selectedDifficulty,
        loadout: profileRef.current.loadouts[profileRef.current.activeLoadoutIndex],
      });
    },
    [selectedMap, selectedMode, selectedDifficulty]
  );

  const handleReturnMenu = useCallback(() => {
    setPaused(false);
    setSummary(null);
    setShowScoreboard(false);
    setScreen('menu');
    engineRef.current?.enterMenuShowcase(
      selectedMap,
      profileRef.current.loadouts[profileRef.current.activeLoadoutIndex]
    );
  }, [selectedMap]);

  const handleUpdateLoadout = useCallback(
    (idx: number, next: LoadoutSlot) => {
      const prev = profileRef.current;
      const loadouts: [LoadoutSlot, LoadoutSlot, LoadoutSlot] = [...prev.loadouts] as [
        LoadoutSlot,
        LoadoutSlot,
        LoadoutSlot,
      ];
      loadouts[idx] = next;
      const updated: SavedProfile = { ...prev, loadouts };
      profileRef.current = updated;
      setProfile(updated);
      persistProfile(updated);
      if (screen === 'menu' || screen === 'gunsmith') {
        engineRef.current?.enterMenuShowcase(selectedMap, loadouts[updated.activeLoadoutIndex]);
      }
    },
    [screen, selectedMap, persistProfile]
  );

  const handleSelectSlot = useCallback(
    (idx: number) => {
      const prev = profileRef.current;
      const updated: SavedProfile = { ...prev, activeLoadoutIndex: idx };
      profileRef.current = updated;
      setProfile(updated);
      persistProfile(updated);
      if (screen === 'menu' || screen === 'gunsmith') {
        engineRef.current?.enterMenuShowcase(selectedMap, updated.loadouts[idx]);
      }
    },
    [screen, selectedMap, persistProfile]
  );

  const handleUpdateSettings = useCallback(
    (next: UserSettings) => {
      const prev = profileRef.current;
      const updated: SavedProfile = { ...prev, settings: next };
      profileRef.current = updated;
      setProfile(updated);
      persistProfile(updated);
      engineRef.current?.updateSettings(next);
    },
    [persistProfile]
  );

  const handleResetAllSettings = useCallback(() => {
    const defaults = createDefaultProfile().settings;
    handleUpdateSettings(defaults);
    showToast('All settings restored to defaults.');
  }, [handleUpdateSettings, showToast]);

  const handleUpdateCallsign = useCallback(
    (callsign: string) => {
      const prev = profileRef.current;
      const updated: SavedProfile = { ...prev, callsign };
      profileRef.current = updated;
      setProfile(updated);
      persistProfile(updated);
      engineRef.current?.setCareerInfo(callsign, updated.career.rank, updated.career.xp, updated.career.weaponKills);
    },
    [persistProfile]
  );

  const handleResetCareer = useCallback(() => {
    const fresh = resetCareerProfile(profileRef.current);
    setProfile(fresh);
    profileRef.current = fresh;
    engineRef.current?.setCareerInfo(fresh.callsign, fresh.career.rank, fresh.career.xp, fresh.career.weaponKills);
    showToast('Career stats cleared. Loadouts and settings preserved.');
  }, [showToast]);

  const openModal = useCallback(
    (target: AppScreen) => {
      engineRef.current?.playUiCue('confirm');
      setPreviousScreen(screen === 'paused' ? 'paused' : 'menu');
      setScreen(target);
    },
    [screen]
  );

  const handleNextMap = () => {
    const idx = MAP_LIST.findIndex((m) => m.id === selectedMap);
    const next = MAP_LIST[(idx + 1) % MAP_LIST.length].id;
    setSelectedMap(next);
    handleDeploy(selectedMode, next);
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090C11]">
      {/* Isolated Full-Viewport WebGL Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* Transient Announcer Toast */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none bg-[#090C11]/92 border border-amber-500/50 px-5 py-1.5 font-display text-sm font-bold tracking-widest text-amber-300 uppercase">
          {toast}
        </div>
      )}

      {/* Main Menu Overlay */}
      {screen === 'menu' && (
        <MainMenu
          profile={profile}
          selectedMap={selectedMap}
          selectedMode={selectedMode}
          selectedDifficulty={selectedDifficulty}
          onSelectMap={handleSelectMap}
          onSelectMode={(m) => {
            setSelectedMode(m);
            engineRef.current?.playUiCue('confirm');
          }}
          onSelectDifficulty={(d) => {
            setSelectedDifficulty(d);
            engineRef.current?.playUiCue('hover');
          }}
          onDeploy={() => handleDeploy()}
          onOpenGunsmith={() => openModal('gunsmith')}
          onOpenRange={() => handleDeploy('RANGE', selectedMap)}
          onOpenBarracks={() => openModal('barracks')}
          onOpenSettings={() => openModal('settings')}
          onHoverCue={() => engineRef.current?.playUiCue('hover')}
        />
      )}

      {/* Active Gameplay HUD */}
      {(screen === 'playing' || screen === 'paused') && hud && !hud.killcam?.active && (
        <GameHUD
          hud={hud}
          showTelemetry={profile.settings.showTelemetry}
          crosshair={profile.settings.crosshair}
          hudScale={profile.settings.hudScale}
          keybinds={profile.settings.keybinds}
          captionsEnabled={profile.settings.captionsEnabled}
          highContrastOutlines={profile.settings.highContrastOutlines}
          onTriggerStreak={(id: ScorestreakId) => engineRef.current?.triggerScorestreak(id)}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onResumePointerLock={() => engineRef.current?.requestPointerLockSafe()}
          onSkipKillcam={() => engineRef.current?.skipKillcam()}
          onSelectRangeDrill={(drillId) => engineRef.current?.setRangeDrill(drillId)}
          onResetRangeDrill={() => engineRef.current?.resetRangeDrill()}
          onOpenOrders={() => setShowOrders(true)}
        />
      )}

      {/* Search & Destroy Buy Overlay */}
      {screen === 'playing' && hud?.mode === 'SEARCH' && hud.searchState?.phase === 'buy' && (
        <SearchBuyOverlay
          visible
          round={hud.searchState.round}
          credits={hud.searchState.buyCredits}
          defuseKitOwned={hud.searchState.defuseKitOwned}
          onBuy={(itemId) => {
            const ok = engineRef.current?.purchaseSearchItem(itemId);
            showToast(ok ? `Equipped ${itemId.replace('_', ' ')}` : 'Insufficient credits or already owned');
          }}
        />
      )}

      {/* Tactical Squad Order Wheel */}
      <RadialOrderWheel
        visible={screen === 'playing' && showOrders}
        onIssueOrder={(order) => {
          engineRef.current?.issueSquadOrder(order);
          showToast(`Squad order: ${order.replace('_', ' ').toUpperCase()}`);
          setShowOrders(false);
        }}
        onClose={() => setShowOrders(false)}
      />

      {/* Mobile Touch Controls (auto-hidden on fine-pointer desktops) */}
      {screen === 'playing' && !hud?.killcam?.active && (
        <TouchControls
          onMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
          onLook={(dx, dy) => engineRef.current?.addVirtualLook(dx, dy)}
          onAction={(action: VirtualAction, pressed: boolean) =>
            engineRef.current?.setVirtualAction(action, pressed)
          }
        />
      )}

      {/* Killcam Replay Banner */}
      {screen === 'playing' && hud?.killcam?.active && (
        <KillcamBar
          killcam={hud.killcam}
          keybinds={profile.settings.keybinds}
          onSkip={() => engineRef.current?.skipKillcam()}
        />
      )}

      {/* Scoreboard (Tab Hold) */}
      {screen === 'playing' && hud && (
        <Scoreboard
          visible={showScoreboard}
          mode={hud.mode}
          scoreHelio={hud.scoreHelio}
          scoreBrine={hud.scoreBrine}
          entries={hud.scoreboard}
          colorblindMode={profile.settings.colorblindMode}
        />
      )}

      {/* Pause Overlay */}
      <PauseOverlay
        visible={screen === 'paused' && paused}
        keybinds={profile.settings.keybinds}
        matchContext={
          hud
            ? {
                mapName:
                  hud.mapId === 'range'
                    ? 'FIRING RANGE'
                    : (MAP_LIST.find((m) => m.id === hud.mapId)?.name ?? hud.mapId.toUpperCase()),
                mode: hud.mode,
                scoreLabel:
                  hud.mode === 'SURVIVAL'
                    ? `WAVE ${hud.wave}`
                    : hud.mode === 'RANGE'
                      ? undefined
                      : `${hud.scoreHelio} — ${hud.scoreBrine}`,
                timeLabel:
                  hud.mode === 'RANGE' || hud.mode === 'SURVIVAL'
                    ? undefined
                    : `${Math.max(0, Math.floor(hud.timeRemainingSec / 60))}:${String(
                        Math.max(0, Math.floor(hud.timeRemainingSec % 60))
                      ).padStart(2, '0')}`,
              }
            : undefined
        }
        onHoverCue={() => engineRef.current?.playUiCue('hover')}
        onResume={() => engineRef.current?.resumeFromOverlay()}
        onRestart={() => handleDeploy()}
        onOpenSettings={() => openModal('settings')}
        onReturnMenu={handleReturnMenu}
      />

      {/* Gunsmith Modal */}
      <GunsmithModal
        visible={screen === 'gunsmith'}
        loadouts={profile.loadouts}
        activeIndex={profile.activeLoadoutIndex}
        weaponKills={profile.career.weaponKills}
        onSelectSlot={handleSelectSlot}
        onUpdateLoadout={handleUpdateLoadout}
        onOpenRange={() => handleDeploy('RANGE', selectedMap)}
        onClose={closeModal}
      />

      {/* Barracks Modal */}
      <BarracksModal
        visible={screen === 'barracks'}
        profile={profile}
        onUpdateCallsign={handleUpdateCallsign}
        onResetCareer={handleResetCareer}
        onPrestige={() => {
          const updated = applyPrestigeReset(profileRef.current);
          profileRef.current = updated;
          setProfile(updated);
          persistProfile(updated);
          showToast(`Entered Prestige ${updated.career.prestige ?? 1}`);
        }}
        onOpenReplay={() => setShowReplay(true)}
        onClose={closeModal}
      />

      {/* Full-Match Replay Theater */}
      <ReplayModal
        visible={showReplay}
        replay={loadedReplay}
        onImportReplay={(r) => {
          setLoadedReplay(r);
          showToast(`Loaded replay (${r.frames.length} keyframes)`);
        }}
        onClose={() => setShowReplay(false)}
      />

      {/* Settings Modal */}
      <SettingsModal
        visible={screen === 'settings'}
        settings={profile.settings}
        onChange={handleUpdateSettings}
        onResetAllSettings={handleResetAllSettings}
        onClose={closeModal}
      />

      {/* Match Summary */}
      {screen === 'summary' && summary && (
        <MatchSummary
          summary={summary}
          onHoverCue={() => engineRef.current?.playUiCue('hover')}
          onRematch={() => handleDeploy()}
          onNextMap={handleNextMap}
          onReturnMenu={handleReturnMenu}
        />
      )}
    </main>
  );
}
