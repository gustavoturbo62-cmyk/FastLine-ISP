import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  GitBranch,
  Plus,
  Save,
  Sparkles,
} from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import {
  DEFAULT_AUTOMATION_CONFIG,
  DEFAULT_BOT_RULES,
  DEFAULT_FLOW_DEFINITIONS,
  DEFAULT_FLOW_NODES,
  DEFAULT_FOLLOW_UPS,
  DEFAULT_TRAINING_PAIRS,
  type AutomationBotConfig,
  type FlowDefinition,
  type FlowNodeItem,
  type FlowNodeType,
} from '../lib/automationTypes.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { Md3Switch } from '../components/Md3Switch.js';
import { FlowBuilderTab } from '../components/automation/FlowBuilderTab.js';
import { FlowTriggerBar, type FlowViewMode } from '../components/automation/FlowTriggerBar.js';
import { FlowJsonView } from '../components/automation/FlowJsonView.js';
import { NODE_META } from '../components/automation/flowUtils.js';
import { KnowledgeBaseTab } from '../components/automation/KnowledgeBaseTab.js';
import { BotTrainerTab } from '../components/automation/BotTrainerTab.js';
import { FollowUpTab } from '../components/automation/FollowUpTab.js';

const ADD_MENU_GROUPS: ReadonlyArray<{
  label: string;
  types: ReadonlyArray<FlowNodeType>;
}> = [
  { label: 'Mensajes e interacción', types: ['message', 'buttons', 'list', 'cta', 'template'] },
  { label: 'Lógica y datos', types: ['keyword', 'input', 'condition', 'delay'] },
  { label: 'Automatización y atención', types: ['ai', 'webhook', 'handoff', 'fallback'] },
];

type AutoTabId = 'flows' | 'knowledge' | 'trainer' | 'followup';

const AUTO_TABS: ReadonlyArray<GlobalTabItem<AutoTabId>> = [
  { id: 'flows', label: 'Flujos', icon: GitBranch },
  { id: 'knowledge', label: 'Base de conocimiento', icon: BookOpen },
  { id: 'trainer', label: 'Entrenador', icon: Sparkles },
  { id: 'followup', label: 'Seguimiento', icon: CalendarClock },
];

