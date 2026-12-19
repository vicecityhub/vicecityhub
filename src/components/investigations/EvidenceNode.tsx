import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import { isEvidenceUrl, netVotes, tagMeta, typeMeta } from '../../lib/investigations';
import type { EvidenceItem } from '../../lib/investigations';

export interface EvidenceNodeData extends Record<string, unknown> {
  item: EvidenceItem;
  shielded: boolean;
  mine: boolean;
}
export type EvidenceFlowNode = Node<EvidenceNodeData, 'evidence'>;

const HANDLES: { id: string; pos: Position }[] = [
  { id: 't', pos: Position.Top }, { id: 'r', pos: Position.Right }, { id: 'b', pos: Position.Bottom }, { id: 'l', pos: Position.Left },
];

/** One pinned clue. Four pins (top/right/bottom/left) so a red string can leave from whichever side faces its target. */
function EvidenceNodeView({ data, selected }: NodeProps<EvidenceFlowNode>) {
  const { item, shielded, mine } = data;
  const tag = tagMeta(item.verification_tag);
  const type = typeMeta(item.item_type);
  const net = netVotes(item);
  const thumb = isEvidenceUrl(item.media_url) ? item.media_url : null;
  return (
    <div
      className={`relative w-[260px] rounded-lg border-2 bg-[#12101c]/95 shadow-[0_6px_18px_rgba(0,0,0,0.6)] ${selected ? 'border-neonCyan shadow-[0_0_18px_rgba(0,255,255,0.45)]' : 'border-white/20 hover:border-neonPink/70'}`}
      style={{ minHeight: 190 }}
    >
      <span aria-hidden="true" className="absolute -top-2 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-red-500 border-2 border-black shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
      {HANDLES.map((h) => (
        <Handle key={h.id} id={h.id} type="source" position={h.pos} className="!w-3 !h-3 !bg-red-500 !border-2 !border-black" />
      ))}
      <div className={`p-3 pt-4 flex flex-col gap-2 ${shielded ? 'blur-[6px] select-none' : ''}`} aria-hidden={shielded}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-orbitron font-bold uppercase tracking-wider text-micro" style={{ color: tag.color }}>{tag.short}</span>
          <span className="font-rajdhani text-micro text-gray-300 uppercase tracking-wider">{type.icon} {type.label}</span>
        </div>
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" decoding="async" draggable={false} className="w-full h-[84px] object-cover rounded border border-white/10" />
        ) : (
          <div className="w-full h-[84px] rounded border border-dashed border-white/15 flex items-center justify-center text-2xl text-white/30">{type.icon}</div>
        )}
        <h3 className="font-orbitron font-bold text-xs text-white leading-snug line-clamp-2">{item.title}</h3>
        <div className="flex items-center justify-between font-rajdhani text-xs text-gray-300">
          <span className="truncate max-w-[120px]">{item.author_name}{mine ? ' (you)' : ''}</span>
          <span className={net > 0 ? 'text-green-300' : net < 0 ? 'text-red-300' : 'text-gray-400'} title={`${item.upvotes_count} confirm, ${item.disputes_count} dispute`}>
            {item.upvotes_count} ✓ · {item.disputes_count} ✗
          </span>
        </div>
      </div>
      {shielded && (
        <div className="absolute inset-0 flex items-center justify-center text-center p-3 font-orbitron font-bold uppercase tracking-wider text-xs text-neonYellow">
          Ending spoiler. Click to open anyway.
        </div>
      )}
    </div>
  );
}

export default memo(EvidenceNodeView);
