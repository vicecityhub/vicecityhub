import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Background, BackgroundVariant, ConnectionMode, Controls, MiniMap, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow } from '@xyflow/react';
import type { Connection } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { createLink, deleteLink, moveCard, relabelLink } from '../../lib/investigationsApi';
import { NODE_H, NODE_W, hasLink, clampBoard } from '../../lib/investigations';
import type { BoardLink, EvidenceItem } from '../../lib/investigations';
import EvidenceNode from './EvidenceNode';
import type { EvidenceFlowNode } from './EvidenceNode';
import StringEdge, { STRING_RED } from './StringEdge';
import type { StringFlowEdge } from './StringEdge';
import LabelDialog from './LabelDialog';
import { openSignIn } from './shared';
import type { Notify } from './shared';

const nodeTypes = { evidence: EvidenceNode };
const edgeTypes = { string: StringEdge };

interface Props {
  items: EvidenceItem[];
  links: BoardLink[];
  caseId: string;
  userId: string | null;
  shieldedIds: Set<string>;
  selectedId: string | null;
  focusId: string | null;
  onSelect: (id: string | null) => void;
  onMoved: (id: string, x: number, y: number) => void;
  onLinkAdded: (l: BoardLink) => void;
  onLinkChanged: (l: BoardLink) => void;
  onLinkRemoved: (id: string) => void;
  notify: Notify;
}

type Dialog = { kind: 'new'; from: string; to: string } | { kind: 'edit'; link: BoardLink } | null;

/** Which sides of two cards a string should use, so it leaves the card facing its target. */
export function sidesFor(a: { x: number; y: number }, b: { x: number; y: number }): { s: string; t: string } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) * (NODE_H / NODE_W) > Math.abs(dy)) return dx >= 0 ? { s: 'r', t: 'l' } : { s: 'l', t: 'r' };
  return dy >= 0 ? { s: 'b', t: 't' } : { s: 't', t: 'b' };
}

function Board(p: Props) {
  const { items, links, caseId, userId, shieldedIds, selectedId, focusId, onSelect, onMoved, onLinkAdded, onLinkChanged, onLinkRemoved, notify } = p;
  const rf = useReactFlow();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<EvidenceFlowNode>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const linksRef = useRef(links);
  linksRef.current = links;

  // rebuild the cards whenever the case data changes (positions come from the parent: it is the source of truth)
  useEffect(() => {
    setNodes(items.map((it) => ({
      id: it.id, type: 'evidence' as const, position: { x: it.coords_x, y: it.coords_y },
      data: { item: it, shielded: shieldedIds.has(it.id), mine: !!userId && it.author_id === userId }, selected: it.id === selectedId,
    })));
  }, [items, shieldedIds, userId, selectedId, setNodes]);

  const askEdit = useCallback((id: string) => {
    const link = linksRef.current.find((l) => l.id === id);
    if (link) setDialog({ kind: 'edit', link });
  }, []);
  const askRemove = useCallback(async (id: string) => {
    if (!window.confirm('Cut this red string? The two clues stay on the board.')) return;
    try { await deleteLink(id); onLinkRemoved(id); notify('ok', 'String cut.'); }
    catch (e: any) { notify('error', e.message); }
  }, [onLinkRemoved, notify]);

  const edges = useMemo<StringFlowEdge[]>(() => {
    const pos = new Map(items.map((i) => [i.id, { x: i.coords_x, y: i.coords_y }]));
    const out: StringFlowEdge[] = [];
    for (const l of links) {
      const a = pos.get(l.from_item_id);
      const b = pos.get(l.to_item_id);
      if (!a || !b) continue;
      const side = sidesFor(a, b);
      out.push({
        id: l.id, type: 'string', source: l.from_item_id, target: l.to_item_id, sourceHandle: side.s, targetHandle: side.t,
        data: { label: l.label, mine: !!userId && l.author_id === userId, onEdit: askEdit, onRemove: askRemove },
        style: { stroke: STRING_RED },
      });
    }
    return out;
  }, [items, links, userId, askEdit, askRemove]);

  const onNodeDragStop = useCallback(async (_e: unknown, node: EvidenceFlowNode) => {
    const before = itemsRef.current.find((i) => i.id === node.id);
    if (!before) return;
    const x = Math.round(clampBoard(node.position.x));
    const y = Math.round(clampBoard(node.position.y));
    if (x === before.coords_x && y === before.coords_y) return;
    if (!userId) {
      setNodes((ns) => ns.map((n) => (n.id === node.id ? { ...n, position: { x: before.coords_x, y: before.coords_y } } : n)));
      openSignIn();
      return;
    }
    onMoved(node.id, x, y); // optimistic
    try { await moveCard(node.id, x, y); }
    catch (e: any) { onMoved(node.id, before.coords_x, before.coords_y); notify('error', e.message); } // roll back
  }, [userId, onMoved, notify, setNodes]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    if (!userId) return openSignIn();
    if (hasLink(linksRef.current, c.source, c.target)) return notify('error', 'Those two clues are already tied together.');
    setDialog({ kind: 'new', from: c.source, to: c.target });
  }, [userId, notify]);

  const submitDialog = async (label: string) => {
    const d = dialog;
    setDialog(null);
    if (!d || !userId) return;
    try {
      if (d.kind === 'new') { onLinkAdded(await createLink(caseId, d.from, d.to, label, userId)); notify('ok', 'Red string tied.'); }
      else { onLinkChanged({ ...d.link, label: await relabelLink(d.link.id, label) }); notify('ok', 'String relabeled.'); }
    } catch (e: any) { notify('error', e.message); }
  };

  // bring a freshly added or deep-linked card into view
  useEffect(() => {
    if (!focusId) return;
    const t = window.setTimeout(() => { rf.fitView({ nodes: [{ id: focusId }], duration: 500, maxZoom: 1, padding: 0.6 }); }, 60);
    return () => window.clearTimeout(t);
  }, [focusId, rf]);

  return (
    <>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange} onNodeDragStop={onNodeDragStop} onConnect={onConnect}
        onNodeClick={(_e, n) => onSelect(n.id)} onPaneClick={() => onSelect(null)}
        connectionMode={ConnectionMode.Loose} forceColorMode="dark" nodeDragThreshold={3}
        fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} minZoom={0.1} maxZoom={2}
        deleteKeyCode={null} nodesConnectable={true} proOptions={{ hideAttribution: true }}
        connectionLineStyle={{ stroke: STRING_RED, strokeWidth: 2.5 }}
        aria-label="Evidence board. Drag cards to move them, drag from a pin to another card to tie a string."
      >
        <Background variant={BackgroundVariant.Dots} gap={28} size={1.6} color="rgba(255,255,255,0.14)" />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable nodeColor="#ef4444" maskColor="rgba(0,0,0,0.65)" style={{ background: '#0b0912' }} />
      </ReactFlow>
      {dialog && (
        <LabelDialog
          title={dialog.kind === 'new' ? 'What ties these two together?' : 'Rename this string'}
          hint="A few words. This is the label other detectives read on the string."
          initial={dialog.kind === 'edit' ? dialog.link.label : ''}
          confirmText={dialog.kind === 'new' ? 'Tie it' : 'Save'}
          onSubmit={submitDialog} onCancel={() => setDialog(null)}
        />
      )}
    </>
  );
}

/** The corkboard. Wrapped in its own provider so the page can mount several without sharing a viewport. */
export default function EvidenceBoard(props: Props) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}
