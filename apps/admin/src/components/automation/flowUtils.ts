import {
  AlertTriangle,
  Bot,
  Clock,
  ExternalLink,
  FileCode2,
  GitFork,
  Hash,
  Headphones,
  List,
  MessageSquare,
  MousePointerClick,
  Play,
  TextCursorInput,
  Webhook,
} from 'lucide-react';
import type { FlowNodeItem, FlowNodeType } from '../../lib/automationTypes.js';

export interface FlowNodeMeta {
  label: string;
  shortDesc: string;
  group: 'messages' | 'logic' | 'automation';
  icon: typeof MessageSquare;
  color: string;
  bg: string;
}

export const NODE_META: Record<FlowNodeType, FlowNodeMeta> = {
  start: {
    label: 'Inicio',
    shortDesc: 'Punto de entrada del flujo',
    group: 'messages',
    icon: Play,
    color: '#059669',
    bg: 'color-mix(in srgb, #10b981 14%, transparent)',
  },
  keyword: {
    label: 'Palabras clave',
    shortDesc: 'Dispara o enruta según texto',
    group: 'logic',
    icon: Hash,
    color: '#DB2777',
    bg: 'color-mix(in srgb, #DB2777 14%, transparent)',
  },
  message: {
    label: 'Mensaje',
    shortDesc: 'Texto libre al cliente',
    group: 'messages',
    icon: MessageSquare,
    color: '#0070F3',
    bg: 'color-mix(in srgb, #0070F3 14%, transparent)',
  },
  buttons: {
    label: 'Botones',
    shortDesc: 'Hasta 3 botones interactivos',
    group: 'messages',
    icon: MousePointerClick,
    color: '#7C3AED',
    bg: 'color-mix(in srgb, #7C3AED 14%, transparent)',
  },
  list: {
    label: 'Lista',
    shortDesc: 'Menú desplegable de opciones',
    group: 'messages',
    icon: List,
    color: '#D97706',
    bg: 'color-mix(in srgb, #D97706 14%, transparent)',
  },
  template: {
    label: 'Plantilla',
    shortDesc: 'Reapertura fuera de 24 h',
    group: 'messages',
    icon: FileCode2,
    color: '#0891B2',
    bg: 'color-mix(in srgb, #0891B2 14%, transparent)',
  },
  cta: {
    label: 'CTA URL',
    shortDesc: 'Botón que abre un enlace',
    group: 'messages',
    icon: ExternalLink,
    color: '#059669',
    bg: 'color-mix(in srgb, #10B981 14%, transparent)',
  },
  input: {
    label: 'Captura de datos',
    shortDesc: 'Texto, DNI/RUC, GPS o archivo',
    group: 'logic',
    icon: TextCursorInput,
    color: '#0284C7',
    bg: 'color-mix(in srgb, #0284C7 14%, transparent)',
  },
  condition: {
    label: 'Condición',
    shortDesc: 'Horario, cliente o variable',
    group: 'logic',
    icon: GitFork,
    color: '#9333EA',
    bg: 'color-mix(in srgb, #9333EA 14%, transparent)',
  },
  delay: {
    label: 'Espera / Timeout',
    shortDesc: 'Temporizador o recordatorio',
    group: 'logic',
    icon: Clock,
    color: '#B45309',
    bg: 'color-mix(in srgb, #D97706 14%, transparent)',
  },
  ai: {
    label: 'IA / Conocimiento',
    shortDesc: 'Responde con la base de datos',
    group: 'automation',
    icon: Bot,
    color: '#4F46E5',
    bg: 'color-mix(in srgb, #4F46E5 14%, transparent)',
  },
  webhook: {
    label: 'Webhook / API',
    shortDesc: 'Consulta deuda, línea o ticket',
    group: 'automation',
    icon: Webhook,
    color: '#0D9488',
    bg: 'color-mix(in srgb, #0D9488 14%, transparent)',
  },
  handoff: {
    label: 'Derivar a agente',
    shortDesc: 'Asigna área y pausa el bot',
    group: 'automation',
    icon: Headphones,
    color: '#E11D48',
    bg: 'color-mix(in srgb, #E11D48 14%, transparent)',
  },
  fallback: {
    label: 'Fallback / No entendí',
    shortDesc: 'Ruta para mensajes fuera de menú',
    group: 'automation',
    icon: AlertTriangle,
    color: '#DC2626',
    bg: 'color-mix(in srgb, #DC2626 14%, transparent)',
  },
};

