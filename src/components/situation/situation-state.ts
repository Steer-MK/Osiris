import type { SituationEntity } from '@/lib/platform-types';

export type SituationShortcutAction =
  | 'fullscreen'
  | 'reset'
  | 'close'
  | 'help';

export type ReconnaissancePanelState = 'expanded' | 'collapsed' | 'closed';

export type SituationRightPanel =
  | 'directory'
  | 'details'
  | 'track'
  | 'review'
  | null;

export type ReconnaissancePanelAction = 'open' | 'collapse' | 'close';

function entitySystem(entity: SituationEntity): string {
  return (
    entity.reconnaissance_system.trim() ||
    entity.entity_data.reconnaissance_system_name?.trim() ||
    '未标注'
  );
}

export function filterVisibleEntities(
  entities: SituationEntity[],
  systemVisibility: Record<string, boolean>,
): SituationEntity[] {
  return entities.filter(
    (entity) => systemVisibility[entitySystem(entity)] !== false,
  );
}

export function selectedEntityAfterVisibilityChange(
  selectedEntityId: string | null,
  entities: SituationEntity[],
  systemVisibility: Record<string, boolean>,
): string | null {
  if (!selectedEntityId) return null;
  return filterVisibleEntities(entities, systemVisibility).some(
    (entity) => entity.entity_uuid === selectedEntityId,
  )
    ? selectedEntityId
    : null;
}

export function getSituationShortcutAction(
  key: string,
): SituationShortcutAction | null {
  if (key.toLowerCase() === 'f') return 'fullscreen';
  if (key.toLowerCase() === 'r') return 'reset';
  if (key === 'Escape') return 'close';
  if (key === '?') return 'help';
  return null;
}

export function toggleRightPanel(
  current: SituationRightPanel,
  requested: Exclude<SituationRightPanel, null>,
): SituationRightPanel {
  return current === requested ? null : requested;
}

export function nextReconnaissancePanelState(
  current: ReconnaissancePanelState,
  action: ReconnaissancePanelAction,
): ReconnaissancePanelState {
  if (action === 'open') return 'expanded';
  if (action === 'collapse' && current === 'expanded') return 'collapsed';
  if (action === 'close') return 'closed';
  return current;
}

export function closeWorkspacePanels(
  rightPanel: SituationRightPanel,
  reconnaissancePanel: ReconnaissancePanelState,
): {
  rightPanel: SituationRightPanel;
  reconnaissancePanel: ReconnaissancePanelState;
} {
  return {
    rightPanel: rightPanel ? null : rightPanel,
    reconnaissancePanel,
  };
}
