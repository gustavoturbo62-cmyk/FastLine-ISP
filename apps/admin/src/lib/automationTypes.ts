export type FlowNodeType = 'start' | 'message' | 'buttons' | 'list' | 'template' | 'cta';

export interface FlowButtonOption {
  id: string;
  label: string;
  nextNodeId: string;
}

export interface FlowNodeItem {
  id: string;
  type: FlowNodeType;
  title: string;
  body: string;
  options: FlowButtonOption[];
  nextNodeId: string;
  templateName?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  x?: number;
  y?: number;
}

export interface BotRuleItem {
  id: string;
  keyword: string;
  response: string;
  enabled: boolean;
}

export interface TrainerPairItem {
  id: string;
  question: string;
  answer: string;
}

export interface FollowUpItem {
  id: string;
  title: string;
  delayValue: number;
  delayUnit: 'minutos' | 'horas' | 'días';
  trigger: 'Nuevo chat' | 'Acta programada' | 'Acta instalada' | 'Pago pendiente';
  body: string;
  enabled: boolean;
}

export interface AutomationBotConfig {
  enabled: boolean;
  botName: string;
  welcomeMessage: string;
  fallbackMessage: string;
  scheduleNote: string;
  businessContext: string;
  disabledServiceIds: string[];
  flows: FlowNodeItem[];
  rules: BotRuleItem[];
  trainingPairs: TrainerPairItem[];
  followUps: FollowUpItem[];
}

export const DEFAULT_FLOW_NODES: FlowNodeItem[] = [
  {
    id: 'node-start',
    type: 'start',
    title: 'Inicio de conversación',
    body: '¡Hola {{nombre}}! Soy FASTLINE Bot. ¿Cómo puedo ayudarte hoy?',
    options: [],
    nextNodeId: 'node-menu',
  },
  {
    id: 'node-menu',
    type: 'buttons',
    title: 'Menú principal',
    body: 'Elige una opción para atenderte más rápido:',
    options: [
      { id: 'opt-1', label: 'Ver planes', nextNodeId: 'node-planes' },
      { id: 'opt-2', label: 'Soporte técnico', nextNodeId: 'node-soporte' },
      { id: 'opt-3', label: 'Pagos', nextNodeId: 'node-pagos' },
    ],
    nextNodeId: '',
  },
  {
    id: 'node-planes',
    type: 'template',
    title: 'Planes de Fibra',
    templateName: 'catalogo_planes_v1',
    body: 'Tenemos planes de fibra óptica desde {{precio}}. ¿Deseas verificar cobertura en tu zona?',
    options: [],
    nextNodeId: '',
  },
  {
    id: 'node-soporte',
    type: 'list',
    title: 'Opciones de soporte',
    body: 'Selecciona el inconveniente que presentas:',
    options: [
      { id: 'sup-1', label: 'Sin conexión', nextNodeId: '' },
      { id: 'sup-2', label: 'Internet lento', nextNodeId: '' },
      { id: 'sup-3', label: 'Cambio de clave Wi-Fi', nextNodeId: '' },
    ],
    nextNodeId: '',
  },
  {
    id: 'node-pagos',
    type: 'message',
    title: 'Medios de pago',
    body: 'Puedes pagar por transferencia, Yape/Plin o en oficina. Envíanos tu comprobante por aquí.',
    options: [],
    nextNodeId: '',
  },
];

