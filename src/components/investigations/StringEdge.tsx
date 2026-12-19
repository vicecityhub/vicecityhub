import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, getBezierPath } from '@xyflow/react';
import type { Edge, EdgeProps } from '@xyflow/react';

export interface StringEdgeData extends Record<string, unknown> {
  label: string;
  mine: boolean;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
}
export type StringFlowEdge = Edge<StringEdgeData, 'string'>;

export const STRING_RED = '#ef4444';

/** A red string between two clues, with its label pinned to the middle and edit/remove for the person who tied it. */
function StringEdgeView(p: EdgeProps<StringFlowEdge>) {
  const [path, lx, ly] = getBezierPath({
    sourceX: p.sourceX, sourceY: p.sourceY, sourcePosition: p.sourcePosition,
    targetX: p.targetX, targetY: p.targetY, targetPosition: p.targetPosition, curvature: 0.35,
  });
  const d = p.data;
  return (
    <>
      <BaseEdge id={p.id} path={path} interactionWidth={22} style={{ stroke: STRING_RED, strokeWidth: p.selected ? 4 : 2.5, filter: 'drop-shadow(0 0 4px rgba(239,68,68,0.7))' }} />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan absolute flex items-center gap-1 px-2 py-1 rounded-full border border-red-500/80 bg-black/90 font-rajdhani text-xs text-white pointer-events-auto"
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
        >
          <span className="max-w-[160px] truncate">{d?.label || 'linked'}</span>
          {d?.mine && (
            <>
              <button type="button" onClick={() => d.onEdit(p.id)} className="inv-btn px-1 min-h-[24px] text-neonCyan hover:underline" aria-label="Rename this string">Edit</button>
              <button type="button" onClick={() => d.onRemove(p.id)} className="inv-btn px-1 min-h-[24px] text-red-300 hover:underline" aria-label="Cut this string">Cut</button>
            </>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(StringEdgeView);