export function AutomationPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const storageKey = `fastline.automation.${user?.activeTenant?.id ?? 'default'}`;
  const [activeTab, setActiveTab] = useState<AutoTabId>('flows');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [newNodeRequest, setNewNodeRequest] = useState<{ type: FlowNodeType; seq: number } | null>(
    null,
  );
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [flowIssuesCount, setFlowIssuesCount] = useState(0);
  const [flowViewMode, setFlowViewMode] = useState<FlowViewMode>('builder');
  const [activeFlowId, setActiveFlowId] = useState<string>('flow-welcome');

  function ensureFlowDefinitions(parsed: Partial<AutomationBotConfig>): FlowDefinition[] {
    if (Array.isArray(parsed.flowDefinitions) && parsed.flowDefinitions.length > 0) {
      return parsed.flowDefinitions;
    }
    const baseNodes =
      Array.isArray(parsed.flows) && parsed.flows.length > 0 ? parsed.flows : DEFAULT_FLOW_NODES;
    return [{ ...DEFAULT_FLOW_DEFINITIONS[0], nodes: baseNodes }];
  }

  const [config, setConfig] = useState<AutomationBotConfig>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AutomationBotConfig>;
        const defs = ensureFlowDefinitions(parsed);
        return {
          ...DEFAULT_AUTOMATION_CONFIG,
          ...parsed,
          flows: defs[0]?.nodes ?? DEFAULT_FLOW_NODES,
          flowDefinitions: defs,
          rules: Array.isArray(parsed.rules) ? parsed.rules : DEFAULT_BOT_RULES,
          trainingPairs: Array.isArray(parsed.trainingPairs)
            ? parsed.trainingPairs
            : DEFAULT_TRAINING_PAIRS,
          followUps: Array.isArray(parsed.followUps) ? parsed.followUps : DEFAULT_FOLLOW_UPS,
          disabledServiceIds: Array.isArray(parsed.disabledServiceIds)
            ? parsed.disabledServiceIds
            : [],
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_AUTOMATION_CONFIG;
  });

  const loadServices = useCallback(() => {
    void apiFetch<ServiceItem[]>('/admin/api/v1/services').then((res) => {
      if (res.ok) setServices(res.data);
    });
  }, []);

  useEffect(() => {
    loadServices();
    let cancelled = false;
    void apiFetch<{ automationConfig?: Partial<AutomationBotConfig> | null }>(
      '/admin/api/v1/settings/workspace-config',
    ).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data?.automationConfig && typeof res.data.automationConfig === 'object') {
        const parsed = res.data.automationConfig;
        const defs = ensureFlowDefinitions(parsed);
        const merged: AutomationBotConfig = {
          ...DEFAULT_AUTOMATION_CONFIG,
          ...parsed,
          flows: defs[0]?.nodes ?? DEFAULT_FLOW_NODES,
          flowDefinitions: defs,
          rules: Array.isArray(parsed.rules) ? parsed.rules : DEFAULT_BOT_RULES,
          trainingPairs: Array.isArray(parsed.trainingPairs)
            ? parsed.trainingPairs
            : DEFAULT_TRAINING_PAIRS,
          followUps: Array.isArray(parsed.followUps) ? parsed.followUps : DEFAULT_FOLLOW_UPS,
          disabledServiceIds: Array.isArray(parsed.disabledServiceIds)
            ? parsed.disabledServiceIds
            : [],
        };
        setConfig(merged);
        setActiveFlowId((cur) => (defs.some((d) => d.id === cur) ? cur : defs[0].id));
        try {
          localStorage.setItem(storageKey, JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, loadServices]);

  async function handleSave() {
    setSaving(true);
    try {
      try {
        localStorage.setItem(storageKey, JSON.stringify(config));
      } catch {
        // ignore
      }
      const res = await apiFetch('/admin/api/v1/settings/workspace-config', {
        method: 'PUT',
        body: JSON.stringify({ automationConfig: config }),
      });
      if (res.ok) {
        const warnSuffix =
          flowIssuesCount > 0
            ? ` Hay ${flowIssuesCount} ${flowIssuesCount === 1 ? 'aviso' : 'avisos'} en el flujo.`
            : '';
        showToast({
          variant: flowIssuesCount > 0 && config.enabled ? 'info' : 'success',
          title: 'Automatización guardada',
          description: (config.enabled
            ? 'El chatbot está activo en Mensajes.'
            : 'Cambios guardados (chatbot pausado).') + warnSuffix,
        });
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo guardar',
          description: res.error.message,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  function toggleService(id: string) {
    setConfig((prev) => ({
      ...prev,
      disabledServiceIds: prev.disabledServiceIds.includes(id)
        ? prev.disabledServiceIds.filter((s) => s !== id)
        : [...prev.disabledServiceIds, id],
    }));
  }

  const flowDefinitions =
    config.flowDefinitions && config.flowDefinitions.length > 0
      ? config.flowDefinitions
      : DEFAULT_FLOW_DEFINITIONS;
  const activeFlow = flowDefinitions.find((f) => f.id === activeFlowId) ?? flowDefinitions[0];

  function commitFlowDefinitions(nextDefs: FlowDefinition[]) {
    const primary = nextDefs.find((f) => f.published) ?? nextDefs[0];
    setConfig((p) => ({
      ...p,
      flowDefinitions: nextDefs,
      flows: primary?.nodes ?? p.flows,
    }));
  }

  function updateActiveFlow(patch: Partial<FlowDefinition>) {
    commitFlowDefinitions(
      flowDefinitions.map((f) => (f.id === activeFlow.id ? { ...f, ...patch } : f)),
    );
  }

  function createFlow() {
    const id = `flow-${Date.now()}`;
    const newFlow: FlowDefinition = {
      id,
      name: `Nuevo flujo ${flowDefinitions.length + 1}`,
      channel: 'all',
      trigger: 'keyword',
      keywords: [],
      priority: flowDefinitions.length + 1,
      published: false,
      nodes: [
        {
          id: `node-start-${Date.now()}`,
          type: 'start',
          title: 'Inicio de conversación',
          body: '¡Hola {{nombre}}! ¿Cómo podemos ayudarte?',
          options: [],
          nextNodeId: '',
        },
      ],
    };
    commitFlowDefinitions([...flowDefinitions, newFlow]);
    setActiveFlowId(id);
    setFlowViewMode('builder');
  }

  function duplicateFlow(flowId: string) {
    const src = flowDefinitions.find((f) => f.id === flowId);
    if (!src) return;
    const id = `flow-${Date.now()}`;
    const copy: FlowDefinition = {
      ...src,
      id,
      name: `${src.name} (copia)`,
      published: false,
      priority: flowDefinitions.length + 1,
      nodes: JSON.parse(JSON.stringify(src.nodes)) as FlowNodeItem[],
    };
    commitFlowDefinitions([...flowDefinitions, copy]);
    setActiveFlowId(id);
  }

  function deleteFlow(flowId: string) {
    if (flowDefinitions.length <= 1) return;
    const next = flowDefinitions.filter((f) => f.id !== flowId);
    commitFlowDefinitions(next);
    if (activeFlowId === flowId) {
      setActiveFlowId(next[0].id);
    }
  }

  function triggerAddNode(type: FlowNodeType) {
    setAddMenuOpen(false);
    setFlowViewMode('builder');
    setNewNodeRequest({ type, seq: Date.now() });
  }

  return (
    <div className="space-y-4 pb-24 md:pb-6 min-w-0">
      {/* Unified Single Top Bar: 4 Tabs (left) + Agregar / Activar bot / Guardar (right, single line) */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <GlobalTabs
            tabs={AUTO_TABS}
            activeTab={activeTab}
            onChange={setActiveTab}
            ariaLabel="Secciones de automatización"
          />
        </div>

        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          {activeTab === 'flows' && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAddMenuOpen((v) => !v)}
                className="h-10 px-4 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 hover:border-[var(--brand-accent)] whitespace-nowrap"
                style={{
                  borderColor: addMenuOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: addMenuOpen
                    ? 'var(--md3-accent-container)'
                    : 'var(--bg-surface)',
                  color: addMenuOpen ? 'var(--brand-accent)' : 'var(--text-primary)',
                }}
              >
                <Plus className="w-4 h-4" />
                <span>Agregar</span>
              </button>

              {addMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setAddMenuOpen(false)}
                  />
                  <div
                    className="absolute right-0 mt-2 z-50 w-72 max-h-[70vh] overflow-y-auto rounded-2xl border p-2 shadow-xl space-y-2.5"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    {ADD_MENU_GROUPS.map((group) => (
                      <div key={group.label} className="space-y-0.5">
                        <div
                          className="px-2.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {group.label}
                        </div>
                        {group.types.map((type) => {
                          const meta = NODE_META[type];
                          return (
                            <button
                              key={type}
                              type="button"
                              onClick={() => triggerAddNode(type)}
                              className="w-full px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left transition-colors"
                            >
                              <span
                                className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0"
                                style={{ backgroundColor: meta.bg, color: meta.color }}
                              >
                                <meta.icon className="w-3.5 h-3.5" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold leading-tight">
                                  {meta.label}
                                </span>
                                <span
                                  className="block text-[10px] truncate"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {meta.shortDesc}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="shrink-0">
            <Md3Switch
              label="Activar bot"
              checked={config.enabled}
              onChange={(v) => setConfig((p) => ({ ...p, enabled: v }))}
            />
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50 shrink-0 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--brand-primary)',
              color: 'var(--brand-primary-foreground)',
            }}
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Guardar'}</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {/* Tab Content */}
      {activeTab === 'flows' && (
        <div className="space-y-3">
          <FlowTriggerBar
            flows={flowDefinitions}
            activeFlow={activeFlow}
            viewMode={flowViewMode}
            onViewModeChange={setFlowViewMode}
            onSelectFlow={setActiveFlowId}
            onCreateFlow={createFlow}
            onDuplicateFlow={duplicateFlow}
            onDeleteFlow={deleteFlow}
            onUpdateFlow={updateActiveFlow}
          />

          {flowViewMode === 'builder' ? (
            <FlowBuilderTab
              nodes={activeFlow.nodes}
              onChange={(nodes: FlowNodeItem[]) => updateActiveFlow({ nodes })}
              addNodeRequest={newNodeRequest}
              rules={config.rules}
              trainingPairs={config.trainingPairs}
              onIssuesCountChange={setFlowIssuesCount}
            />
          ) : (
            <FlowJsonView
              flow={activeFlow}
              onApply={(updated) => {
                updateActiveFlow(updated);
                showToast({
                  variant: 'success',
                  title: 'JSON aplicado',
                  description: `Se actualizó el flujo "${updated.name}".`,
                });
              }}
            />
          )}
        </div>
      )}

      {activeTab === 'knowledge' && (
        <KnowledgeBaseTab
          services={services}
          onRefreshServices={loadServices}
          disabledServiceIds={config.disabledServiceIds}
          onToggleService={toggleService}
          businessContext={config.businessContext}
          onBusinessContextChange={(businessContext) =>
            setConfig((p) => ({ ...p, businessContext }))
          }
          rules={config.rules}
          onRulesChange={(rules) => setConfig((p) => ({ ...p, rules }))}
        />
      )}

      {activeTab === 'trainer' && (
        <BotTrainerTab
          config={config}
          services={services}
          onTrainingPairsChange={(trainingPairs) =>
            setConfig((p) => ({ ...p, trainingPairs }))
          }
        />
      )}

      {activeTab === 'followup' && (
        <FollowUpTab
          items={config.followUps}
          onChange={(followUps) => setConfig((p) => ({ ...p, followUps }))}
        />
      )}
    </div>
  );
}
