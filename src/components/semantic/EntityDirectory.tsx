'use client';

import { Search } from 'lucide-react';

import EntityStatusBadge from '@/components/semantic/EntityStatusBadge';
import {
  entityDisplayName,
  entityMatchesSearch,
  formatTimestamp,
} from '@/lib/entity-presentation';
import type { EntityType, SituationEntity } from '@/lib/platform-types';

interface Props {
  entities: SituationEntity[];
  selectedId: string | null;
  searchTerm: string;
  loading: boolean;
  onSearchChange: (value: string) => void;
  onSelect: (entityUuid: string) => void;
}

const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  aircraft: '飞机',
  vessel: '舰船',
};

const ENTITY_TYPE_ORDER: EntityType[] = ['aircraft', 'vessel'];

function entityUpdatedAt(entity: SituationEntity): string {
  return entity.updated_at || entity.entity_data.observed_at || '';
}

function entitySystem(entity: SituationEntity): string {
  return entity.reconnaissance_system || entity.entity_data.reconnaissance_system_name || '未标注';
}

export default function EntityDirectory({
  entities,
  selectedId,
  searchTerm,
  loading,
  onSearchChange,
  onSelect,
}: Props) {
  const filteredEntities = entities.filter((entity) =>
    entityMatchesSearch(entity, searchTerm),
  );

  return (
    <section className="semantic-directory" aria-label="实体目录">
      <div className="semantic-panel-heading">
        <div>
          <div className="semantic-kicker">态势实体</div>
          <h1>实体目录</h1>
        </div>
        <span className="semantic-count">{filteredEntities.length}</span>
      </div>

      <label className="semantic-search">
        <Search size={13} aria-hidden="true" />
        <input
          value={searchTerm}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="搜索名称、编号或侦查系统"
          aria-label="搜索实体"
        />
      </label>

      <div className="semantic-directory__list">
        {loading ? (
          <div className="semantic-loading">正在加载实体</div>
        ) : filteredEntities.length === 0 ? (
          <div className="semantic-empty">
            {entities.length === 0 ? '暂无实体数据' : '没有匹配的实体'}
          </div>
        ) : (
          ENTITY_TYPE_ORDER.map((entityType) => {
            const group = filteredEntities.filter(
              (entity) => entity.entity_type === entityType,
            );
            if (group.length === 0) return null;

            return (
              <section
                className="semantic-directory__group"
                key={entityType}
                aria-labelledby={`entity-group-${entityType}`}
              >
                <div
                  className="semantic-section__heading"
                  id={`entity-group-${entityType}`}
                >
                  {ENTITY_TYPE_LABELS[entityType]}
                  <span>{group.length}</span>
                </div>
                {group.map((entity) => (
                  <button
                    className={`semantic-entity-row ${
                      selectedId === entity.entity_uuid
                        ? 'semantic-entity-row--selected'
                        : ''
                    }`}
                    key={entity.entity_uuid}
                    onClick={() => onSelect(entity.entity_uuid)}
                    type="button"
                  >
                    <span className="semantic-entity-row__marker" />
                    <span className="semantic-entity-row__body">
                      <strong>{entityDisplayName(entity)}</strong>
                      <small>
                        {entitySystem(entity)} · 更新时间{' '}
                        {formatTimestamp(entityUpdatedAt(entity))}
                      </small>
                    </span>
                    <EntityStatusBadge status={entity.identity_status} />
                  </button>
                ))}
              </section>
            );
          })
        )}
      </div>
    </section>
  );
}
