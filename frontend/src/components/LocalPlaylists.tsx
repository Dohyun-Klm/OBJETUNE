import React, { useEffect, useRef, useState } from 'react';
import type { Playlist } from '../types';
import { createPlaylist, getPlaylists } from '../services/tauriApi';
import './LocalPlaylists.css';

export type PlaylistLink = Pick<Playlist, 'id' | 'name'>;

const recentKey = 'recent-playlist-ids';

function recentPlaylists(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

export function rememberPlaylist(id: string) {
  try {
    localStorage.setItem(recentKey, JSON.stringify([id, ...recentPlaylists().filter(item => item !== id)].slice(0, 10)));
  } catch {
    // Playlist saving also works when localStorage is unavailable.
  }
}

export function playlistAddSummary(total: number, added: number) {
  const skipped = total - added;
  return added + '곡 추가' + (skipped > 0 ? ' · 이미 있는 ' + skipped + '곡 건너뜀' : '');
}

export function LocalPlaylists({ addition, onOpen, onClose }: {
  addition?: { title: string; onAdd: (id: string) => Promise<void>; excludeId?: string };
  onOpen?: (playlist: PlaylistLink) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const [playlists, setPlaylists] = useState<PlaylistLink[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [recent] = useState(recentPlaylists);
  const [selectedId, setSelectedId] = useState('');
  const title = addition ? '플레이리스트에 추가' : '내 플레이리스트';

  useEffect(() => {
    panel.current?.focus();
    let active = true;
    getPlaylists().then(items => {
      if (active) {
        setPlaylists(items);
        setLoaded(true);
      }
    }).catch(() => {
      if (active) setStatus('플레이리스트를 불러오지 못했습니다.');
    });
    return () => { active = false; };
  }, []);

  const items = playlists.filter(list => list.id !== addition?.excludeId
    && list.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  if (addition) {
    const order = new Map(recent.map((id, index) => [id, index]));
    items.sort((a, b) => (order.get(a.id) ?? recent.length) - (order.get(b.id) ?? recent.length));
  }
  const selected = items.find(list => list.id === selectedId) ?? items[0];

  async function save(action: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await action();
    } catch {
      setStatus('변경을 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={panel} tabIndex={-1} id="local-playlists" className="vw-local-playlists" aria-label={title}
      onKeyDown={event => { if (event.key === 'Escape' && !busy) { event.stopPropagation(); onClose(); } }}>
      <header className="vw-local-playlists__row vw-local-playlists__heading">
        <h2>{title}</h2>
        <button type="button" className="vw-card-action" aria-label="닫기" disabled={busy} onClick={onClose}>×</button>
      </header>
      {addition && <p className="vw-local-playlists__selection">{addition.title}</p>}
      <input type="search" className="vw-search-bar__input" value={query} onChange={event => setQuery(event.target.value)}
        aria-label="플레이리스트 이름 검색" placeholder="플레이리스트 이름 검색" disabled={busy} />
      {items.length > 0 && (addition ? (
        <form onSubmit={event => {
          event.preventDefault();
          if (!selected || busy) return;
          void save(async () => {
            await addition.onAdd(selected.id);
            rememberPlaylist(selected.id);
          });
        }}>
          <select className="vw-search-bar__filter" aria-label="플레이리스트 선택" value={selected?.id ?? ''}
            disabled={busy} onChange={event => setSelectedId(event.target.value)}>
            {items.map(list => <option key={list.id} value={list.id}>{list.name}{recent.includes(list.id) ? ' · 최근' : ''}</option>)}
          </select>
          <button type="submit" className="vw-search-bar__submit" disabled={busy}>추가</button>
        </form>
      ) : (
        <ul className="vw-local-playlists__links">
          {items.map(list => <li key={list.id}>
            <button type="button" className="vw-search-bar__submit" disabled={busy} onClick={() => onOpen?.(list)}>{list.name}</button>
          </li>)}
        </ul>
      ))}
      {loaded && !items.length && <p>{query.trim() ? '일치하는 플레이리스트가 없습니다.' : '선택할 플레이리스트가 없습니다.'}</p>}
      <form onSubmit={event => {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed || busy) return;
        void save(async () => {
          const id = await createPlaylist(trimmed);
          const created = { id, name: trimmed };
          if (onOpen) onOpen(created);
          else {
            setPlaylists(items => [created, ...items]);
            setName('');
            setQuery('');
            setSelectedId(id);
          }
        });
      }}>
        <input className="vw-search-bar__input" value={name} onChange={event => setName(event.target.value)}
          aria-label="새 플레이리스트 이름" placeholder="새 플레이리스트 이름" disabled={busy} />
        <button type="submit" className="vw-search-bar__submit" disabled={!name.trim() || busy}>만들기</button>
      </form>
      {status && <p role="alert">{status}</p>}
    </section>
  );
}
