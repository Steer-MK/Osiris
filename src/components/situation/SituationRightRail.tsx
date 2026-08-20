'use client';

import {
  ClipboardCheck,
  History,
  ListFilter,
  LocateFixed,
  RefreshCw,
} from 'lucide-react';

import type { SituationRightPanel } from './situation-state';

interface Props {
  activePanel: SituationRightPanel;
  hasSelection: boolean;
  refreshing: boolean;
  onToggle: (panel: Exclude<SituationRightPanel, null>) => void;
  onRefresh: () => void;
}

const tools = [
  { panel: 'directory' as const, label: '实体目录', icon: ListFilter },
  {
    panel: 'details' as const,
    label: '当前实体',
    icon: LocateFixed,
    needsSelection: true,
  },
  {
    panel: 'track' as const,
    label: '历史轨迹',
    icon: History,
    needsSelection: true,
  },
  { panel: 'review' as const, label: '审核队列', icon: ClipboardCheck },
];

export default function SituationRightRail(props: Props) {
  return (
    <nav className="situation-right-rail" aria-label="态势工具">
      {tools.map(({ panel, label, icon: Icon, needsSelection }) => {
        const disabled = Boolean(needsSelection && !props.hasSelection);
        const active = props.activePanel === panel;

        return (
          <button
            key={panel}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={active ? 'is-active' : ''}
            onClick={() => props.onToggle(panel)}
          >
            <Icon size={16} aria-hidden="true" />
          </button>
        );
      })}
      <button
        type="button"
        aria-label="刷新数据"
        title="刷新数据"
        disabled={props.refreshing}
        onClick={props.onRefresh}
      >
        <RefreshCw
          size={16}
          className={props.refreshing ? 'situation-spin' : ''}
          aria-hidden="true"
        />
      </button>
    </nav>
  );
}
