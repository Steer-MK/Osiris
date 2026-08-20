export type EntityType = 'aircraft' | 'vessel';

export type IdentityStatus = 'IDENTIFIED' | 'UNKNOWN' | 'IDENTITY_CONFLICT';

export interface FieldMetadata {
  observed_at: string;
  annotated_at: string;
  record_id: string;
}

export interface EntityData {
  entity_uuid: string;
  entity_type: EntityType;
  reconnaissance_system: string;
  identity_status: IdentityStatus | string;
  observed_at: string | null;
  longitude: number | null;
  latitude: number | null;
  altitude_m: number | null;
  english_name: string | null;
  target_name: string | null;
  callsign: string | null;
  batch_number: string | null;
  tail_number: string | null;
  country: string | null;
  service: string | null;
  affiliation: string | null;
  target_nature: string | null;
  target_category: string | null;
  aircraft_model: string | null;
  ship_class: string | null;
  category: string | null;
  reconnaissance_system_name: string | null;
  identification_number: string | null;
  registration_number: string | null;
  ip: string | null;
  mmsi: string | null;
  imo: string | null;
  transponder_number: string | null;
  radar_station_number: string | null;
  _meta: Record<string, FieldMetadata>;
}

export interface SituationEntity {
  entity_uuid: string;
  entity_type: EntityType;
  reconnaissance_system: string;
  identity_status: IdentityStatus | string;
  entity_data: EntityData;
  updated_at: string;
}

export interface TrackPoint {
  track_point_id: string;
  entity_uuid: string;
  unified_record_id: string;
  observed_at: string;
  longitude: number;
  latitude: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
}

export interface ReviewTaskDetails {
  record_id: string;
  reconnaissance_system: string;
  entity_type: EntityType;
  key_type: string[];
  key_value: string[];
  matched_entity_ids: string[];
}

export type ReviewAction = 'assign_existing' | 'create_new' | 'reject';

export interface ReviewTaskResolution {
  action: ReviewAction;
  actor: string;
  target_entity_id: string | null;
  rationale: string | null;
}

export interface ReviewTask {
  task_id: string;
  unified_record_id: string;
  status: 'PENDING' | 'RESOLVED' | 'REJECTED' | string;
  task_type: 'IDENTITY_CONFLICT' | string;
  details: ReviewTaskDetails;
  resolution: ReviewTaskResolution | null;
  created_at: string;
  resolved_at: string | null;
}

export interface ReviewDecision {
  action: ReviewAction;
  actor: string;
  rationale?: string;
  targetEntityId?: string;
}

export interface ReviewDecisionResult {
  task_id: string;
  status: string;
  action: ReviewAction;
  entity_uuid: string | null;
}

export interface EntityFilters {
  entityType?: EntityType;
  reconnaissanceSystem?: string;
  identityStatus?: string;
  updatedFrom?: string;
  updatedTo?: string;
  page?: number;
  pageSize?: number;
  boundingBox?: [number, number, number, number];
}

export interface TrackFilters {
  observedFrom?: string;
  observedTo?: string;
  page?: number;
  pageSize?: number;
}

export interface ReviewTaskFilters {
  status?: string;
  entityType?: EntityType;
  reconnaissanceSystem?: string;
  page?: number;
  pageSize?: number;
}
