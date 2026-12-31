import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitFork,
  Headphones,
  LayoutGrid,
  Link2,
  Maximize2,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  Webhook,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BotRuleItem,
  FlowConditionKind,
  FlowConditionOperator,
  FlowDelayUnit,
  FlowHandoffDepartment,
  FlowInputKind,
  FlowNodeItem,
  FlowNodeType,
  FlowWebhookMethod,
  TrainerPairItem,
} from '../../lib/automationTypes.js';
import { GlobalContentModal } from '../GlobalContentModal.js';
import { FlowSimulatorPanel } from './FlowSimulatorPanel.js';
import {
  CONDITION_KIND_LABELS,
  INPUT_KIND_LABELS,
  NODE_META,
  autoLayoutFlowNodes,
  createDefaultNode,
  nodeUsesBranchOptions,
  validateFlowNodes,
  type FlowIssue,
} from './flowUtils.js';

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

const DEFAULT_COLS_X = [48, 398, 748, 1098, 1448];
const DEFAULT_ROWS_Y = [72, 320, 560];
const STAGE_W = 2200;
const STAGE_H = 1200;

function getNodePos(node: FlowNodeItem, index: number, allNodes: FlowNodeItem[]) {
  if (typeof node.x === 'number' && typeof node.y === 'number') {
    return { x: node.x, y: node.y };
  }
  const startNode = allNodes.find((n) => n.type === 'start') ?? allNodes[0];
  if (startNode) {
    if (node.id === startNode.id) return { x: DEFAULT_COLS_X[0], y: 120 };
    if (startNode.nextNodeId === node.id) return { x: DEFAULT_COLS_X[1], y: 120 };
  }
  const col = Math.min(4, Math.max(1, Math.floor(index / 2) + 1));
  const row = index % 3;
  return {
    x: DEFAULT_COLS_X[col] ?? 48 + index * 320,
    y: DEFAULT_ROWS_Y[row] ?? 72 + row * 240,
  };
}

interface FlowBuilderTabProps {
  nodes: FlowNodeItem[];
  onChange: (nodes: FlowNodeItem[]) => void;
  addNodeRequest?: { type: FlowNodeType; seq: number } | null;
  rules?: BotRuleItem[];
  trainingPairs?: TrainerPairItem[];
  onIssuesCountChange?: (count: number) => void;
}

