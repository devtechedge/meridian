'use client';

import { SquadOrderId } from '../game/types';

interface RadialOrderWheelProps {
  visible: boolean;
  onIssueOrder: (order: SquadOrderId) => void;
  onClose: () => void;
}

const ORDERS: Array<{ id: SquadOrderId; label: string; hint: string }> = [
  { id: 'push', label: 'Push', hint: 'Advance' },
  { id: 'hold', label: 'Hold', hint: 'Anchor' },
  { id: 'flank_left', label: 'Flank L', hint: 'West lane' },
  { id: 'flank_right', label: 'Flank R', hint: 'East lane' },
  { id: 'regroup', label: 'Regroup', hint: 'On me' },
  { id: 'suppress', label: 'Suppress', hint: 'Pin fire' },
];

export function RadialOrderWheel({ visible, onIssueOrder, onClose }: RadialOrderWheelProps) {
  if (!visible) return null;
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/35"
      onClick={onClose}
    >
      <div
        className="bg-[#0B0F16]/94 border border-cyan-400/50 p-4 clip-tac flex flex-col gap-3 w-72"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center text-xs font-display font-bold tracking-widest text-cyan-300 uppercase">
          Squad Tactical Orders
        </div>
        <div className="grid grid-cols-2 gap-2">
          {ORDERS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                onIssueOrder(o.id);
                onClose();
              }}
              className="px-3 py-2 bg-slate-900/85 hover:bg-cyan-500/25 border border-white/15 hover:border-cyan-400 text-left cursor-pointer transition-colors"
            >
              <div className="font-display text-sm font-bold text-white uppercase">{o.label}</div>
              <div className="text-[10px] font-mono-num text-slate-400 uppercase">{o.hint}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
