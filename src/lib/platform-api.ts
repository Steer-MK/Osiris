import type {
  EntityFilters,
  Page,
  ReviewDecision,
  ReviewDecisionResult,
  ReviewTask,
  ReviewTaskFilters,
  SituationEntity,
  TrackFilters,
  TrackPoint,
} from '@/lib/platform-types';

const API_PREFIX = '/platform-api';

export class PlatformApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;

  constructor(
    code: string,
    message: string,
    status: number,
    details: unknown = undefined,
  ) {
    super(message);
    this.name = 'PlatformApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function buildQuery(
  entries: Array<[string, string | number | undefined]>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_PREFIX}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = body?.error;
    throw new PlatformApiError(
      error?.code || 'PLATFORM_API_ERROR',
      error?.message || `Platform API request failed (${response.status})`,
      response.status,
      error?.details,
    );
  }
  return body as T;
}

export function listEntities(
  filters: EntityFilters = {},
): Promise<Page<SituationEntity>> {
  const [minLon, minLat, maxLon, maxLat] = filters.boundingBox || [];
  const query = buildQuery([
    ['entity_type', filters.entityType],
    ['reconnaissance_system', filters.reconnaissanceSystem],
    ['identity_status', filters.identityStatus],
    ['updated_from', filters.updatedFrom],
    ['updated_to', filters.updatedTo],
    ['page', filters.page],
    ['page_size', filters.pageSize],
    ['min_lon', minLon],
    ['min_lat', minLat],
    ['max_lon', maxLon],
    ['max_lat', maxLat],
  ]);
  return request<Page<SituationEntity>>(`/entities${query}`);
}

export function getEntity(entityId: string): Promise<SituationEntity> {
  return request<SituationEntity>(`/entities/${encodeURIComponent(entityId)}`);
}

export function getEntityTrack(
  entityId: string,
  filters: TrackFilters = {},
): Promise<Page<TrackPoint>> {
  const query = buildQuery([
    ['observed_from', filters.observedFrom],
    ['observed_to', filters.observedTo],
    ['page', filters.page],
    ['page_size', filters.pageSize],
  ]);
  return request<Page<TrackPoint>>(
    `/entities/${encodeURIComponent(entityId)}/track${query}`,
  );
}

export function listReviewTasks(
  filters: ReviewTaskFilters = {},
): Promise<Page<ReviewTask>> {
  const query = buildQuery([
    ['status', filters.status],
    ['entity_type', filters.entityType],
    ['reconnaissance_system', filters.reconnaissanceSystem],
    ['page', filters.page],
    ['page_size', filters.pageSize],
  ]);
  return request<Page<ReviewTask>>(`/review/tasks${query}`);
}

export function resolveReviewTask(
  taskId: string,
  decision: ReviewDecision,
): Promise<ReviewDecisionResult> {
  return request<ReviewDecisionResult>(
    `/review/tasks/${encodeURIComponent(taskId)}/resolve`,
    {
      method: 'POST',
      body: JSON.stringify({
        task_id: taskId,
        action: decision.action,
        actor: decision.actor,
        ...(decision.rationale ? { rationale: decision.rationale } : {}),
        ...(decision.targetEntityId
          ? { target_entity_id: decision.targetEntityId }
          : {}),
      }),
    },
  );
}
