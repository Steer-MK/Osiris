import type { EntityData, EntityType, SituationEntity } from '@/lib/platform-types';

export type PresentationFieldKey = Exclude<
  keyof EntityData,
  | 'entity_uuid'
  | 'entity_type'
  | 'reconnaissance_system'
  | 'identity_status'
  | '_meta'
>;

export interface VisibleEntityField {
  key: PresentationFieldKey;
  label: string;
  value: string | number;
  metadata?: EntityData['_meta'][string];
}

export const FIELD_LABELS: Record<PresentationFieldKey, string> = {
  observed_at: '观测时间',
  longitude: '经度',
  latitude: '纬度',
  altitude_m: '高度（米）',
  english_name: '英文名称',
  target_name: '目标名称',
  callsign: '呼号',
  batch_number: '批号',
  tail_number: '机舷号',
  country: '国家',
  service: '军种',
  affiliation: '隶属',
  target_nature: '目标性质',
  target_category: '目标分类',
  aircraft_model: '机型',
  ship_class: '舰级',
  category: '类别',
  reconnaissance_system_name: '侦查系统',
  identification_number: '正向识别号',
  registration_number: '注册号',
  ip: 'IP',
  mmsi: 'MMSI',
  imo: 'IMO',
  transponder_number: '应答机号',
  radar_station_number: '雷达站编号',
};

export const DISPLAY_FIELD_ORDER: PresentationFieldKey[] = [
  'target_name',
  'english_name',
  'callsign',
  'batch_number',
  'tail_number',
  'country',
  'service',
  'affiliation',
  'target_nature',
  'target_category',
  'aircraft_model',
  'ship_class',
  'category',
  'identification_number',
  'registration_number',
  'ip',
  'mmsi',
  'imo',
  'transponder_number',
  'radar_station_number',
  'observed_at',
  'longitude',
  'latitude',
  'altitude_m',
  'reconnaissance_system_name',
];

const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  aircraft: '飞机',
  vessel: '舰船',
};

const NAME_FIELDS: PresentationFieldKey[] = [
  'target_name',
  'english_name',
  'callsign',
  'tail_number',
  'batch_number',
  'imo',
  'mmsi',
  'registration_number',
  'identification_number',
];

function nonEmptyValue(value: unknown): string | number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function entityDisplayName(entity: SituationEntity): string {
  for (const field of NAME_FIELDS) {
    const value = nonEmptyValue(entity.entity_data[field]);
    if (value !== null) return String(value);
  }
  return entity.entity_uuid;
}

export function entityPrimaryIdentity(entity: SituationEntity): string {
  const identityFields: PresentationFieldKey[] =
    entity.entity_type === 'aircraft'
      ? ['tail_number', 'batch_number']
      : ['imo', 'mmsi'];

  for (const field of identityFields) {
    const value = nonEmptyValue(entity.entity_data[field]);
    if (value !== null) return String(value);
  }
  return entity.entity_uuid;
}

export function entityMatchesSearch(
  entity: SituationEntity,
  searchTerm: string,
): boolean {
  const query = searchTerm.trim().toLocaleLowerCase('zh-CN');
  if (!query) return true;

  const searchableValues = [
    entity.entity_uuid,
    entity.reconnaissance_system,
    ENTITY_TYPE_LABELS[entity.entity_type],
    ...DISPLAY_FIELD_ORDER.flatMap((field) => {
      const value = nonEmptyValue(entity.entity_data[field]);
      return value === null ? [] : [String(value), FIELD_LABELS[field]];
    }),
  ];

  return searchableValues.some((value) =>
    value.toLocaleLowerCase('zh-CN').includes(query),
  );
}

export function visibleEntityFields(
  entity: SituationEntity,
): VisibleEntityField[] {
  return DISPLAY_FIELD_ORDER.flatMap((key) => {
    const value = nonEmptyValue(entity.entity_data[key]);
    if (value === null) return [];
    return [
      {
        key,
        label: FIELD_LABELS[key],
        value,
        metadata: entity.entity_data._meta[key],
      },
    ];
  });
}

export function formatTimestamp(timestamp: string | null | undefined): string {
  if (!timestamp) return '未记录';
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '未记录';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}