export const DEFAULT_BOT_RULES: BotRuleItem[] = [
  {
    id: 'r-precio',
    keyword: 'precio, plan, planes, tarifa, velocidad',
    response:
      'Tenemos planes de fibra óptica FTTH con descarga ilimitada y todos los precios incluyen IGV. La velocidad mínima garantizada es el 70% de la máxima (medida por cable Ethernet).',
    enabled: true,
  },
  {
    id: 'r-soporte',
    keyword: 'soporte, lento, internet, caido, averia, falla',
    response:
      'Todo reporte por falla tiene un plazo de atención de 12 a 24 horas. Estamos verificando tu potencia óptica; un asesor tomará control si requieres visita técnica.',
    enabled: true,
  },
  {
    id: 'r-instalacion',
    keyword: 'instalacion, instalar, agenda, plazo',
    response:
      'La instalación se realiza en un plazo máximo de 2 días hábiles desde la contratación, previa coordinación. Si no se logra instalar, devolvemos tu pago en máx. 7 días hábiles.',
    enabled: true,
  },
  {
    id: 'r-baja',
    keyword: 'baja, cancelar, retiro, equipo, onu, devolucion',
    response:
      'La baja del servicio se ejecuta en un plazo máximo de 5 días hábiles (o con 1 mes de anticipación). Los equipos en comodato deben devolverse dentro de los 15 días calendario.',
    enabled: true,
  },
  {
    id: 'r-filtro',
    keyword: 'filtro, bloqueo, parental, paginas',
    response:
      'Puedes solicitar de forma gratuita la activación o desactivación del filtro de bloqueo de páginas de contenido pornográfico o violento.',
    enabled: true,
  },
];

export const DEFAULT_TRAINING_PAIRS: TrainerPairItem[] = [
  {
    id: 'tr-1',
    question: '¿Cuánto demora la instalación?',
    answer:
      'La instalación se realiza en un plazo máximo de 2 días hábiles desde la contratación, previa coordinación.',
  },
  {
    id: 'tr-2',
    question: '¿Cuál es la velocidad mínima garantizada?',
    answer:
      'La velocidad mínima garantizada es el 70% de la velocidad máxima contratada, medida por cable Ethernet.',
  },
  {
    id: 'tr-3',
    question: '¿Cuánto tardan en arreglar una falla?',
    answer:
      'Todo reporte por falla de servicio tiene un plazo de atención de 12 a 24 horas.',
  },
  {
    id: 'tr-4',
    question: '¿Qué pasa con los equipos si doy de baja el servicio?',
    answer:
      'La baja se ejecuta en máx. 5 días hábiles y los equipos entregados en comodato (ONU/router) deben devolverse dentro de los 15 días calendario.',
  },
];

export const DEFAULT_FOLLOW_UPS: FollowUpItem[] = [
  {
    id: 'fu-1',
    title: 'Confirmación de visita técnica',
    delayValue: 2,
    delayUnit: 'horas',
    trigger: 'Acta programada',
    body: 'Hola {{nombre}}, te recordamos que tu instalación está programada. Nuestro técnico se comunicará antes de llegar.',
    enabled: true,
  },
  {
    id: 'fu-2',
    title: 'Encuesta post-instalación',
    delayValue: 1,
    delayUnit: 'días',
    trigger: 'Acta instalada',
    body: '¡Hola {{nombre}}! ¿Cómo ha funcionado tu nuevo servicio de internet? Cuéntanos si todo va excelente.',
    enabled: true,
  },
  {
    id: 'fu-3',
    title: 'Recordatorio de pago',
    delayValue: 2,
    delayUnit: 'días',
    trigger: 'Pago pendiente',
    body: 'Hola {{nombre}}, tu recibo está próximo a vencer. Envíanos tu comprobante por este chat para registrarlo.',
    enabled: true,
  },
];

export const DEFAULT_AUTOMATION_CONFIG: AutomationBotConfig = {
  enabled: false,
  botName: 'FASTLINE Bot',
  welcomeMessage: '¡Hola! Soy el asistente virtual de FASTLINE. ¿En qué puedo ayudarte hoy?',
  fallbackMessage:
    'Gracias por escribirnos. En un momento un asesor tomará el control de este chat para ayudarte.',
  scheduleNote: 'Atención automática 24/7',
  businessContext: 'Pagos por transferencia, Yape/Plin y efectivo. Instalaciones en 24–48 horas.',
  disabledServiceIds: [],
  flows: DEFAULT_FLOW_NODES,
  rules: DEFAULT_BOT_RULES,
  trainingPairs: DEFAULT_TRAINING_PAIRS,
  followUps: DEFAULT_FOLLOW_UPS,
};