export const INPUT_KIND_LABELS = {
  text: 'Texto libre',
  number: 'Número',
  dni: 'DNI / RUC',
  location: 'Ubicación GPS',
  media: 'Imagen / PDF',
} as const;

export const CONDITION_KIND_LABELS = {
  schedule: 'Horario de atención',
  customer_status: 'Estado del cliente',
  variable: 'Valor de variable',
} as const;

export const BUILTIN_VARIABLES = new Set([
  'nombre',
  'precio',
  'plan',
  'telefono',
  'empresa',
  'deuda',
]);

export interface FlowIssue {
  id: string;
  nodeId: string;
  nodeTitle: string;
  severity: 'error' | 'warning';
  message: string;
}

export function extractTemplateVariables(text: string): string[] {
  const matches = text.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g) ?? [];
  return [...new Set(matches.map((m) => m.replace(/[{}]/g, '').trim()))];
}

export function getOutgoingIds(node: FlowNodeItem): string[] {
  if (node.options.length > 0) {
    return node.options.map((o) => o.nextNodeId).filter(Boolean);
  }
  return node.nextNodeId ? [node.nextNodeId] : [];
}

export function nodeUsesBranchOptions(type: FlowNodeType): boolean {
  return type === 'buttons' || type === 'list' || type === 'condition' || type === 'delay';
}

export function nodeIsTerminal(type: FlowNodeType): boolean {
  return type === 'handoff';
}

export function validateFlowNodes(nodes: FlowNodeItem[]): FlowIssue[] {
  const issues: FlowIssue[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const startNode = nodes.find((n) => n.type === 'start') ?? nodes[0];
  const reachable = new Set<string>();
  const queue: string[] = [];

  if (startNode) {
    reachable.add(startNode.id);
    queue.push(startNode.id);
  }
  // Fallback and keyword nodes can be triggered globally on unmatched/matching input
  for (const n of nodes) {
    if (n.type === 'fallback' || n.type === 'keyword') {
      reachable.add(n.id);
      queue.push(n.id);
    }
  }

  while (queue.length > 0) {
    const curId = queue.shift()!;
    const cur = byId.get(curId);
    if (!cur) continue;
    for (const nextId of getOutgoingIds(cur)) {
      if (byId.has(nextId) && !reachable.has(nextId)) {
        reachable.add(nextId);
        queue.push(nextId);
      }
    }
  }

  // Known defined variables from built-ins + input/webhook nodes
  const definedVars = new Set(BUILTIN_VARIABLES);
  for (const n of nodes) {
    if (n.type === 'input' && n.variableName?.trim()) {
      definedVars.add(n.variableName.trim());
    }
    if (n.type === 'webhook' && n.webhookSaveAs?.trim()) {
      definedVars.add(n.webhookSaveAs.trim());
    }
  }

  for (const node of nodes) {
    // Orphan check
    if (!reachable.has(node.id)) {
      issues.push({
        id: `orphan-${node.id}`,
        nodeId: node.id,
        nodeTitle: node.title,
        severity: 'warning',
        message: 'Nodo huérfano: ningún flujo llega a este bloque.',
      });
    }

    // Disconnected option outputs
    if (nodeUsesBranchOptions(node.type)) {
      for (const opt of node.options) {
        if (!opt.nextNodeId || !byId.has(opt.nextNodeId)) {
          issues.push({
            id: `opt-${node.id}-${opt.id}`,
            nodeId: node.id,
            nodeTitle: node.title,
            severity: 'warning',
            message: `La salida "${opt.label}" no está conectada.`,
          });
        }
      }
    }

    // Undefined variables in body
    const usedVars = extractTemplateVariables(node.body);
    for (const v of usedVars) {
      if (!definedVars.has(v)) {
        issues.push({
          id: `var-${node.id}-${v}`,
          nodeId: node.id,
          nodeTitle: node.title,
          severity: 'warning',
          message: `Variable {{${v}}} sin origen definido (falta un nodo de captura o webhook).`,
        });
      }
    }

    // Type-specific checks
    if (node.type === 'template') {
      if (!node.templateName?.trim()) {
        issues.push({
          id: `tpl-name-${node.id}`,
          nodeId: node.id,
          nodeTitle: node.title,
          severity: 'error',
          message: 'Falta el nombre de la plantilla aprobada.',
        });
      }
      // Check if reached from an interactive node (inside 24h session)
      const incoming = nodes.filter((other) => getOutgoingIds(other).includes(node.id));
      if (incoming.length > 0 && incoming.some((inc) => inc.type !== 'start')) {
        issues.push({
          id: `tpl-session-${node.id}`,
          nodeId: node.id,
          nodeTitle: node.title,
          severity: 'warning',
          message:
            'Plantilla usada dentro de una sesión activa. Considera convertirla a botones interactivos y reservar Plantillas para reactivación fuera de 24 h.',
        });
      }
    }

    if (node.type === 'keyword' && (!node.keywords || node.keywords.length === 0)) {
      issues.push({
        id: `kw-empty-${node.id}`,
        nodeId: node.id,
        nodeTitle: node.title,
        severity: 'warning',
        message: 'Agrega al menos una palabra clave para activar este bloque.',
      });
    }

    if (node.type === 'input' && !node.variableName?.trim()) {
      issues.push({
        id: `input-var-${node.id}`,
        nodeId: node.id,
        nodeTitle: node.title,
        severity: 'error',
        message: 'Define un nombre de variable para guardar la respuesta.',
      });
    }

    if (node.type === 'webhook') {
      const url = node.webhookUrl?.trim() ?? '';
      if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
        issues.push({
          id: `wh-url-${node.id}`,
          nodeId: node.id,
          nodeTitle: node.title,
          severity: 'error',
          message: 'La URL del webhook debe comenzar con http:// o https://.',
        });
      }
    }

    if (node.type === 'cta') {
      const url = node.ctaUrl?.trim() ?? '';
      if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
        issues.push({
          id: `cta-url-${node.id}`,
          nodeId: node.id,
          nodeTitle: node.title,
          severity: 'warning',
          message: 'Configura una URL válida para el botón CTA.',
        });
      }
    }
  }

  return issues;
}

