import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  ExternalLink,
  FileCode2,
  GitBranch,
  List,
  MessageSquare,
  MousePointerClick,
  Plus,
  Save,
  Sparkles,
} from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import {
  DEFAULT_AUTOMATION_CONFIG,
  DEFAULT_BOT_RULES,
  DEFAULT_FLOW_NODES,
  DEFAULT_FOLLOW_UPS,
  DEFAULT_TRAINING_PAIRS,
  type AutomationBotConfig,
  type FlowNodeItem,
  type FlowNodeType,
} from '../lib/automationTypes.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../components/GlobalTabs.js';
import { Md3Switch } from '../components/Md3Switch.js';
import { FlowBuilderTab } from '../components/automation/FlowBuilderTab.js';
import { KnowledgeBaseTab } from '../components/automation/KnowledgeBaseTab.js';
import { BotTrainerTab } from '../components/automation/BotTrainerTab.js';
import { FollowUpTab } from '../components/automation/FollowUpTab.js';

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

  const [config, setConfig] = useState<AutomationBotConfig>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AutomationBotConfig>;
        return {
          ...DEFAULT_AUTOMATION_CONFIG,
          ...parsed,
          flows: Array.isArray(parsed.flows) && parsed.flows.length > 0 ? parsed.flows : DEFAULT_FLOW_NODES,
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
        const merged: AutomationBotConfig = {
          ...DEFAULT_AUTOMATION_CONFIG,
          ...parsed,
          flows: Array.isArray(parsed.flows) && parsed.flows.length > 0 ? parsed.flows : DEFAULT_FLOW_NODES,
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
        showToast({
          variant: 'success',
          title: 'Automatización guardada',
          description: config.enabled
            ? 'El chatbot está activo en Mensajes.'
            : 'Cambios guardados (chatbot pausado).',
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

  function triggerAddNode(type: FlowNodeType) {
    setAddMenuOpen(false);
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
                    className="absolute right-0 mt-2 z-50 w-48 rounded-2xl border p-1.5 shadow-xl space-y-0.5"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    {(
                      [
                        { type: 'message', label: 'Mensaje', icon: MessageSquare, color: '#0070F3' },
                        { type: 'buttons', label: 'Botones', icon: MousePointerClick, color: '#7C3AED' },
                        { type: 'list', label: 'Lista', icon: List, color: '#D97706' },
                        { type: 'template', label: 'Plantilla', icon: FileCode2, color: '#0891B2' },
                        { type: 'cta', label: 'Botón CTA (URL)', icon: ExternalLink, color: '#059669' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => triggerAddNode(opt.type)}
                        className="w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-subtle)] cursor-pointer text-left"
                      >
                        <opt.icon className="w-4 h-4 shrink-0" style={{ color: opt.color }} />
                        <span>{opt.label}</span>
                      </button>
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
      {activeTab === 'flows' && (
        <FlowBuilderTab
          nodes={config.flows}
          onChange={(flows: FlowNodeItem[]) => setConfig((p) => ({ ...p, flows }))}
          addNodeRequest={newNodeRequest}
        />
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
