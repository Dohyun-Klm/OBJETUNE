import React from 'react';
import type { YouTubeCatalogItem } from '../services/tauriApi';

export function SearchCatalog({ items, addingAlbum, onAddAlbum, onArtist }: {
  items: YouTubeCatalogItem[];
  addingAlbum: string | null;
  onAddAlbum: (item: YouTubeCatalogItem) => void;
  onArtist: (item: YouTubeCatalogItem) => void;
}) {
  return (
    <>
      {(['album', 'artist'] as const).map(kind => {
        const results = items.filter(item => item.kind === kind);
        if (!results.length) return null;
        return (
          <section className="vw-catalog" aria-labelledby={'catalog-' + kind} key={kind}>
            <h2 id={'catalog-' + kind}>{kind === 'album' ? '앨범' : '아티스트'}</h2>
            <ul>
              {results.map(item => (
                <li className={'vw-catalog__item vw-catalog__item--' + kind} key={item.id}>
                  <div className="vw-catalog__art">
                    {item.thumbnail && <img src={item.thumbnail} alt="" loading="lazy"
                      onError={event => { event.currentTarget.hidden = true; }} />}
                  </div>
                  <h3 title={item.title}>{item.title}</h3>
                  {kind === 'album'
                    ? <button type="button" className="vw-search-bar__submit" disabled={addingAlbum !== null}
                        onClick={() => onAddAlbum(item)} aria-label={item.title + ' 앨범 전체 추가'}>
                        {addingAlbum === item.id ? '추가 중…' : '앨범 전체 추가'}
                      </button>
                    : <button type="button" className="vw-search-bar__submit" onClick={() => onArtist(item)}
                        aria-label={item.title + ' 검색'}>검색</button>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
