import { useState } from 'react';
import { Search } from 'lucide-react';
import * as api from '../lib/api';
import { formatClock } from '../lib/format';

/** Find a YouTube video by words, or pick from a Twitch channel's VODs or clips. */
export function VideoSearch({ onPick }: { onPick: (url: string) => void }) {
  const [source, setSource] = useState<'youtube' | 'twitch' | 'twitch_clips'>('youtube');
  const [text, setText] = useState('');
  const [results, setResults] = useState<api.VideoSearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError('');
    setResults(null);
    try {
      setResults((await api.searchVideos(text.trim(), source)).results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-white/[0.09] bg-[#1a1a1e] p-3">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['youtube', 'YouTube'],
            ['twitch', 'Twitch VODs'],
            ['twitch_clips', 'Twitch Clips'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={source === id}
            onClick={() => {
              setSource(id);
              setResults(null);
              setError('');
            }}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
              source === id ? 'bg-white text-[#111111]' : 'bg-[#242428] text-zinc-300 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // the surrounding form would import instead
              void run();
            }
          }}
          aria-label={
            source === 'youtube'
              ? 'Search YouTube'
              : source === 'twitch_clips'
                ? 'Twitch channel name for clips'
                : 'Twitch channel name for VODs'
          }
          placeholder={
            source === 'youtube'
              ? 'Search YouTube…'
              : source === 'twitch_clips'
                ? 'Twitch channel (clips)…'
                : 'Twitch channel (VODs)…'
          }
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#121215] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/30"
        />
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2a2a30] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#33333a] disabled:opacity-60"
        >
          <Search className="h-3.5 w-3.5" />
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      ) : null}
      {results && !results.length ? <p className="text-xs text-zinc-400">No videos found.</p> : null}

      {results?.length ? (
        <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
          {results.map((video) => (
            <li key={video.url}>
              <button
                type="button"
                disabled={video.too_long}
                onClick={() => onPick(video.url)}
                className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-white/[0.06] disabled:opacity-40"
              >
                {video.thumbnail ? (
                  <img src={video.thumbnail} alt="" loading="lazy" className="h-12 w-20 shrink-0 rounded-md object-cover" />
                ) : (
                  <span className="h-12 w-20 shrink-0 rounded-md bg-[#242428]" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-xs font-medium text-zinc-100">{video.title}</span>
                  <span className="block text-[11px] text-zinc-500">
                    {[video.channel, video.duration ? formatClock(video.duration) : null, video.too_long ? 'over 4 hours' : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
