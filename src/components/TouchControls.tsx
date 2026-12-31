'use client';

import React, { useEffect, useRef, useState } from 'react';

export type VirtualAction = 'fire' | 'ads' | 'reload' | 'jump' | 'crouch' | 'swap';

interface TouchControlsProps {
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onAction: (action: VirtualAction, pressed: boolean) => void;
}

const STICK_RADIUS = 44;

export function TouchControls({ onMove, onLook, onAction }: TouchControlsProps) {
  const [isCoarse, setIsCoarse] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const movePointerId = useRef<number | null>(null);
  const moveOrigin = useRef({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(pointer: coarse)');
    const sync = () => setIsCoarse(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  if (!isCoarse) return null;

  const handleMoveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== null) return;
    movePointerId.current = e.pointerId;
    moveOrigin.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleMoveMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== e.pointerId) return;
    const rawX = e.clientX - moveOrigin.current.x;
    const rawY = e.clientY - moveOrigin.current.y;
    const dist = Math.hypot(rawX, rawY);
    const scale = dist > STICK_RADIUS ? STICK_RADIUS / dist : 1;
    const x = rawX * scale;
    const y = rawY * scale;
    setKnob({ x, y });
    // Screen up (-y) maps to forward (+1) in engine virtual move axis.
    onMove(x / STICK_RADIUS, -y / STICK_RADIUS);
  };

  const handleMoveUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (movePointerId.current !== e.pointerId) return;
    movePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    onLook(dx * 2.2, dy * 2.2);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  const bindAction = (action: VirtualAction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      onAction(action, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onAction(action, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onAction(action, false);
    },
  });

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none select-none touch-none"
      aria-label="Touch controls"
    >
      {/* Right-half look pad */}
      <div
        className="absolute inset-y-0 right-0 w-1/2 pointer-events-auto"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
      />

      {/* Left virtual movement stick */}
      <div
        className="absolute bottom-8 left-6 w-28 h-28 rounded-full border border-white/25 bg-black/30 backdrop-blur-sm pointer-events-auto flex items-center justify-center"
        onPointerDown={handleMoveDown}
        onPointerMove={handleMoveMove}
        onPointerUp={handleMoveUp}
        onPointerCancel={handleMoveUp}
      >
        <div
          className="w-12 h-12 rounded-full border border-amber-300/70 bg-amber-400/30 shadow-md"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Right action cluster */}
      <div className="absolute bottom-8 right-5 flex flex-col items-end gap-2.5 pointer-events-auto">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="w-12 h-12 rounded-full border border-white/25 bg-black/45 text-[10px] font-bold tracking-wider text-white/90 active:bg-white/25"
            {...bindAction('swap')}
          >
            SWAP
          </button>
          <button
            type="button"
            className="w-12 h-12 rounded-full border border-white/25 bg-black/45 text-[10px] font-bold tracking-wider text-white/90 active:bg-white/25"
            {...bindAction('reload')}
          >
            RLD
          </button>
          <button
            type="button"
            className="w-12 h-12 rounded-full border border-white/25 bg-black/45 text-[10px] font-bold tracking-wider text-white/90 active:bg-white/25"
            {...bindAction('crouch')}
          >
            CRCH
          </button>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="w-14 h-14 rounded-full border border-cyan-300/40 bg-black/45 text-[11px] font-bold tracking-wider text-cyan-200 active:bg-cyan-500/35"
            {...bindAction('jump')}
          >
            JUMP
          </button>
          <button
            type="button"
            className="w-14 h-14 rounded-full border border-amber-300/50 bg-black/45 text-[11px] font-bold tracking-wider text-amber-200 active:bg-amber-500/35"
            {...bindAction('ads')}
          >
            ADS
          </button>
          <button
            type="button"
            className="w-18 h-18 rounded-full border-2 border-red-400/75 bg-red-600/45 text-xs font-extrabold tracking-widest text-white active:bg-red-500/70"
            {...bindAction('fire')}
          >
            FIRE
          </button>
        </div>
      </div>
    </div>
  );
}
