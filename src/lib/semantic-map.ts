import { entityDisplayName } from '@/lib/entity-presentation';
import type { SituationEntity, TrackPoint } from '@/lib/platform-types';

export type EntityFeatureProperties = {
  entity_uuid: string;
  entity_type: SituationEntity['entity_type'];
  reconnaissance_system: string;
  identity_status: string;
  label: string;
  observed_at: string | null;
  longitude: number;
  latitude: number;
  callsign: string | null;
  aircraft_model: string | null;
  tail_number: string | null;
  batch_number: string | null;
  transponder_number: string | null;
  ship_class: string | null;
  mmsi: string | null;
  imo: string | null;
  registration_number: string | null;
};

export interface EntityMapFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: EntityFeatureProperties;
}

export interface TrackLineFeature {
  type: 'Feature';
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  properties: {
    entity_uuid: string;
    point_count: number;
  };
}

export interface TrackPointFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: {
    track_point_id: string;
    entity_uuid: string;
    unified_record_id: string;
    observed_at: string;
  };
}

export type SituationMapFeature =
  | EntityMapFeature
  | TrackLineFeature
  | TrackPointFeature;

export interface SituationMapFeatureCollection {
  type: 'FeatureCollection';
  features: SituationMapFeature[];
}

function validCoordinates(
  longitude: number | null | undefined,
  latitude: number | null | undefined,
): [number, number] | null {
  if (
    typeof longitude !== 'number' ||
    typeof latitude !== 'number' ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    return null;
  }
  return [longitude, latitude];
}

export function toEntityFeature(
  entity: SituationEntity,
): EntityMapFeature | null {
  const coordinates = validCoordinates(
    entity.entity_data.longitude,
    entity.entity_data.latitude,
  );
  if (!coordinates) return null;

  return {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates,
    },
    properties: {
      entity_uuid: entity.entity_uuid,
      entity_type: entity.entity_type,
      reconnaissance_system: entity.reconnaissance_system,
      identity_status: entity.identity_status,
      label: entityDisplayName(entity),
      observed_at: entity.entity_data.observed_at,
      longitude: coordinates[0],
      latitude: coordinates[1],
      callsign: entity.entity_data.callsign,
      aircraft_model: entity.entity_data.aircraft_model,
      tail_number: entity.entity_data.tail_number,
      batch_number: entity.entity_data.batch_number,
      transponder_number: entity.entity_data.transponder_number,
      ship_class: entity.entity_data.ship_class,
      mmsi: entity.entity_data.mmsi,
      imo: entity.entity_data.imo,
      registration_number: entity.entity_data.registration_number,
    },
  };
}

export function toEntityFeatureCollection(
  entities: SituationEntity[],
): { type: 'FeatureCollection'; features: EntityMapFeature[] } {
  return {
    type: 'FeatureCollection',
    features: entities.flatMap((entity) => {
      const feature = toEntityFeature(entity);
      return feature ? [feature] : [];
    }),
  };
}

function sortTrackPoints(points: TrackPoint[]): TrackPoint[] {
  return points
    .filter((point) => validCoordinates(point.longitude, point.latitude))
    .sort((left, right) => {
      const timeDifference =
        new Date(left.observed_at).getTime() -
        new Date(right.observed_at).getTime();
      return timeDifference || left.track_point_id.localeCompare(right.track_point_id);
    });
}

export function toTrackFeatureCollection(
  points: TrackPoint[],
): SituationMapFeatureCollection {
  const sortedPoints = sortTrackPoints(points);
  const features: SituationMapFeature[] = [];

  if (sortedPoints.length >= 2) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: sortedPoints.map(
          (point) => [point.longitude, point.latitude] as [number, number],
        ),
      },
      properties: {
        entity_uuid: sortedPoints[0].entity_uuid,
        point_count: sortedPoints.length,
      },
    });
  }

  features.push(
    ...sortedPoints.map((point) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: [point.longitude, point.latitude] as [number, number],
      },
      properties: {
        track_point_id: point.track_point_id,
        entity_uuid: point.entity_uuid,
        unified_record_id: point.unified_record_id,
        observed_at: point.observed_at,
      },
    })),
  );

  return {
    type: 'FeatureCollection',
    features,
  };
}
