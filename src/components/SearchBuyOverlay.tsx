'use client';

import { SEARCH_SHOP_ITEMS, SearchShopItem } from '../game/modes/SearchAndDestroyMode';

interface SearchBuyOverlayProps {
  visible: boolean;
  round: number;
  credits: number;
  defuseKitOwned: boolean;
  onBuy: (itemId: SearchShopItem['id']) => void;
}

export function SearchBuyOverlay({
  visible,
  round,
  credits,
  defuseKitOwned,
  onBuy,
}: SearchBuyOverlayProps) {
  if (!visible) return null;
  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
      <div className="bg-[#090C11]/92 border border-amber-500/60 px-4 py-3 clip-tac-sm flex flex-col gap-2 min-w-[320px]">
        <div className="flex items-center justify-between text-xs font-mono-num uppercase">
          <span className="text-amber-400 font-bold">Round {round} · Buy Phase</span>
          <span className="text-cyan-300 font-semibold">{credits} CR</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {SEARCH_SHOP_ITEMS.map((item) => {
            const owned = item.id === 'defuse_kit' && defuseKitOwned;
            const canAfford = !owned && credits >= item.cost;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!canAfford}
                onClick={() => onBuy(item.id)}
                className={`px-2.5 py-1.5 border text-left text-[11px] font-mono-num transition-colors ${
                  owned
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300 cursor-default'
                    : canAfford
                      ? 'bg-slate-900/90 border-white/20 text-white hover:border-amber-400 cursor-pointer'
                      : 'bg-slate-950/70 border-white/10 text-slate-500 cursor-not-allowed'
                }`}
              >
                <div className="font-semibold">{item.label}</div>
                <div className="text-[10px] text-amber-300/90">{owned ? 'OWNED' : `${item.cost} CR`}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
