'use client';

import EntityStatusBadge from '@/components/semantic/EntityStatusBadge';
import {
  entityDisplayName,
  formatTimestamp,
  visibleEntityFields,
} from '@/lib/entity-presentation';
import type {
  FieldMetadata,
  SituationEntity,
} from '@/lib/platform-types';

interface Props {
  entity: SituationEntity | null;
}

const ENTITY_TYPE_LABELS: Record<SituationEntity['entity_type'], string> = {
  aircraft: '飞机',
  vessel: '舰船',
};

function renderMetadata(metadata: FieldMetadata | undefined): string | null {
  if (!metadata) return null;
  return `标注时间：${formatTimestamp(
    metadata.annotated_at,
  )} · 记录：${metadata.record_id}`;
}

export default function EntityDetailsPanel({ entity }: Props) {
  if (!entity) {
    return (
      <div className="semantic-empty semantic-empty--large">
        请选择实体
      </div>
    );
  }

  const fields = visibleEntityFields(entity);
  const location = [
    entity.entity_data.longitude,
    entity.entity_data.latitude,
  ].every((value) => typeof value === 'number' && Number.isFinite(value));

  return (
    <section className="semantic-details" aria-label="实体详情">
      <header className="semantic-details__header">
        <div>
          <div className="semantic-kicker">
            {ENTITY_TYPE_LABELS[entity.entity_type]} ·{' '}
            {entity.reconnaissance_system || '未标注侦查系统'}
          </div>
          <h2>{entityDisplayName(entity)}</h2>
          <div className="semantic-id">{entity.entity_uuid}</div>
        </div>
        <EntityStatusBadge status={entity.identity_status} />
      </header>

      <div className="semantic-summary">
        <span>
          <strong>{ENTITY_TYPE_LABELS[entity.entity_type]}</strong>
        </span>
        <span>侦查系统：{entity.reconnaissance_system || '未标注'}</span>
        <span>更新时间：{formatTimestamp(entity.updated_at)}</span>
      </div>

      <section className="semantic-section">
        <div className="semantic-section__heading">
          当前定位
        </div>
        {location ? (
          <div className="semantic-attribute-grid">
            <div className="semantic-attribute">
              <span>经度</span>
              <strong>{entity.entity_data.longitude}</strong>
            </div>
            <div className="semantic-attribute">
              <span>纬度</span>
              <strong>{entity.entity_data.latitude}</strong>
            </div>
            {typeof entity.entity_data.altitude_m === 'number' && (
              <div className="semantic-attribute">
                <span>高度（米）</span>
                <strong>{entity.entity_data.altitude_m}</strong>
              </div>
            )}
          </div>
        ) : (
          <div className="semantic-empty">暂无有效位置</div>
        )}
      </section>

      <section className="semantic-section">
        <div className="semantic-section__heading">
          实体字段 <span>{fields.length}</span>
        </div>
        {fields.length === 0 ? (
          <div className="semantic-empty">没有可展示的字段</div>
        ) : (
          <div className="semantic-attribute-grid">
            {fields.map((field) => (
              <div className="semantic-attribute" key={field.key}>
                <span>{field.label}</span>
                <strong>{String(field.value)}</strong>
                {renderMetadata(field.metadata) && (
                  <small className="semantic-field-meta">
                    {renderMetadata(field.metadata)}
                  </small>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
