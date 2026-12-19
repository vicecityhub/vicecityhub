import { useEffect, useState } from 'react';
import { fetchLeaderboard } from '../../lib/investigationsApi';
import { badgeFor, badgeProgress, pointsLine } from '../../lib/investigations';
import type { Detective } from '../../lib/investigations';

export function DetectiveBadge({ points, size = 'sm' }: { points: number; size?: 'sm' | 'lg' }) {
  const b = badgeFor(points);
  return (
    <span className={`inline-flex items-center gap-1 rounded border font-orbitron font-bold uppercase tracking-wider ${size === 'lg' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-micro'}`} style={{ color: b.color, borderColor: b.color + '99', background: b.color + '14' }}>
      <span aria-hidden>★</span>{b.name}
    </span>
  );
}

/** Top detectives: ranked by the points the database computes (get_detective_leaderboard). Reloads whenever `refreshKey` changes. */
export default function Leaderboard({ refreshKey, currentUserId }: { refreshKey: number; currentUserId: string | null }) {
  const [rows, setRows] = useState<Detective[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setErr('');
    fetchLeaderboard(10).then((r) => { if (alive) setRows(r); }).catch((e) => { if (alive) { setErr(e.message); setRows([]); } });
    return () => { alive = false; };
  }, [refreshKey]);

  return (
    <aside className="glass-card p-5" aria-labelledby="inv-lb">
      <h2 id="inv-lb" className="font-orbitron text-lg text-neonYellow mb-1">Top Detectives</h2>
      <p className="font-rajdhani text-xs text-gray-400 mb-4">{pointsLine}</p>
      {rows === null && <p className="font-rajdhani text-sm text-gray-400">Pulling the files...</p>}
      {err && <p className="font-rajdhani text-sm text-red-300" role="alert">{err}</p>}
      {rows && rows.length === 0 && !err && <p className="font-rajdhani text-sm text-gray-300">No detectives yet. File the first clue and you get the corner office.</p>}
      <ol className="space-y-2">
        {(rows || []).map((d) => {
          const me = d.user_id === currentUserId;
          return (
            <li key={d.user_id} className={`flex items-center gap-3 rounded-lg px-3 py-2 border ${me ? 'border-neonCyan/60 bg-neonCyan/5' : 'border-white/10'}`}>
              <span className="font-orbitron text-sm text-gray-400 w-6 text-right">{d.rank_position}</span>
              <div className="min-w-0 flex-1">
                <a href={`profile.html?u=${encodeURIComponent(d.display_name)}`} className="font-rajdhani font-bold text-sm text-white hover:text-neonCyan truncate block">{d.display_name}{me ? ' (you)' : ''}</a>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <DetectiveBadge points={d.points} />
                  <span className="font-rajdhani text-micro text-gray-400">{d.confirmed_clues} confirmed · {d.blueprints} blueprint{d.blueprints === 1 ? '' : 's'} · {d.comments} comment{d.comments === 1 ? '' : 's'}</span>
                </div>
                <div className="h-1 rounded bg-white/10 mt-1.5" aria-hidden><div className="h-1 rounded bg-neonCyan" style={{ width: `${Math.round(badgeProgress(d.points) * 100)}%` }} /></div>
              </div>
              <span className="font-orbitron font-bold text-neonYellow text-sm" title="Detective points">{d.points}</span>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
