import { useEffect, useState } from 'react';
import { fetchDetective } from '../../lib/investigationsApi';
import { badgeFor, badgeProgress } from '../../lib/investigations';
import type { Detective } from '../../lib/investigations';
import { DetectiveBadge } from './Leaderboard';

/** Detective stats and rank badge for profile.html. Renders nothing until the player has filed a clue or a comment. */
export default function DetectiveCard({ userId }: { userId: string }) {
  const [d, setD] = useState<Detective | null>(null);
  useEffect(() => {
    let alive = true;
    fetchDetective(userId).then((r) => { if (alive) setD(r); }).catch(() => { if (alive) setD(null); });
    return () => { alive = false; };
  }, [userId]);
  if (!d) return null;
  const b = badgeFor(d.points);
  const stats: [string, number][] = [['Points', d.points], ['Clues', d.clues], ['Confirmed', d.confirmed_clues], ['Blueprints', d.blueprints], ['Comments', d.comments]];
  return (
    <section className="glass-card border-white/5 p-5 mb-8" aria-label="Detective record">
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <h2 className="font-orbitron font-bold text-sm uppercase tracking-widest text-white">Detective record</h2>
        <DetectiveBadge points={d.points} size="lg" />
        <a href="investigations.html" className="ml-auto text-xs font-bold uppercase tracking-wider text-neonCyan hover:underline">Open the board</a>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-3">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded border border-white/10 p-3 text-center">
            <div className="font-orbitron font-bold text-lg" style={{ color: b.color }}>{v}</div>
            <div className="font-rajdhani text-xs uppercase tracking-wider text-gray-400">{k}</div>
          </div>
        ))}
      </div>
      <div className="h-2 rounded bg-white/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(badgeProgress(d.points) * 100)} aria-label="Progress to the next rank">
        <div className="h-full" style={{ width: `${Math.round(badgeProgress(d.points) * 100)}%`, background: b.color }} />
      </div>
      <p className="mt-1 font-rajdhani text-xs text-gray-400">{b.next === null ? 'Top rank. Go outside.' : `${b.next - d.points} points to the next rank.`}</p>
    </section>
  );
}