export function createDefaultNode(type: FlowNodeType, x: number, y: number): FlowNodeItem {
  const ts = Date.now();
  const id = `node-${ts}`;
  const base: FlowNodeItem = {
    id,
    type,
    title: `Nuevo ${NODE_META[type].label}`,
    body: 'Escribe el contenido del mensaje...',
    options: [],
    nextNodeId: '',
    x,
    y,
  };

  switch (type) {
    case 'template':
      return {
        ...base,
        templateName: 'plantilla_isp',
        body: 'Hola {{nombre}}, tu plan {{plan}} está listo.',
      };
    case 'cta':
      return {
        ...base,
        body: 'Pulsa el botón para abrir tu enlace dentro de WhatsApp.',
        ctaLabel: 'Abrir enlace',
        ctaUrl: 'https://',
      };
    case 'buttons':
      return {
        ...base,
        options: [
          { id: `opt-${ts}-1`, label: 'Opción 1', nextNodeId: '' },
          { id: `opt-${ts}-2`, label: 'Opción 2', nextNodeId: '' },
        ],
      };
    case 'list':
      return {
        ...base,
        options: [{ id: `opt-${ts}-1`, label: 'Opción 1', nextNodeId: '' }],
      };
    case 'input':
      return {
        ...base,
        title: 'Capturar dato',
        body: 'Por favor, envíanos tu número de DNI o ubicación para continuar:',
        inputKind: 'dni',
        variableName: 'dni',
        validationError: 'No pudimos validar el formato. Intenta nuevamente.',
      };
    case 'condition':
      return {
        ...base,
        title: 'Evaluar condición',
        body: '¿Estamos dentro del horario de atención?',
        conditionKind: 'schedule',
        scheduleStart: '08:00',
        scheduleEnd: '20:00',
        conditionVariable: '',
        conditionOperator: 'equals',
        conditionValue: '',
        options: [
          { id: `cond-${ts}-yes`, label: 'Sí / Cumple', nextNodeId: '' },
          { id: `cond-${ts}-no`, label: 'No / Fuera', nextNodeId: '' },
        ],
      };
    case 'handoff':
      return {
        ...base,
        title: 'Derivar a asesor',
        body: 'Te estoy conectando con un asesor de Soporte. En breve te atenderemos.',
        handoffDepartment: 'Soporte',
        handoffTag: 'atencion-humana',
        handoffNote: 'Transferido desde el bot.',
        pauseBot: true,
      };
    case 'ai':
      return {
        ...base,
        title: 'Respuesta con IA',
        body: 'Responde de forma breve y cordial usando nuestra base de conocimiento.',
        aiPrompt: 'Prioriza precios y plazos oficiales de FASTLINE. No inventes datos.',
        aiUseKnowledge: true,
      };
    case 'webhook':
      return {
        ...base,
        title: 'Consultar API',
        body: 'Consultando el estado del servicio...',
        webhookMethod: 'GET',
        webhookUrl: 'https://api.tudominio.com/clientes/{{dni}}',
        webhookSaveAs: 'estado_servicio',
      };
    case 'delay':
      return {
        ...base,
        title: 'Esperar respuesta',
        body: 'Si no recibimos tu mensaje en 15 minutos, te enviaremos un recordatorio.',
        delayValue: 15,
        delayUnit: 'minutos',
        options: [
          { id: `dl-${ts}-ok`, label: 'Respondió', nextNodeId: '' },
          { id: `dl-${ts}-to`, label: 'Sin respuesta', nextNodeId: '' },
        ],
      };
    case 'keyword':
      return {
        ...base,
        title: 'Palabras clave',
        body: 'Si el cliente escribe alguna de estas palabras, continúa por este bloque:',
        keywords: ['precio', 'planes', 'internet'],
      };
    case 'fallback':
      return {
        ...base,
        title: 'No entendí',
        body: 'No logré entender tu mensaje. Elige una opción del menú o escribe "asesor".',
        maxRetries: 2,
      };
    default:
      return base;
  }
}

