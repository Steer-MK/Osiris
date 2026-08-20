'use client';

import { ChevronLeft, Eye, EyeOff, PanelLeftOpen, Radar, X } from 'lucide-react';

import type { ReconnaissancePanelState } from '@/components/situation/situation-state';
import type { SituationEntity } from '@/lib/platform-types';

export interface ReconnaissanceSystemStat {
  name: string;
  total: number;
  aircraft: number;
  vessels: number;
}

interface Props {
  open: boolean;
  displayState?: ReconnaissancePanelState;
  entities: SituationEntity[];
  visibility: Record<string, boolean>;
  onVisibilityChange: (systemName: string, visible: boolean) => void;
  onShowAll: () => void;
  onOpen?: () => void;
  onCollapse?: () => void;
  onClose: () => void;
}

function systemName(entity: SituationEntity): string {
  return (
    entity.reconnaissance_system.trim() ||
    entity.entity_data.reconnaissance_system_name?.trim() ||
    '未标注'
  );
}

export function buildReconnaissanceSystemStats(
  entities: SituationEntity[],
): ReconnaissanceSystemStat[] {
  const stats = new Map<string, ReconnaissanceSystemStat>();

  for (const entity of entities) {
    const name = systemName(entity);
    const current = stats.get(name) || {
      name,
      total: 0,
      aircraft: 0,
      vessels: 0,
    };
    current.total += 1;
    if (entity.entity_type === 'aircraft') current.aircraft += 1;
    if (entity.entity_type === 'vessel') current.vessels += 1;
    stats.set(name, current);
  }

  return [...stats.values()].sort((left, right) =>
    left.name.localeCompare(right.name, 'zh-CN'),
  );
}

export default function ReconnaissanceSystemDrawer({
  open,
  displayState,
  entities,
  visibility,
  onVisibilityChange,
  onShowAll,
  onOpen,
  onCollapse,
  onClose,
}: Props) {
  const state = displayState || (open ? 'expanded' : 'closed');

  if (state !== 'expanded') {
    const label =
      state === 'collapsed' ? '展开侦查系统' : '打开侦查系统';
    return (
      <button
        className={`semantic-recon-entry semantic-recon-entry--${state}`}
        type="button"
        onClick={onOpen}
        title={label}
        aria-label={label}
      >
        <PanelLeftOpen size={16} aria-hidden="true" />
        {state === 'collapsed' && <span>侦查系统</span>}
      </button>
    );
  }

  const stats = buildReconnaissanceSystemStats(entities);
  const totalEntities = stats.reduce((sum, item) => sum + item.total, 0);

  return (
    <aside className="semantic-recon-drawer" aria-label="侦查系统">
      <header className="semantic-recon-drawer__header">
        <div>
          <div className="semantic-kicker">数据显隐</div>
          <h2>
            <Radar size={15} aria-hidden="true" />
            侦查系统
          </h2>
        </div>
        <div className="semantic-recon-drawer__controls">
          <button
            className="semantic-icon-button"
            type="button"
            onClick={onCollapse}
            title="收缩侦查系统"
            aria-label="收缩侦查系统"
          >
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <button
            className="semantic-icon-button"
            type="button"
            onClick={onClose}
            title="关闭侦查系统"
            aria-label="关闭侦查系统"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="semantic-recon-drawer__summary">
        <span>系统：{stats.length}</span>
        <span>实体：{totalEntities}</span>
        <button type="button" onClick={onShowAll}>
          全部显示
        </button>
      </div>

      {stats.length === 0 ? (
        <div className="semantic-empty">暂无侦查系统数据</div>
      ) : (
        <div className="semantic-recon-drawer__list">
          {stats.map((stat) => {
            const visible = visibility[stat.name] !== false;
            return (
              <div className="semantic-recon-system" key={stat.name}>
                <div className="semantic-recon-system__body">
                  <strong>{stat.name}</strong>
                  <small>
                    总数 {stat.total} · 飞机 {stat.aircraft} · 舰船{' '}
                    {stat.vessels}
                  </small>
                </div>
                <button
                  className={`semantic-recon-system__toggle ${
                    visible ? 'semantic-recon-system__toggle--on' : ''
                  }`}
                  type="button"
                  aria-pressed={visible}
                  aria-label={`${visible ? '隐藏' : '显示'}${stat.name}`}
                  title={`${visible ? '隐藏' : '显示'}${stat.name}`}
                  onClick={() =>
                    onVisibilityChange(stat.name, !visible)
                  }
                >
                  {visible ? (
                    <Eye size={14} aria-hidden="true" />
                  ) : (
                    <EyeOff size={14} aria-hidden="true" />
                  )}
                  <span>{visible ? '已显示' : '已隐藏'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
