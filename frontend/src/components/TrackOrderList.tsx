import React, { useRef, useState } from 'react';
import type { Track } from '../types';

interface TrackOrderListProps {
  tracks: Track[];
  onMove?: (source: string, target: string) => void;
  onChoose: (track: Track) => void;
  onRemove?: (track: Track) => void;
  removeLabel?: string;
  renderActions?: (track: Track) => React.ReactNode;
  activeTrackId?: string;
  busy?: boolean;
  selection?: { ids: Set<string>; toggle: (id: string) => void };
}

export function TrackOrderList({ tracks, onMove, onChoose, onRemove, removeLabel, renderActions, activeTrackId, busy, selection }: TrackOrderListProps) {
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<{ id: string; pointerId: number; startY: number; moved: boolean } | undefined>(undefined);
  const suppressClick = useRef(false);
  const [target, setTarget] = useState<string>();

  function trackAtPointer(event: React.PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (!active.moved && Math.abs(event.clientY - active.startY) < 6) return;
    active.moved = true;
    suppressClick.current = true;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-order-track]');
    const id = row && list.current?.contains(row) ? row.dataset.orderTrack : undefined;
    setTarget(id === active.id ? undefined : id);
    return id;
  }

  function clearDrag() {
    drag.current = undefined;
    setTarget(undefined);
  }

  return (
    <ol ref={list} className="vw-track-order" aria-busy={busy}>
      {tracks.map((track, index) => {
        const artwork = track.coverArtUrl || track.thumbnail;
        return (
          <li key={track.id} className="vw-session-queue__row" data-order-track={track.id}
            aria-current={track.id === activeTrackId ? 'true' : undefined}
            data-drop-target={target === track.id ? 'true' : undefined}>
            {selection && <input type="checkbox" aria-label={track.title + ' 선택'}
              checked={selection.ids.has(track.id)} disabled={busy} onChange={() => selection.toggle(track.id)} />}
            <button type="button" className="vw-session-queue__track" data-reorderable={Boolean(onMove)} disabled={busy}
              title={onMove ? '드래그 또는 Alt+↑/↓로 순서 변경' : undefined}
              aria-keyshortcuts={onMove ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
              onPointerDown={event => {
                if (event.button !== 0) return;
                suppressClick.current = false;
                if (!onMove || event.pointerType === 'touch') return;
                drag.current = { id: track.id, pointerId: event.pointerId, startY: event.clientY, moved: false };
                event.currentTarget.setPointerCapture?.(event.pointerId);
              }}
              onPointerMove={trackAtPointer}
              onPointerUp={event => {
                const active = drag.current;
                if (active?.pointerId !== event.pointerId) return;
                const id = trackAtPointer(event);
                clearDrag();
                if (id && id !== active.id) onMove?.(active.id, id);
              }}
              onPointerCancel={clearDrag}
              onLostPointerCapture={clearDrag}
              onKeyDown={event => {
                if (!onMove || !event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                event.preventDefault();
                const neighbor = tracks[index + (event.key === 'ArrowUp' ? -1 : 1)];
                if (neighbor) onMove(track.id, neighbor.id);
              }}
              onClick={event => {
                if (!event.detail || !suppressClick.current) onChoose(track);
                suppressClick.current = false;
              }}>
              <span className="vw-session-queue__art">
                {artwork && !artwork.startsWith('🎵') && <img key={artwork} src={artwork} alt="" draggable={false}
                  onError={event => { event.currentTarget.hidden = true; }} />}
              </span>
              <span className="vw-session-queue__info">
                <span className="vw-session-queue__title">{track.title}</span>
                <span className="vw-session-queue__artist">{track.artist || '아티스트 정보 없음'}</span>
              </span>
            </button>
            {renderActions?.(track)}
            {onRemove && <button type="button" className="vw-session-queue__remove" title={removeLabel}
              aria-label={track.title + ' ' + removeLabel} disabled={busy}
              onClick={() => onRemove(track)}>×</button>}
          </li>
        );
      })}
    </ol>
  );
}