export function autoLayoutFlowNodes(nodes: FlowNodeItem[]): FlowNodeItem[] {
  if (nodes.length === 0) return nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const startNode = nodes.find((n) => n.type === 'start') ?? nodes[0];

  const colMap = new Map<string, number>();
  const rowOrder = new Map<string, number>();
  const queue: string[] = [startNode.id];
  colMap.set(startNode.id, 0);
  rowOrder.set(startNode.id, 0);

  let orderCounter = 1;
  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = byId.get(id);
    if (!node) continue;
    const nextCol = (colMap.get(id) ?? 0) + 1;
    const children = getOutgoingIds(node).filter((cid) => byId.has(cid));
    for (const cid of children) {
      if (!colMap.has(cid)) {
        colMap.set(cid, nextCol);
        rowOrder.set(cid, orderCounter++);
        queue.push(cid);
      }
    }
  }

  // Group nodes by column
  const columns = new Map<number, FlowNodeItem[]>();
  const unvisited: FlowNodeItem[] = [];
  for (const n of nodes) {
    if (colMap.has(n.id)) {
      const c = colMap.get(n.id)!;
      const list = columns.get(c) ?? [];
      list.push(n);
      columns.set(c, list);
    } else {
      unvisited.push(n);
    }
  }

  const COL_GAP = 350;
  const ROW_GAP = 250;
  const START_X = 48;
  const START_Y = 72;

  const positioned = new Map<string, { x: number; y: number }>();

  // Estimate vertical heights so tall nodes don't overlap
  const estimateHeight = (n: FlowNodeItem) =>
    155 + (n.options.length > 0 ? n.options.length * 38 + 12 : 0) + (n.type === 'cta' ? 40 : 0);

  for (const [col, list] of [...columns.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => (rowOrder.get(a.id) ?? 0) - (rowOrder.get(b.id) ?? 0));
    let curY = START_Y;
    for (const n of list) {
      positioned.set(n.id, { x: START_X + col * COL_GAP, y: curY });
      curY += Math.max(ROW_GAP, estimateHeight(n) + 44);
    }
  }

  if (unvisited.length > 0) {
    const maxCol = Math.max(0, ...columns.keys());
    let curY = START_Y;
    for (const n of unvisited) {
      const x = n.type === 'fallback' ? START_X : START_X + (maxCol + 1) * COL_GAP;
      const y = n.type === 'fallback' ? START_Y + 290 : curY;
      positioned.set(n.id, { x, y });
      if (n.type !== 'fallback') {
        curY += Math.max(ROW_GAP, estimateHeight(n) + 44);
      }
    }
  }

  return nodes.map((n) => {
    const p = positioned.get(n.id);
    return p ? { ...n, x: p.x, y: p.y } : n;
  });
}