export function FlowBuilderTab({
  nodes,
  onChange,
  addNodeRequest,
  rules = [],
  trainingPairs = [],
  onIssuesCountChange,
}: FlowBuilderTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingWire, setPendingWire] = useState<PendingWire | null>(null);
  const [zoom, setZoom] = useState(1);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [lines, setLines] = useState<ConnectorLine[]>([]);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [activeSimNodeId, setActiveSimNodeId] = useState<string | null>(null);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [nodeKwDraft, setNodeKwDraft] = useState('');
  const [vpRect, setVpRect] = useState({ left: 0, top: 0, width: 800, height: 500 });

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const portRefs = useRef<Record<string, HTMLElement | null>>({});
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const issues = useMemo(() => validateFlowNodes(nodes), [nodes]);
  const issuesByNode = useMemo(() => {
    const map = new Map<string, FlowIssue[]>();
    for (const issue of issues) {
      const list = map.get(issue.nodeId) ?? [];
      list.push(issue);
      map.set(issue.nodeId, list);
    }
    return map;
  }, [issues]);

  const errorCount = useMemo(() => issues.filter((i) => i.severity === 'error').length, [issues]);

  useEffect(() => {
    onIssuesCountChange?.(issues.length);
  }, [issues.length, onIssuesCountChange]);

  // Update minimap viewport rectangle on scroll/resize/zoom
  const updateVpRect = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    setVpRect({
      left: vp.scrollLeft / zoom,
      top: vp.scrollTop / zoom,
      width: vp.clientWidth / zoom,
      height: vp.clientHeight / zoom,
    });
  }, [zoom]);

  useEffect(() => {
    updateVpRect();
    const vp = viewportRef.current;
    if (!vp) return;
    vp.addEventListener('scroll', updateVpRect, { passive: true });
    window.addEventListener('resize', updateVpRect);
    return () => {
      vp.removeEventListener('scroll', updateVpRect);
      window.removeEventListener('resize', updateVpRect);
    };
  }, [updateVpRect]);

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
      const color = NODE_META[node.type]?.color ?? '#64748b';

      if (node.nextNodeId && node.options.length === 0) {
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
    const vp = viewportRef.current;
    const baseX = vp ? Math.round((vp.scrollLeft + vp.clientWidth * 0.35) / zoom) : 360;
    const baseY = vp ? Math.round((vp.scrollTop + vp.clientHeight * 0.3) / zoom) : 140;
    const newNode = createDefaultNode(type, Math.max(24, baseX), Math.max(24, baseY));
    onChange([...nodes, newNode]);
    setEditingId(newNode.id);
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

  function changeNodeType(node: FlowNodeItem, nextType: FlowNodeType) {
    if (node.type === nextType) return;
    const template = createDefaultNode(nextType, node.x ?? 48, node.y ?? 72);
    const keepOptions = nodeUsesBranchOptions(nextType)
      ? node.options.length > 0
        ? node.options
        : template.options
      : [];
    updateNode(node.id, {
      ...template,
      id: node.id,
      title: node.title,
      body: node.body,
      x: node.x,
      y: node.y,
      options: keepOptions,
      nextNodeId: nodeUsesBranchOptions(nextType) || nextType === 'handoff' ? '' : node.nextNodeId,
    });
  }

  function addNodeKeywords(node: FlowNodeItem, rawText: string) {
    const normalize = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const parts = rawText.split(',').map(normalize).filter(Boolean);
    if (parts.length === 0) return;
    const current = node.keywords ?? [];
    const seen = new Set(current.map(normalize));
    const next = [...current];
    for (const p of parts) {
      if (!seen.has(p)) {
        seen.add(p);
        next.push(p);
      }
    }
    updateNode(node.id, { keywords: next });
    setNodeKwDraft('');
  }

  function convertTemplateToButtons(node: FlowNodeItem) {
    const ts = Date.now();
    updateNode(node.id, {
      type: 'buttons',
      templateName: undefined,
      options: [
        { id: `opt-${ts}-1`, label: 'Sí, continuar', nextNodeId: node.nextNodeId || '' },
        { id: `opt-${ts}-2`, label: 'Volver al menú', nextNodeId: '' },
      ],
      nextNodeId: '',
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

  function handleNodePointerDown(
    e: ReactPointerEvent<HTMLDivElement>,
    node: FlowNodeItem,
    idx: number,
  ) {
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

  function handleAutoLayout() {
    onChange(autoLayoutFlowNodes(nodes));
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  }

  function focusNode(nodeId: string, openModal = false) {
    const idx = nodes.findIndex((n) => n.id === nodeId);
    if (idx < 0) return;
    const pos = getNodePos(nodes[idx], idx, nodes);
    const vp = viewportRef.current;
    if (vp) {
      vp.scrollTo({
        left: Math.max(0, pos.x * zoom - vp.clientWidth / 2 + 134 * zoom),
        top: Math.max(0, pos.y * zoom - vp.clientHeight / 2 + 80 * zoom),
        behavior: 'smooth',
      });
    }
    if (openModal) setEditingId(nodeId);
  }

  function handleMinimapClick(e: ReactMouseEvent<HTMLDivElement>) {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    vp.scrollTo({
      left: Math.max(0, rx * STAGE_W * zoom - vp.clientWidth / 2),
      top: Math.max(0, ry * STAGE_H * zoom - vp.clientHeight / 2),
      behavior: 'smooth',
    });
  }

  const miniW = 168;
  const miniH = 92;

  return (
    <div className="space-y-3 relative">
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

      {/* Canvas Container */}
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
        {/* Top Floating Toolbar (Zoom + Auto-layout + Validate + Simulator) */}
        <div className="sticky top-3 left-3 right-3 z-30 flex items-center justify-between gap-2 px-3 pointer-events-none flex-wrap">
          <div
            className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-full border backdrop-blur-md shadow-md"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
            }}
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
              title="Alejar"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono font-semibold w-11 text-center select-none">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
              title="Acercar"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Restablecer zoom"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 mx-0.5" style={{ backgroundColor: 'var(--border-subtle)' }} />
            <button
              type="button"
              onClick={handleAutoLayout}
              title="Auto-organizar bloques sin cruces"
              className="h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Auto-organizar</span>
            </button>
          </div>

          <div className="pointer-events-auto inline-flex items-center gap-2">
            {/* Validation Pill */}
            <button
              type="button"
              onClick={() => setIssuesOpen((v) => !v)}
              className="h-9 px-3 rounded-full border backdrop-blur-md shadow-md inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
              style={{
                borderColor:
                  errorCount > 0
                    ? 'color-mix(in srgb, #ef4444 45%, transparent)'
                    : issues.length > 0
                      ? 'color-mix(in srgb, #f59e0b 45%, transparent)'
                      : 'color-mix(in srgb, #10b981 40%, transparent)',
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
                color:
                  errorCount > 0 ? '#dc2626' : issues.length > 0 ? '#b45309' : '#059669',
              }}
            >
              {issues.length > 0 ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {issues.length === 0
                  ? 'Flujo válido'
                  : `${issues.length} ${issues.length === 1 ? 'aviso' : 'avisos'}`}
              </span>
            </button>

            {/* Simulator Toggle */}
            <button
              type="button"
              onClick={() => setSimulatorOpen((v) => !v)}
              className="h-9 px-3.5 rounded-full border shadow-md inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-all active:scale-95 whitespace-nowrap"
              style={{
                borderColor: simulatorOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: simulatorOpen
                  ? 'var(--brand-primary)'
                  : 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
                color: simulatorOpen ? 'var(--brand-primary-foreground)' : 'var(--text-primary)',
              }}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Probar flujo</span>
            </button>
          </div>
        </div>

        {/* Floating Validation Issues Panel */}
        {issuesOpen && (
          <div
            className="fixed left-auto right-6 top-36 z-40 w-[330px] max-w-[calc(100vw-2rem)] rounded-2xl border shadow-xl overflow-hidden"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <span className="text-xs font-bold">Validación del flujo</span>
              <button
                type="button"
                onClick={() => setIssuesOpen(false)}
                className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1.5">
              {issues.length === 0 ? (
                <div className="p-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No se detectaron nodos huérfanos, salidas desconectadas ni variables sin origen.
                </div>
              ) : (
                issues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => {
                      focusNode(issue.nodeId, true);
                      setIssuesOpen(false);
                    }}
                    className="w-full text-left p-2.5 rounded-xl border hover:border-[var(--brand-accent)] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        issue.severity === 'error'
                          ? 'color-mix(in srgb, #ef4444 35%, transparent)'
                          : 'color-mix(in srgb, #f59e0b 35%, transparent)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold truncate">{issue.nodeTitle}</span>
                      <span
                        className="text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded-full"
                        style={{
                          color: issue.severity === 'error' ? '#dc2626' : '#b45309',
                          backgroundColor:
                            issue.severity === 'error'
                              ? 'color-mix(in srgb, #ef4444 12%, transparent)'
                              : 'color-mix(in srgb, #f59e0b 12%, transparent)',
                        }}
                      >
                        {issue.severity === 'error' ? 'Error' : 'Aviso'}
                      </span>
                    </div>
                    <p className="text-[10.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                      {issue.message}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Scaled Canvas Stage */}
        <div
          ref={stageRef}
          className="relative origin-top-left -mt-11"
          style={{
            width: STAGE_W,
            height: STAGE_H,
            transform: `scale(${zoom})`,
          }}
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
            const meta = NODE_META[node.type] ?? NODE_META.message;
            const pos = getNodePos(node, idx, nodes);
            const isWireTarget = Boolean(pendingWire && pendingWire.fromNodeId !== node.id);
            const nodeIssues = issuesByNode.get(node.id) ?? [];
            const hasError = nodeIssues.some((i) => i.severity === 'error');
            const isSimActive = activeSimNodeId === node.id;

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
                  isWireTarget
                    ? 'ring-2 ring-[var(--brand-accent)] ring-offset-2'
                    : isSimActive
                      ? 'ring-2 ring-emerald-500 ring-offset-2'
                      : ''
                }`}
                style={{
                  left: pos.x,
                  top: pos.y,
                  zIndex: editingId === node.id || isSimActive ? 20 : 10,
                  borderColor: hasError
                    ? 'color-mix(in srgb, #ef4444 55%, transparent)'
                    : nodeIssues.length > 0
                      ? 'color-mix(in srgb, #f59e0b 50%, transparent)'
                      : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--md3-elevation-2)',
                }}
              >
                {/* Input Port Dot */}
                {node.type !== 'start' && node.type !== 'fallback' && (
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
                    {nodeIssues.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIssuesOpen(true);
                        }}
                        title={nodeIssues.map((i) => i.message).join(' | ')}
                        className="w-6 h-6 rounded-full inline-flex items-center justify-center cursor-pointer"
                        style={{
                          backgroundColor: hasError
                            ? 'color-mix(in srgb, #ef4444 15%, transparent)'
                            : 'color-mix(in srgb, #f59e0b 15%, transparent)',
                          color: hasError ? '#dc2626' : '#b45309',
                        }}
                      >
                        <AlertTriangle className="w-3 h-3" />
                      </button>
                    )}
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

                {/* Specialized Compact Badges per Node Type */}
                {node.type === 'keyword' && (
                  <div className="flex flex-wrap gap-1">
                    {(node.keywords ?? []).length === 0 ? (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] border"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                      >
                        Sin palabras clave
                      </span>
                    ) : (
                      (node.keywords ?? []).slice(0, 6).map((kw) => (
                        <span
                          key={kw}
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                          style={{
                            borderColor: 'color-mix(in srgb, #DB2777 35%, transparent)',
                            backgroundColor: 'color-mix(in srgb, #DB2777 10%, transparent)',
                            color: '#BE185D',
                          }}
                        >
                          {kw}
                        </span>
                      ))
                    )}
                    {(node.keywords ?? []).length > 6 && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        +{(node.keywords ?? []).length - 6}
                      </span>
                    )}
                  </div>
                )}

                {node.type === 'input' && (
                  <div className="flex flex-wrap gap-1.5">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                      style={{
                        borderColor: 'color-mix(in srgb, #0284C7 35%, transparent)',
                        backgroundColor: 'color-mix(in srgb, #0284C7 10%, transparent)',
                        color: '#0284C7',
                      }}
                    >
                      {INPUT_KIND_LABELS[node.inputKind ?? 'text']}
                    </span>
                    {node.variableName && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono border"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {`{{${node.variableName}}}`}
                      </span>
                    )}
                  </div>
                )}

                {node.type === 'condition' && (
                  <div
                    className="px-2.5 py-1 rounded-xl border text-[10px] font-medium flex items-center gap-1.5"
                    style={{
                      borderColor: 'color-mix(in srgb, #9333EA 30%, transparent)',
                      backgroundColor: 'color-mix(in srgb, #9333EA 8%, transparent)',
                      color: '#7E22CE',
                    }}
                  >
                    <GitFork className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {node.conditionKind === 'schedule'
                        ? `Horario ${node.scheduleStart || '08:00'}–${node.scheduleEnd || '20:00'}`
                        : CONDITION_KIND_LABELS[node.conditionKind ?? 'variable']}
                    </span>
                  </div>
                )}

                {node.type === 'handoff' && (
                  <div className="flex flex-wrap gap-1.5">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1"
                      style={{
                        backgroundColor: 'color-mix(in srgb, #E11D48 12%, transparent)',
                        color: '#BE123C',
                      }}
                    >
                      <Headphones className="w-2.5 h-2.5" />
                      {node.handoffDepartment || 'Soporte'}
                    </span>
                    {node.handoffTag && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] border"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                      >
                        #{node.handoffTag}
                      </span>
                    )}
                  </div>
                )}

                {node.type === 'ai' && (
                  <div
                    className="px-2.5 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1.5"
                    style={{
                      borderColor: 'color-mix(in srgb, #4F46E5 35%, transparent)',
                      backgroundColor: 'color-mix(in srgb, #4F46E5 10%, transparent)',
                      color: '#4338CA',
                    }}
                  >
                    <Bot className="w-3 h-3 shrink-0" />
                    <span>
                      {node.aiUseKnowledge !== false ? 'Base de conocimiento activa' : 'Prompt libre'}
                    </span>
                  </div>
                )}

                {node.type === 'webhook' && (
                  <div
                    className="px-2.5 py-1 rounded-xl border text-[10px] font-mono flex items-center gap-1.5"
                    style={{
                      borderColor: 'color-mix(in srgb, #0D9488 35%, transparent)',
                      backgroundColor: 'color-mix(in srgb, #0D9488 10%, transparent)',
                      color: '#0F766E',
                    }}
                  >
                    <Webhook className="w-3 h-3 shrink-0" />
                    <span className="font-bold">{node.webhookMethod || 'GET'}</span>
                    <span className="truncate">{node.webhookUrl || 'https://...'}</span>
                  </div>
                )}

                {node.type === 'delay' && (
                  <div
                    className="px-2.5 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1.5"
                    style={{
                      borderColor: 'color-mix(in srgb, #D97706 35%, transparent)',
                      backgroundColor: 'color-mix(in srgb, #D97706 10%, transparent)',
                      color: '#B45309',
                    }}
                  >
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>
                      Espera: {node.delayValue ?? 15} {node.delayUnit ?? 'minutos'}
                    </span>
                  </div>
                )}

                {node.type === 'fallback' && (
                  <div
                    className="px-2.5 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1.5"
                    style={{
                      borderColor: 'color-mix(in srgb, #DC2626 30%, transparent)',
                      backgroundColor: 'color-mix(in srgb, #DC2626 8%, transparent)',
                      color: '#B91C1C',
                    }}
                  >
                    <RefreshCw className="w-3 h-3 shrink-0" />
                    <span>Reintentos máx.: {node.maxRetries ?? 2}</span>
                  </div>
                )}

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

                {/* Button / List / Condition / Delay Option Ports */}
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
                            title="Conectar esta salida a otro bloque"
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
                ) : node.type !== 'handoff' ? (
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
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Interactive Minimap (Bottom-Right) */}
        {!simulatorOpen && (
          <div
            onClick={handleMinimapClick}
            title="Haz clic para moverte por el flujo"
            className="hidden sm:block fixed right-7 bottom-8 z-30 rounded-2xl border shadow-lg overflow-hidden cursor-pointer backdrop-blur-md"
            style={{
              width: miniW,
              height: miniH,
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
            }}
          >
            {nodes.map((n, idx) => {
              const p = getNodePos(n, idx, nodes);
              const color = NODE_META[n.type]?.color ?? '#64748b';
              return (
                <div
                  key={n.id}
                  className="absolute rounded-[2px]"
                  style={{
                    left: (p.x / STAGE_W) * miniW,
                    top: (p.y / STAGE_H) * miniH,
                    width: Math.max(8, (268 / STAGE_W) * miniW),
                    height: Math.max(5, (140 / STAGE_H) * miniH),
                    backgroundColor: color,
                    opacity: activeSimNodeId === n.id ? 1 : 0.72,
                  }}
                />
              );
            })}
            {/* Current Viewport Frame */}
            <div
              className="absolute rounded-[3px] border pointer-events-none"
              style={{
                left: Math.max(0, (vpRect.left / STAGE_W) * miniW),
                top: Math.max(0, (vpRect.top / STAGE_H) * miniH),
                width: Math.min(miniW, Math.max(16, (vpRect.width / STAGE_W) * miniW)),
                height: Math.min(miniH, Math.max(12, (vpRect.height / STAGE_H) * miniH)),
                borderColor: 'var(--brand-accent)',
                backgroundColor: 'color-mix(in srgb, var(--brand-accent) 10%, transparent)',
              }}
            />
          </div>
        )}
      </div>

      {/* Live Flow Simulator Drawer */}
      <FlowSimulatorPanel
        open={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        nodes={nodes}
        rules={rules}
        trainingPairs={trainingPairs}
        onActiveNodeChange={setActiveSimNodeId}
      />

      {/* Block Edit Modal */}
      <GlobalContentModal
        open={Boolean(editingNode)}
        onClose={() => setEditingId(null)}
        title={editingNode ? `Editar bloque: ${editingNode.title}` : 'Editar bloque'}
      >
        {editingNode && (
          <div className="space-y-4">
            {/* Review notice for Template nodes */}
            {editingNode.type === 'template' && (
              <div
                className="rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                style={{
                  borderColor: 'color-mix(in srgb, #0891B2 35%, transparent)',
                  backgroundColor: 'color-mix(in srgb, #0891B2 8%, transparent)',
                }}
              >
                <p className="text-[11px] leading-snug" style={{ color: 'var(--text-primary)' }}>
                  Las <strong>plantillas</strong> están pensadas para reactivar conversaciones
                  fuera de 24 h o campañas. Si es respuesta dentro de un chat abierto, es más
                  flexible usar botones interactivos.
                </p>
                <button
                  type="button"
                  onClick={() => convertTemplateToButtons(editingNode)}
                  className="h-8 px-3 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer border"
                  style={{
                    borderColor: '#0891B2',
                    backgroundColor: 'var(--bg-surface)',
                    color: '#0891B2',
                  }}
                >
                  Convertir a botones
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium block">Tipo de bloque</label>
                <select
                  value={editingNode.type}
                  onChange={(e) => changeNodeType(editingNode, e.target.value as FlowNodeType)}
                  className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {(Object.entries(NODE_META) as [FlowNodeType, (typeof NODE_META)[FlowNodeType]][]).map(
                    ([typeKey, meta]) => (
                      <option key={typeKey} value={typeKey}>
                        {meta.label}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium block">Título</label>
                <input
                  type="text"
                  value={editingNode.title}
                  onChange={(e) => updateNode(editingNode.id, { title: e.target.value })}
                  className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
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
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
              ) : !nodeUsesBranchOptions(editingNode.type) && editingNode.type !== 'handoff' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Conecta a</label>
                  <select
                    value={editingNode.nextNodeId}
                    onChange={(e) => updateNode(editingNode.id, { nextNodeId: e.target.value })}
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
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
                rows={3}
                value={editingNode.body}
                onChange={(e) => updateNode(editingNode.id, { body: e.target.value })}
                className="w-full rounded-2xl border px-3.5 py-2.5 text-xs outline-none resize-y"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              />
            </div>

            {/* Optional Header Image for buttons, list and CTA blocks */}
            {(editingNode.type === 'buttons' ||
              editingNode.type === 'list' ||
              editingNode.type === 'cta') && (
              <div
                className="rounded-2xl border p-3 space-y-2.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Imagen de encabezado (opcional)</span>
                  {editingNode.headerImageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        updateNode(editingNode.id, {
                          headerImageUrl: undefined,
                          headerImageName: undefined,
                        })
                      }
                      className="text-[11px] font-semibold cursor-pointer hover:underline"
                      style={{ color: 'var(--brand-danger)' }}
                    >
                      Quitar imagen
                    </button>
                  )}
                </div>

                {editingNode.headerImageUrl && (
                  <div
                    className="relative rounded-xl overflow-hidden border max-h-40 flex items-center justify-center"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <img
                      src={editingNode.headerImageUrl}
                      alt={editingNode.headerImageName || 'Vista previa'}
                      className="w-full max-h-40 object-contain"
                    />
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <label
                    className="h-9 px-3.5 rounded-full border text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:border-[var(--brand-accent)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        if (file.size > 2 * 1024 * 1024) {
                          window.alert('La imagen no debe superar los 2 MB.');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            updateNode(editingNode.id, {
                              headerImageUrl: reader.result,
                              headerImageName: file.name,
                            });
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                    Subir imagen
                  </label>
                  <input
                    type="url"
                    value={
                      editingNode.headerImageUrl?.startsWith('data:')
                        ? ''
                        : (editingNode.headerImageUrl ?? '')
                    }
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        headerImageUrl: e.target.value.trim() || undefined,
                        headerImageName: e.target.value.trim() ? 'imagen.jpg' : undefined,
                      })
                    }
                    placeholder="O pega una URL pública https://..."
                    className="flex-1 h-9 rounded-full border px-3.5 text-xs outline-none min-w-0"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  />
                </div>

                <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  Se enviará la imagen junto con el mensaje y{' '}
                  {editingNode.type === 'buttons'
                    ? 'los botones interactivos'
                    : editingNode.type === 'list'
                      ? 'la lista desplegable'
                      : 'el botón de enlace'}
                  . (Máx. 2 MB si subes archivo.)
                </p>
              </div>
            )}

            {/* KEYWORD Node Fields */}
            {editingNode.type === 'keyword' && (
              <div className="space-y-2">
                <label className="text-xs font-medium block">
                  Palabras clave (pulsa Enter o coma para agregar)
                </label>
                <input
                  type="text"
                  value={nodeKwDraft}
                  onChange={(e) => setNodeKwDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addNodeKeywords(editingNode, nodeKwDraft);
                    }
                  }}
                  onBlur={() => {
                    if (nodeKwDraft.trim()) addNodeKeywords(editingNode, nodeKwDraft);
                  }}
                  placeholder="Ej: factura, soporte, wifi"
                  className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                />
                <div className="flex flex-wrap gap-1.5">
                  {(editingNode.keywords ?? []).map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border"
                      style={{
                        borderColor: 'color-mix(in srgb, #DB2777 35%, transparent)',
                        backgroundColor: 'color-mix(in srgb, #DB2777 10%, transparent)',
                        color: '#BE185D',
                      }}
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateNode(editingNode.id, {
                            keywords: (editingNode.keywords ?? []).filter((k) => k !== kw),
                          })
                        }
                        className="cursor-pointer hover:opacity-70"
                        aria-label={`Quitar ${kw}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* INPUT Node Fields */}
            {editingNode.type === 'input' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Tipo de dato esperado</label>
                  <select
                    value={editingNode.inputKind ?? 'text'}
                    onChange={(e) =>
                      updateNode(editingNode.id, { inputKind: e.target.value as FlowInputKind })
                    }
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    {(Object.entries(INPUT_KIND_LABELS) as [FlowInputKind, string][]).map(
                      ([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Guardar en variable</label>
                  <input
                    type="text"
                    value={editingNode.variableName ?? ''}
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        variableName: e.target.value.replace(/[^a-zA-Z0-9_]/g, ''),
                      })
                    }
                    placeholder="dni, ubicacion, comprobante"
                    className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium block">Mensaje si el formato no es válido</label>
                  <input
                    type="text"
                    value={editingNode.validationError ?? ''}
                    onChange={(e) =>
                      updateNode(editingNode.id, { validationError: e.target.value })
                    }
                    className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* CONDITION Node Fields */}
            {editingNode.type === 'condition' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium block">Tipo de condición</label>
                  <select
                    value={editingNode.conditionKind ?? 'schedule'}
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        conditionKind: e.target.value as FlowConditionKind,
                      })
                    }
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    {(Object.entries(CONDITION_KIND_LABELS) as [FlowConditionKind, string][]).map(
                      ([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                {editingNode.conditionKind === 'schedule' ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-medium block">Hora inicio</label>
                      <input
                        type="time"
                        value={editingNode.scheduleStart ?? '08:00'}
                        onChange={(e) =>
                          updateNode(editingNode.id, { scheduleStart: e.target.value })
                        }
                        className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium block">Hora fin</label>
                      <input
                        type="time"
                        value={editingNode.scheduleEnd ?? '20:00'}
                        onChange={(e) =>
                          updateNode(editingNode.id, { scheduleEnd: e.target.value })
                        }
                        className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      />
                    </div>
                  </>
                ) : editingNode.conditionKind === 'variable' ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-medium block">Variable</label>
                      <input
                        type="text"
                        value={editingNode.conditionVariable ?? ''}
                        onChange={(e) =>
                          updateNode(editingNode.id, { conditionVariable: e.target.value })
                        }
                        placeholder="dni o deuda"
                        className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium block">Operador</label>
                      <select
                        value={editingNode.conditionOperator ?? 'equals'}
                        onChange={(e) =>
                          updateNode(editingNode.id, {
                            conditionOperator: e.target.value as FlowConditionOperator,
                          })
                        }
                        className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      >
                        <option value="equals">Igual a</option>
                        <option value="contains">Contiene</option>
                        <option value="exists">Existe / no vacía</option>
                      </select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-medium block">Valor a comparar</label>
                      <input
                        type="text"
                        value={editingNode.conditionValue ?? ''}
                        onChange={(e) =>
                          updateNode(editingNode.id, { conditionValue: e.target.value })
                        }
                        className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
                      />
                    </div>
                  </>
                ) : null}
              </div>
            )}

            {/* HANDOFF Node Fields */}
            {editingNode.type === 'handoff' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Área / Cola</label>
                  <select
                    value={editingNode.handoffDepartment ?? 'Soporte'}
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        handoffDepartment: e.target.value as FlowHandoffDepartment,
                      })
                    }
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    {(['Ventas', 'Soporte', 'Cobranzas', 'General'] as const).map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Etiqueta</label>
                  <input
                    type="text"
                    value={editingNode.handoffTag ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { handoffTag: e.target.value })}
                    placeholder="comprobante-pago"
                    className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium block">Nota interna de contexto</label>
                  <input
                    type="text"
                    value={editingNode.handoffNote ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { handoffNote: e.target.value })}
                    placeholder="Cliente envió comprobante de pago por Yape."
                    className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs sm:col-span-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingNode.pauseBot !== false}
                    onChange={(e) => updateNode(editingNode.id, { pauseBot: e.target.checked })}
                  />
                  <span>Pausar el bot automáticamente al derivar</span>
                </label>
              </div>
            )}

            {/* AI / Knowledge Node Fields */}
            {editingNode.type === 'ai' && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingNode.aiUseKnowledge !== false}
                    onChange={(e) =>
                      updateNode(editingNode.id, { aiUseKnowledge: e.target.checked })
                    }
                  />
                  <span>Consultar Base de conocimiento y Entrenador</span>
                </label>
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Instrucción adicional para la IA</label>
                  <textarea
                    rows={2}
                    value={editingNode.aiPrompt ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { aiPrompt: e.target.value })}
                    placeholder="Responde breve, usa precios oficiales..."
                    className="w-full rounded-2xl border px-3.5 py-2 text-xs outline-none resize-y"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* WEBHOOK Node Fields */}
            {editingNode.type === 'webhook' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Método</label>
                  <select
                    value={editingNode.webhookMethod ?? 'GET'}
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        webhookMethod: e.target.value as FlowWebhookMethod,
                      })
                    }
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium block">URL del endpoint</label>
                  <input
                    type="url"
                    value={editingNode.webhookUrl ?? ''}
                    onChange={(e) => updateNode(editingNode.id, { webhookUrl: e.target.value })}
                    placeholder="https://api.tudominio.com/clientes/{{dni}}"
                    className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <label className="text-xs font-medium block">Guardar respuesta en variable</label>
                  <input
                    type="text"
                    value={editingNode.webhookSaveAs ?? ''}
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        webhookSaveAs: e.target.value.replace(/[^a-zA-Z0-9_]/g, ''),
                      })
                    }
                    placeholder="estado_servicio"
                    className="w-full h-10 rounded-full border px-4 text-xs font-mono outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* DELAY / TIMEOUT Node Fields */}
            {editingNode.type === 'delay' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Tiempo de espera</label>
                  <input
                    type="number"
                    min={1}
                    value={editingNode.delayValue ?? 15}
                    onChange={(e) =>
                      updateNode(editingNode.id, {
                        delayValue: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Unidad</label>
                  <select
                    value={editingNode.delayUnit ?? 'minutos'}
                    onChange={(e) =>
                      updateNode(editingNode.id, { delayUnit: e.target.value as FlowDelayUnit })
                    }
                    className="w-full h-10 rounded-full border px-3.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <option value="minutos">Minutos</option>
                    <option value="horas">Horas</option>
                    <option value="días">Días</option>
                  </select>
                </div>
              </div>
            )}

            {/* FALLBACK Node Fields */}
            {editingNode.type === 'fallback' && (
              <div className="space-y-1">
                <label className="text-xs font-medium block">
                  Reintentos máximos antes de sugerir asesor
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={editingNode.maxRetries ?? 2}
                  onChange={(e) =>
                    updateNode(editingNode.id, {
                      maxRetries: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full h-10 rounded-full border px-4 text-xs outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                />
              </div>
            )}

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
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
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
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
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

            {/* Branch Options Editor (buttons, list, condition, delay) */}
            {nodeUsesBranchOptions(editingNode.type) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {editingNode.type === 'buttons'
                      ? 'Botones y conectores'
                      : editingNode.type === 'list'
                        ? 'Opciones de lista'
                        : editingNode.type === 'condition'
                          ? 'Ramas (Sí / No)'
                          : 'Salidas de espera'}
                  </span>
                  {(editingNode.type === 'buttons' || editingNode.type === 'list') && (
                    <button
                      type="button"
                      onClick={() => addOption(editingNode)}
                      className="text-xs font-semibold cursor-pointer hover:underline"
                      style={{ color: 'var(--brand-accent)' }}
                    >
                      + Agregar opción
                    </button>
                  )}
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
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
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
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-canvas)',
                        }}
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
                      {(editingNode.type === 'buttons' || editingNode.type === 'list') && (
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
                      )}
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
