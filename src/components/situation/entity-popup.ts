import { formatTimestamp } from '@/lib/entity-presentation';
import type { EntityFeatureProperties } from '@/lib/semantic-map';

export interface EntityPopupRow {
  label: string;
  value: string;
}

export interface EntityPopupModel {
  title: string;
  subtitle: string;
  status: string;
  identity: string;
  rows: EntityPopupRow[];
}

const statusLabels: Record<string, string> = {
  IDENTIFIED: '已识别',
  UNKNOWN: '未知',
  IDENTITY_CONFLICT: '待审核',
};

function display(value: string | null): string {
  return value?.trim() || '—';
}

function coordinates(properties: EntityFeatureProperties): string {
  return `${properties.latitude.toFixed(4)}, ${properties.longitude.toFixed(4)}`;
}

export function buildEntityPopupModel(
  properties: EntityFeatureProperties,
): EntityPopupModel {
  const common = [
    { label: '坐标', value: coordinates(properties) },
    { label: '最近观测时间', value: formatTimestamp(properties.observed_at) },
  ];
  const rows =
    properties.entity_type === 'aircraft'
      ? [
          { label: '呼号', value: display(properties.callsign) },
          { label: '机型', value: display(properties.aircraft_model) },
          { label: '机舷号', value: display(properties.tail_number) },
          { label: '批号', value: display(properties.batch_number) },
          { label: '应答机号', value: display(properties.transponder_number) },
          ...common,
        ]
      : [
          { label: '呼号', value: display(properties.callsign) },
          { label: '舰级', value: display(properties.ship_class) },
          { label: 'MMSI', value: display(properties.mmsi) },
          { label: 'IMO', value: display(properties.imo) },
          { label: '注册号', value: display(properties.registration_number) },
          ...common,
        ];

  return {
    title: properties.label,
    subtitle: `${properties.entity_type === 'aircraft' ? '飞机' : '舰船'} · ${
      properties.reconnaissance_system || '未标注'
    }`,
    status:
      statusLabels[properties.identity_status] ||
      properties.identity_status ||
      '未知',
    identity: properties.entity_uuid,
    rows,
  };
}
