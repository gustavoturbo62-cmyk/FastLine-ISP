import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ExternalLink,
  FileCode2,
  Link2,
  List,
  Maximize2,
  MessageSquare,
  MousePointerClick,
  Pencil,
  Play,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FlowNodeItem, FlowNodeType } from '../../lib/automationTypes.js';
import { GlobalContentModal } from '../GlobalContentModal.js';

const NODE_META: Record<
  FlowNodeType,
  { label: string; icon: typeof MessageSquare; color: string; bg: string }
> = {
  start: {
    label: 'Inicio',
    icon: Play,
    color: '#059669',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
  },
  message: {
    label: 'Mensaje',
    icon: MessageSquare,
    color: '#0070F3',
    bg: 'color-mix(in srgb, #0070F3 14%, transparent)',
  },
  buttons: {
    label: 'Botones',
    icon: MousePointerClick,
    color: '#7C3AED',
    bg: 'color-mix(in srgb, #7C3AED 14%, transparent)',
  },
  list: {
    label: 'Lista',
    icon: List,
    color: '#D97706',
    bg: 'color-mix(in srgb, #D97706 14%, transparent)',
  },
  template: {
    label: 'Plantilla',
    icon: FileCode2,
    color: '#0891B2',
    bg: 'color-mix(in srgb, #0891B2 14%, transparent)',
  },
  cta: {
    label: 'CTA URL',
    icon: ExternalLink,
    color: '#059669',
    bg: 'color-mix(in srgb, #10B981 14%, transparent)',
  },
};

interface ConnectorLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}

interface PendingWire {
  fromNodeId: string;
  optionId?: string;
}

interface DragState {
  nodeId: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
}

const DEFAULT_COLS_X = [40, 390, 740, 1090, 1440];
const DEFAULT_ROWS_Y = [60, 320, 560];

function getNodePos(node: FlowNodeItem, index: number, allNodes: FlowNodeItem[]) {
  if (typeof node.x === 'number' && typeof node.y === 'number') {
    return { x: node.x, y: node.y };
  }
  // Auto initial horizontal layout when x/y not set yet
  const startNode = allNodes.find((n) => n.type === 'start') ?? allNodes[0];
  if (startNode) {
    if (node.id === startNode.id) return { x: DEFAULT_COLS_X[0], y: 120 };
    if (startNode.nextNodeId === node.id) return { x: DEFAULT_COLS_X[1], y: 120 };
  }
  const col = Math.min(4, Math.max(1, Math.floor(index / 2) + 1));
  const row = index % 3;
  return {
    x: DEFAULT_COLS_X[col] ?? 40 + index * 320,
    y: DEFAULT_ROWS_Y[row] ?? 60 + row * 240,
  };
}

interface FlowBuilderTabProps {
  nodes: FlowNodeItem[];
  onChange: (nodes: FlowNodeItem[]) => void;
  addNodeRequest?: { type: FlowNodeType; seq: number } | null;
}

export function FlowBuilderTab({ nodes, onChange, addNodeRequest }: FlowBuilderTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingWire, setPendingWire] = useState<PendingWire | null>(null);
  const [zoom, setZoom] = useState(1);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [lines, setLines] = useState<ConnectorLine[]>([]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const portRefs = useRef<Record<string, HTMLElement | null>>({});
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  // Spacebar hand-pan mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editingId) return;
      e.preventDefault();
      setSpacePressed(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        setIsPanning(false);
        panRef.current = null;
      }
    };
    const onBlur = () => {
      setSpacePressed(false);
      setIsPanning(false);
      panRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [editingId]);

  // Ctrl + Mouse Wheel smooth zoom
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setZoom((z) => Math.min(1.5, Math.max(0.5, +(z + delta).toFixed(2))));
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

  function handleCanvasPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!spacePressed || !viewportRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    panRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: viewportRef.current.scrollLeft,
      scrollTop: viewportRef.current.scrollTop,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handleCanvasPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!panRef.current || !viewportRef.current) return;
    viewportRef.current.scrollLeft = panRef.current.scrollLeft - (e.clientX - panRef.current.startX);
    viewportRef.current.scrollTop = panRef.current.scrollTop - (e.clientY - panRef.current.startY);
  }

  function handleCanvasPointerUp() {
    panRef.current = null;
    setIsPanning(false);
  }

  const editingNode = editingId ? (nodes.find((n) => n.id === editingId) ?? null) : null;

  const recomputeLines = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const sRect = stage.getBoundingClientRect();
    const scale = zoom || 1;
    const nextLines: ConnectorLine[] = [];

    for (const node of nodes) {
      const color = NODE_META[node.type].color;

      if (node.nextNodeId) {
        const fromEl = portRefs.current[`out:${node.id}`];
        const toEl = portRefs.current[`in:${node.nextNodeId}`];
        if (fromEl && toEl) {
          const fr = fromEl.getBoundingClientRect();
          const tr = toEl.getBoundingClientRect();
          nextLines.push({
            id: `${node.id}->${node.nextNodeId}`,
            x1: (fr.left - sRect.left + fr.width / 2) / scale,
            y1: (fr.top - sRect.top + fr.height / 2) / scale,
            x2: (tr.left - sRect.left + tr.width / 2) / scale,
            y2: (tr.top - sRect.top + tr.height / 2) / scale,
            color,
          });
        }
      }

      for (const opt of node.options) {
        if (!opt.nextNodeId) continue;
        const fromEl = portRefs.current[`opt:${node.id}:${opt.id}`];
        const toEl = portRefs.current[`in:${opt.nextNodeId}`];
        if (fromEl && toEl) {
          const fr = fromEl.getBoundingClientRect();
          const tr = toEl.getBoundingClientRect();
          nextLines.push({
            id: `${node.id}:${opt.id}->${opt.nextNodeId}`,
            x1: (fr.left - sRect.left + fr.width / 2) / scale,
            y1: (fr.top - sRect.top + fr.height / 2) / scale,
            x2: (tr.left - sRect.left + tr.width / 2) / scale,
            y2: (tr.top - sRect.top + tr.height / 2) / scale,
            color,
          });
        }
      }
    }

    setLines(nextLines);
  }, [nodes, zoom]);

  useLayoutEffect(() => {
    recomputeLines();
    const raf = requestAnimationFrame(recomputeLines);
    window.addEventListener('resize', recomputeLines);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', recomputeLines);
    };
  }, [recomputeLines]);

  function addNode(type: FlowNodeType) {
    const id = `node-${Date.now()}`;
    const last = nodes[nodes.length - 1];
    const lastPos = last ? getNodePos(last, nodes.length - 1, nodes) : { x: 40, y: 100 };
    const newNode: FlowNodeItem = {
      id,
      type,
      title: `Nuevo ${NODE_META[type].label}`,
      body:
        type === 'template'
          ? 'Hola {{nombre}}, tu plan {{plan}} está listo.'
          : type === 'cta'
            ? 'Pulsa el botón para abrir tu enlace dentro de WhatsApp.'
            : 'Escribe el contenido del mensaje...',
      templateName: type === 'template' ? 'plantilla_isp' : undefined,
      ctaLabel: type === 'cta' ? 'Abrir enlace' : undefined,
      ctaUrl: type === 'cta' ? 'https://' : undefined,
      options:
        type === 'buttons' || type === 'list'
          ? [{ id: `opt-${Date.now()}`, label: 'Opción 1', nextNodeId: '' }]
          : [],
      nextNodeId: '',
      x: Math.min(1600, lastPos.x + 310),
      y: lastPos.y,
    };
    onChange([...nodes, newNode]);
    setEditingId(id);
  }

  useEffect(() => {
    if (!addNodeRequest) return;
    addNode(addNodeRequest.type);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addNodeRequest?.seq]);

  function updateNode(id: string, patch: Partial<FlowNodeItem>) {
    onChange(nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }

  function removeNode(id: string) {
    const next = nodes
      .filter((n) => n.id !== id)
      .map((n) => ({
        ...n,
        nextNodeId: n.nextNodeId === id ? '' : n.nextNodeId,
        options: n.options.map((o) => (o.nextNodeId === id ? { ...o, nextNodeId: '' } : o)),
      }));
    onChange(next);
    if (editingId === id) setEditingId(null);
    setPendingWire(null);
  }

  function addOption(node: FlowNodeItem) {
    updateNode(node.id, {
      options: [
        ...node.options,
        { id: `opt-${Date.now()}`, label: `Opción ${node.options.length + 1}`, nextNodeId: '' },
      ],
    });
  }

  function completeWireTo(targetNodeId: string) {
    if (!pendingWire) return;
    if (pendingWire.fromNodeId === targetNodeId) {
      setPendingWire(null);
      return;
    }
    if (pendingWire.optionId) {
      const fromNode = nodes.find((n) => n.id === pendingWire.fromNodeId);
      if (fromNode) {
        updateNode(fromNode.id, {
          options: fromNode.options.map((o) =>
            o.id === pendingWire.optionId ? { ...o, nextNodeId: targetNodeId } : o,
          ),
        });
      }
    } else {
      updateNode(pendingWire.fromNodeId, { nextNodeId: targetNodeId });
    }
    setPendingWire(null);
  }

  function handleNodePointerDown(e: ReactPointerEvent<HTMLDivElement>, node: FlowNodeItem, idx: number) {
    if ((e.target as HTMLElement).closest('button')) return;
    if (pendingWire) {
      completeWireTo(node.id);
      return;
    }
    const pos = getNodePos(node, idx, nodes);
    dragRef.current = {
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handleNodePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startClientX) / zoom;
    const dy = (e.clientY - drag.startClientY) / zoom;
    const nextX = Math.max(12, Math.round(drag.origX + dx));
    const nextY = Math.max(12, Math.round(drag.origY + dy));
    onChange(nodes.map((n) => (n.id === drag.nodeId ? { ...n, x: nextX, y: nextY } : n)));
  }

  function handleNodePointerUp() {
    dragRef.current = null;
  }

  return (
    <div className="space-y-3">
      {pendingWire && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setPendingWire(null)}
            className="h-8 px-3.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer animate-pulse"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Elige bloque destino (Cancelar)</span>
          </button>
        </div>
      )}

      {/* Canva-Style Infinite Freeform Canvas (Space + Drag to pan, Ctrl + Wheel to zoom) */}
      <div
        ref={viewportRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className={`relative rounded-3xl border overflow-auto h-[calc(100vh-10rem)] min-h-[560px] ${
          isPanning ? 'cursor-grabbing select-none' : spacePressed ? 'cursor-grab select-none' : ''
        }`}
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-canvas)',
          backgroundImage:
            'radial-gradient(color-mix(in srgb, var(--text-muted) 22%, transparent) 1.2px, transparent 1.2px)',
          backgroundSize: `${Math.round(22 * zoom)}px ${Math.round(22 * zoom)}px`,
        }}
      >
        {/* Floating Zoom Controls (Bottom-Right) */}
        <div
          className="sticky bottom-4 left-4 z-30 inline-flex items-center gap-1 p-1 rounded-full border backdrop-blur-md shadow-md mt-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          }}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.1).toFixed(2)))}
            title="Alejar"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono font-semibold w-12 text-center select-none">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
            title="Acercar"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Restablecer zoom"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scaled Canvas Stage */}
        <div
          ref={stageRef}
          className="relative min-w-[1800px] min-h-[900px] origin-top-left -mt-14"
          style={{ transform: `scale(${zoom})` }}
        >
          {/* SVG Overlay for Curved Connectors */}
          <svg
            className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
            style={{ zIndex: 1 }}
          >
            {lines.map((line) => {
              const dx = Math.max(56, Math.abs(line.x2 - line.x1) * 0.5);
              const path = `M ${line.x1} ${line.y1} C ${line.x1 + dx} ${line.y1}, ${line.x2 - dx} ${line.y2}, ${line.x2} ${line.y2}`;
              return (
                <g key={line.id}>
                  <path
                    d={path}
                    fill="none"
                    stroke={line.color}
                    strokeWidth={2.5}
                    strokeOpacity={0.78}
                  />
                  <circle cx={line.x2} cy={line.y2} r={4} fill={line.color} />
                </g>
              );
            })}
          </svg>

          {/* Draggable Nodes */}
          {nodes.map((node, idx) => {
            const meta = NODE_META[node.type];
            const pos = getNodePos(node, idx, nodes);
            const isWireTarget = Boolean(pendingWire && pendingWire.fromNodeId !== node.id);

            return (
              <div
                key={node.id}
                onPointerDown={(e) => {
                  if (spacePressed) return;
                  handleNodePointerDown(e, node, idx);
                }}
                onPointerMove={handleNodePointerMove}
                onPointerUp={handleNodePointerUp}
                onPointerCancel={handleNodePointerUp}
                onDoubleClick={() => setEditingId(node.id)}
                className={`absolute w-[268px] rounded-3xl border p-4 space-y-2.5 select-none touch-none cursor-grab active:cursor-grabbing transition-shadow ${
                  isWireTarget ? 'ring-2 ring-[var(--brand-accent)] ring-offset-2' : ''
                }`}
                style={{
                  left: pos.x,
                  top: pos.y,
                  zIndex: editingId === node.id ? 20 : 10,
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--md3-elevation-2)',
                }}
              >
                {/* Input Port Dot */}
                {node.type !== 'start' && (
                  <span
                    ref={(el) => {
                      portRefs.current[`in:${node.id}`] = el;
                    }}
                    className="absolute -left-[7px] top-7 w-3.5 h-3.5 rounded-full border-2"
                    style={{
                      borderColor: meta.color,
                      backgroundColor: isWireTarget ? meta.color : 'var(--bg-surface)',
                    }}
                  />
                )}

                {/* Node Header */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold"
                    style={{ backgroundColor: meta.bg, color: meta.color }}
                  >
                    <meta.icon className="w-3 h-3" />
                    {meta.label}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(node.id);
                      }}
                      title="Editar bloque"
                      className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {node.type !== 'start' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeNode(node.id);
                        }}
                        title="Eliminar bloque"
                        className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer"
                        style={{
                          borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                          backgroundColor: 'var(--bg-canvas)',
                          color: 'var(--brand-danger)',
                        }}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[13px] font-semibold leading-snug">{node.title}</div>
                  {node.templateName && (
                    <div className="text-[10px] font-mono mt-0.5" style={{ color: meta.color }}>
                      {node.templateName}
                    </div>
                  )}
                  <p
                    className="text-[11px] mt-1 line-clamp-3 leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {node.body}
                  </p>
                </div>

                {/* CTA URL Button Preview inside Node */}
                {node.type === 'cta' && (
                  <div
                    className="rounded-xl border px-3 py-2 flex items-center justify-center gap-1.5 text-[11px] font-semibold"
                    style={{
                      borderColor: 'color-mix(in srgb, #10B981 40%, transparent)',
                      backgroundColor: 'color-mix(in srgb, #10B981 10%, transparent)',
                      color: '#059669',
                    }}
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{node.ctaLabel || 'Abrir enlace'}</span>
                  </div>
                )}

                {/* Button / List Option Ports */}
                {node.options.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    {node.options.map((opt) => {
                      const isWiringThis =
                        pendingWire?.fromNodeId === node.id && pendingWire?.optionId === opt.id;
                      return (
                        <div
                          key={opt.id}
                          className="relative px-3 py-1.5 rounded-xl border text-[11px] font-medium flex items-center justify-between gap-2"
                          style={{
                            borderColor: isWiringThis
                              ? meta.color
                              : opt.nextNodeId
                                ? `color-mix(in srgb, ${meta.color} 40%, transparent)`
                                : 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <span className="truncate">{opt.label}</span>
                          <button
                            type="button"
                            ref={(el) => {
                              portRefs.current[`opt:${node.id}:${opt.id}`] = el;
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingWire({ fromNodeId: node.id, optionId: opt.id });
                            }}
                            title="Conectar este botón a otro bloque"
                            className="absolute -right-[22px] top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 cursor-pointer transition-transform hover:scale-125"
                            style={{
                              borderColor: meta.color,
                              backgroundColor:
                                opt.nextNodeId || isWiringThis ? meta.color : 'var(--bg-surface)',
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <button
                    type="button"
                    ref={(el) => {
                      portRefs.current[`out:${node.id}`] = el;
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingWire({ fromNodeId: node.id });
                    }}
                    title="Conectar este bloque a otro"
                    className="absolute -right-[7px] top-7 w-3.5 h-3.5 rounded-full border-2 cursor-pointer transition-transform hover:scale-125"
                    style={{
                      borderColor: meta.color,
                      backgroundColor:
                        node.nextNodeId ||
                        (pendingWire?.fromNodeId === node.id && !pendingWire.optionId)
                          ? meta.color
                          : 'var(--bg-surface)',
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Block Edit Modal */}
      <GlobalContentModal
        open={Boolean(editingNode)}
        onClose={() => setEditingId(null)}
        title={editingNode ? `Editar bloque: ${editingNode.title}` : 'Editar bloque'}
      >
        {editingNode && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium block">Título</label>
                <input
                  type="text"
                  value={editingNode.title}
                  onChange={(e) => updateNode(editingNode.id, { title: e.target.value })}
                  className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>

              {editingNode.type === 'template' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Nombre de plantilla</label>
                  <input
                    type="text"
                    value={editingNode.templateName ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { templateName: e.target.value })}
                    className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
              ) : editingNode.type !== 'buttons' && editingNode.type !== 'list' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Conecta a</label>
                  <select
                    value={editingNode.nextNodeId}
                    onChange={(e) => updateNode(editingNode.id, { nextNodeId: e.target.value })}
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    <option value="">Fin del flujo</option>
                    {nodes
                      .filter((n) => n.id !== editingNode.id)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          → {n.title}
                        </option>
                      ))}
                  </select>
                </div>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium block">Mensaje</label>
              <textarea
                rows={4}
                value={editingNode.body}
                onChange={(e) => updateNode(editingNode.id, { body: e.target.value })}
                className="w-full rounded-2xl border px-3.5 py-2.5 text-xs outline-none resize-y"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </div>

            {editingNode.type === 'cta' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Texto del botón CTA</label>
                  <input
                    type="text"
                    value={editingNode.ctaLabel ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { ctaLabel: e.target.value })}
                    placeholder="Ver mi acta / Pagar"
                    className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium block">URL (navegador de WhatsApp)</label>
                  <input
                    type="url"
                    value={editingNode.ctaUrl ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { ctaUrl: e.target.value })}
                    placeholder="https://tudominio.com/..."
                    className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      { label: 'Contrato (DNI)', path: '/admin/consulta/contrato' },
                      { label: 'Recibos (DNI)', path: '/admin/consulta/recibos' },
                      { label: 'Actas (DNI)', path: '/admin/consulta/actas' },
                    ].map((preset) => (
                      <button
                        key={preset.path}
                        type="button"
                        onClick={() =>
                          updateNode(editingNode.id, {
                            ctaUrl: `${window.location.origin}${preset.path}`,
                          })
                        }
                        className="px-2.5 py-1 rounded-full text-[10px] font-semibold border cursor-pointer hover:border-[var(--border-strong)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--md3-accent-container)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {(editingNode.type === 'buttons' || editingNode.type === 'list') && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {editingNode.type === 'buttons' ? 'Botones y conectores' : 'Opciones de lista'}
                  </span>
                  <button
                    type="button"
                    onClick={() => addOption(editingNode)}
                    className="text-xs font-semibold cursor-pointer hover:underline"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    + Agregar opción
                  </button>
                </div>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {editingNode.options.map((opt) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) =>
                          updateNode(editingNode.id, {
                            options: editingNode.options.map((o) =>
                              o.id === opt.id ? { ...o, label: e.target.value } : o,
                            ),
                          })
                        }
                        className="flex-1 h-9 rounded-full border px-3 text-xs outline-none"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      />
                      <select
                        value={opt.nextNodeId}
                        onChange={(e) =>
                          updateNode(editingNode.id, {
                            options: editingNode.options.map((o) =>
                              o.id === opt.id ? { ...o, nextNodeId: e.target.value } : o,
                            ),
                          })
                        }
                        className="flex-1 h-9 rounded-full border px-3 text-xs outline-none"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      >
                        <option value="">Sin destino</option>
                        {nodes
                          .filter((n) => n.id !== editingNode.id)
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              → {n.title}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          updateNode(editingNode.id, {
                            options: editingNode.options.filter((o) => o.id !== opt.id),
                          })
                        }
                        className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0"
                        style={{
                          borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                          color: 'var(--brand-danger)',
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="h-9 px-5 rounded-full text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                Listo
              </button>
            </div>
          </div>
        )}
      </GlobalContentModal>
    </div>
  );
}
