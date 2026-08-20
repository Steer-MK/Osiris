# OSIRIS Frontend Decoupling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the frontend into focused situation, review, map, and API modules while preserving all current UI, props, requests, timing, and defect behavior.

**Architecture:** Introduce feature-owned contracts, pure models, and hooks behind compatibility re-exports. Keep `SituationDashboard`, `ReviewQueuePanel`, and `OsirisMap` as stable composition adapters while moving implementation details into modules with one responsibility.

**Tech Stack:** React 19, Next.js 16, TypeScript 5, MapLibre GL, PMTiles, Vitest, Testing Library.

---

## Target File Map

```text
src/features/situation/model/contracts.ts
src/features/situation/model/workspace-state.ts
src/features/situation/hooks/use-entity-polling.ts
src/features/situation/hooks/use-entity-track.ts
src/features/situation/map/style.ts
src/features/situation/map/layers.ts
src/features/situation/map/popup-element.ts
src/features/situation/map/use-map-runtime.ts
src/features/review/model/review-model.ts
src/features/review/hooks/use-review-queue.ts
src/features/review/components/ReviewTaskCard.tsx
src/lib/platform-api/client.ts
src/lib/platform-api/entities.ts
src/lib/platform-api/review.ts
src/lib/platform-api/types.ts
```

Original modules remain as compatibility entry points.

### Task 1: Move Shared Map Contracts Out of `OsirisMap`

**Files:**
- Create: `src/features/situation/model/contracts.ts`
- Modify: `src/components/OsirisMap.tsx`
- Modify: `src/components/situation/SituationDashboard.tsx`
- Modify: `src/components/situation/RuntimeStatusBar.tsx`
- Modify: `src/components/situation/SituationMapControls.tsx`
- Modify: `src/components/semantic/MapResourceStatus.tsx`
- Test: `tests/frontend/components/osiris-map.test.tsx`

- [ ] **Step 1: Add an import-compatibility test**

```ts
import { describe, expect, it } from 'vitest';
import type {
  MapRuntimeStatus,
  OfflineMapMode,
  OsirisMapProps,
} from '@/components/OsirisMap';
import type {
  MapRuntimeStatus as FeatureMapRuntimeStatus,
  OfflineMapMode as FeatureOfflineMapMode,
  OsirisMapProps as FeatureOsirisMapProps,
} from '@/features/situation/model/contracts';

describe('map contract compatibility', () => {
  it('keeps old and feature contract types assignable', () => {
    const mode: OfflineMapMode = 'flat';
    const featureMode: FeatureOfflineMapMode = mode;
    const status = null as MapRuntimeStatus | FeatureMapRuntimeStatus | null;
    const props = null as OsirisMapProps | FeatureOsirisMapProps | null;
    expect([featureMode, status, props]).toEqual(['flat', null, null]);
  });
});
```

- [ ] **Step 2: Run the test and verify failure**

Run:

```powershell
npm test -- tests/frontend/components/osiris-map.test.tsx
```

Expected: FAIL because `@/features/situation/model/contracts` does not exist.

- [ ] **Step 3: Create `contracts.ts`**

Move the exact exported type definitions currently at the top of `OsirisMap.tsx`:

```ts
import type {
  EntityMapFeature,
  SituationMapFeatureCollection,
  TrackPointFeature,
} from '@/lib/semantic-map';

export type OfflineMapMode = 'flat' | 'terrain';

export interface MapRuntimeStatus {
  mode: OfflineMapMode;
  packageId: string | null;
  version: string | null;
  errorCode: string | null;
}

export interface MapLocateRequest {
  requestId: string | number;
  longitude: number;
  latitude: number;
  zoom?: number;
}

export interface MapPopupRequest {
  requestId: string | number;
  entityId: string;
}

export interface MapViewState {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
}

export interface MapMouseCoordinates {
  longitude: number;
  latitude: number;
}

export interface OsirisMapProps {
  entityData: { type: 'FeatureCollection'; features: EntityMapFeature[] };
  trackData: SituationMapFeatureCollection;
  selectedEntityId: string | null;
  mapMode?: OfflineMapMode;
  locateRequest?: MapLocateRequest | null;
  popupRequest?: MapPopupRequest | null;
  resetRequest?: number;
  onEntitySelect?: (entityId: string) => void;
  onOpenEntityDetails?: (entityId: string) => void;
  onOpenEntityTrack?: (entityId: string) => void;
  onTrackPointSelect?: (point: TrackPointFeature['properties']) => void;
  onMouseCoordinates?: (coordinates: MapMouseCoordinates | null) => void;
  onViewStateChange?: (viewState: MapViewState) => void;
  onResourceStatusChange?: (status: MapRuntimeStatus) => void;
}
```

Re-export all types from `OsirisMap.tsx` and update consumers to import from the feature contract module.

- [ ] **Step 4: Run tests and type checking**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/components/osiris-map.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/features/situation/model/contracts.ts src/components
git commit -m "refactor: extract shared map contracts"
```

### Task 2: Split the Platform API Client

**Files:**
- Create: `src/lib/platform-api/client.ts`
- Create: `src/lib/platform-api/entities.ts`
- Create: `src/lib/platform-api/review.ts`
- Create: `src/lib/platform-api/types.ts`
- Modify: `src/lib/platform-api.ts`
- Test: `tests/frontend/lib/platform-api.test.ts`

- [ ] **Step 1: Update tests to import both old and new paths**

Add assertions that `PlatformApiError`, `listEntities`, `getEntityTrack`,
`listReviewTasks`, and `resolveReviewTask` are exported from both paths.

- [ ] **Step 2: Run and verify failure**

Run:

```powershell
npm test -- tests/frontend/lib/platform-api.test.ts
```

Expected: FAIL because the directory modules do not exist.

- [ ] **Step 3: Extract without changing request code**

`client.ts` owns:

```ts
const API_PREFIX = '/platform-api';

export class PlatformApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: unknown;
  constructor(code: string, message: string, status: number, details: unknown = undefined) {
    super(message);
    this.name = 'PlatformApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function buildQuery(
  entries: Array<[string, string | number | undefined]>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of entries) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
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
```

Move entity functions to `entities.ts`, review functions to `review.ts`, and type re-exports to `types.ts`. Make `src/lib/platform-api.ts` only re-export these modules.

- [ ] **Step 4: Run tests**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/lib/platform-api.test.ts
```

Expected: PASS with unchanged URLs and payloads.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/platform-api src/lib/platform-api.ts tests/frontend/lib/platform-api.test.ts
git commit -m "refactor: split frontend platform API client"
```

### Task 3: Extract Review View Model

**Files:**
- Create: `src/features/review/model/review-model.ts`
- Modify: `src/components/semantic/ReviewQueuePanel.tsx`
- Test: `tests/frontend/components/review-queue-panel.test.tsx`

- [ ] **Step 1: Add direct model imports to the existing tests**

Import and test `reviewActions`, `validateReviewDecision`,
`formatReviewTaskConflict`, `emptyReviewDraft`, `sortProcessedReviewTasks`,
`reviewFieldLabel`, `reviewStatusLabel`, `reviewSourceLabel`, and
`formatReviewTimestamp`.

- [ ] **Step 2: Run and verify failure**

Run:

```powershell
npm test -- tests/frontend/components/review-queue-panel.test.tsx
```

Expected: FAIL because `review-model.ts` does not exist.

- [ ] **Step 3: Move pure review logic**

Move the existing constants and functions without changing their strings or fallback behavior. Export:

```ts
export interface ReviewDraft {
  rationale: string;
  targetEntityId: string;
}

export function emptyReviewDraft(): ReviewDraft {
  return { rationale: '', targetEntityId: '' };
}

export function sortProcessedReviewTasks(tasks: ReviewTask[]): ReviewTask[] {
  return [...tasks].sort((left, right) =>
    (right.resolved_at || right.created_at).localeCompare(
      left.resolved_at || left.created_at,
    ),
  );
}
```

Keep `ReviewQueuePanel.tsx` re-exporting `reviewActions`,
`validateReviewDecision`, and `formatReviewTaskConflict` for compatibility.

- [ ] **Step 4: Run tests**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/components/review-queue-panel.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/features/review/model/review-model.ts src/components/semantic/ReviewQueuePanel.tsx tests/frontend/components/review-queue-panel.test.tsx
git commit -m "refactor: extract review view model"
```

### Task 4: Extract Review Queue State and Task Card

**Files:**
- Create: `src/features/review/hooks/use-review-queue.ts`
- Create: `src/features/review/components/ReviewTaskCard.tsx`
- Modify: `src/components/semantic/ReviewQueuePanel.tsx`
- Test: `tests/frontend/components/review-queue-panel.test.tsx`

- [ ] **Step 1: Add hook-level characterization tests**

Render a small harness around `useReviewQueue` and assert the existing:

- initial zero-delay load;
- three parallel list calls;
- processed task concatenation before sorting;
- single global `loading` and `busyId`;
- validation errors;
- decision payload;
- draft removal;
- reload and `onResolved` order;
- current concurrent completion behavior.

- [ ] **Step 2: Run and verify failure**

Run:

```powershell
npm test -- tests/frontend/components/review-queue-panel.test.tsx
```

Expected: FAIL because `useReviewQueue` does not exist.

- [ ] **Step 3: Extract the hook**

The hook signature is:

```ts
export function useReviewQueue({
  actor,
  onResolved,
}: {
  actor: string;
  onResolved?: () => void;
}) {
  return {
    pendingTasks,
    processedTasks: groupedProcessedTasks,
    tab,
    setTab,
    drafts,
    updateDraft,
    loading,
    error,
    busyId,
    load,
    decide,
  };
}
```

Move the existing state and callbacks unchanged. Do not add request IDs,
unmount guards, per-task busy sets, or latest-request-wins logic.

- [ ] **Step 4: Extract `ReviewTaskCard`**

Pass all data and callbacks as props. Move the current `<article>` subtree
without changing class names, labels, buttons, disabled conditions, or markup order.

- [ ] **Step 5: Run tests and commit**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/components/review-queue-panel.test.tsx
git add src/features/review src/components/semantic/ReviewQueuePanel.tsx
git commit -m "refactor: split review queue state and presentation"
```

Expected: tests pass and the component retains its default export.

### Task 5: Extract Situation Polling and Track Hooks

**Files:**
- Create: `src/features/situation/hooks/use-entity-polling.ts`
- Create: `src/features/situation/hooks/use-entity-track.ts`
- Modify: `src/components/situation/SituationDashboard.tsx`
- Test: `tests/frontend/components/situation-dashboard.test.tsx`

- [ ] **Step 1: Add hook harness tests**

For `useEntityPolling`, assert:

```ts
expect(listEntities).toHaveBeenCalledWith({ pageSize: 500 });
```

and preserve last successful entities after an error.

For `useEntityTrack`, use deferred Promises and assert the current stale-response
result after selection changes. This test intentionally preserves the known defect.

- [ ] **Step 2: Run and verify failure**

Run:

```powershell
npm test -- tests/frontend/components/situation-dashboard.test.tsx
```

Expected: FAIL because the hooks do not exist.

- [ ] **Step 3: Extract `useEntityPolling`**

Return:

```ts
{
  entities,
  loading: entitiesLoading,
  error: entityError,
  lastUpdatedAt,
  refresh: refreshEntities,
}
```

Move the existing request counter, mounted ref, initial timeout, 10-second interval,
error text, and last-success retention unchanged.

- [ ] **Step 4: Extract `useEntityTrack`**

Inputs:

```ts
{
  selectedEntityId: string | null;
  range: TrackRange;
}
```

Return `points`, `loading`, `error`, `selectedPointId`, `setSelectedPointId`,
`clear`, and `load`. Preserve the current closure comparison and request-counter
behavior exactly.

- [ ] **Step 5: Run tests and commit**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/components/situation-dashboard.test.tsx
git add src/features/situation/hooks src/components/situation/SituationDashboard.tsx
git commit -m "refactor: extract situation data hooks"
```

Expected: PASS.

### Task 6: Extract Situation Workspace State

**Files:**
- Create: `src/features/situation/model/workspace-state.ts`
- Modify: `src/components/situation/situation-state.ts`
- Modify: `src/components/situation/SituationDashboard.tsx`
- Test: `tests/frontend/components/situation-dashboard.test.tsx`

- [ ] **Step 1: Add compatibility imports**

Test every existing exported state helper through both:

- `@/components/situation/situation-state`
- `@/features/situation/model/workspace-state`

- [ ] **Step 2: Run and verify failure**

Expected: missing feature module.

- [ ] **Step 3: Move the state module unchanged**

Move all current types and functions to `workspace-state.ts`.
Make `situation-state.ts`:

```ts
export * from '@/features/situation/model/workspace-state';
```

Move Dashboard-only selection-clearing actions into named callbacks without
changing which fields they clear or leave unchanged.

- [ ] **Step 4: Run tests and commit**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/components/situation-dashboard.test.tsx
git add src/features/situation/model/workspace-state.ts src/components/situation
git commit -m "refactor: extract situation workspace state"
```

Expected: PASS.

### Task 7: Extract Map Pure Modules

**Files:**
- Create: `src/features/situation/map/style.ts`
- Create: `src/features/situation/map/layers.ts`
- Create: `src/features/situation/map/popup-element.ts`
- Modify: `src/components/OsirisMap.tsx`
- Test: `tests/frontend/components/osiris-map.test.tsx`

- [ ] **Step 1: Add direct tests for extracted functions**

Test:

- `isLocalStyle`;
- `mapStatus`;
- `selectedFeature`;
- `updateGeoJsonSource`;
- `createSituationLayers`;
- `popupElement`.

Use the current exact layer IDs, paint/layout objects, popup classes, button labels,
and callback ordering as expected values.

- [ ] **Step 2: Run and verify failure**

Expected: missing map modules.

- [ ] **Step 3: Move style helpers**

`style.ts` exports `OFFLINE_BACKGROUND_STYLE`, `INITIAL_CENTER`, `INITIAL_ZOOM`,
`isLocalStyle`, and `mapStatus` with unchanged bodies.

- [ ] **Step 4: Move source and layer helpers**

`layers.ts` exports `EMPTY_FEATURE_COLLECTION`, `selectedFeature`,
`updateGeoJsonSource`, and `createSituationLayers`. Copy every current source,
layer ID, filter, paint, and layout value unchanged.

- [ ] **Step 5: Move popup DOM creation**

`popup-element.ts` exports `popupElement`. Copy the current DOM construction,
class names, labels, append order, and listeners unchanged.

- [ ] **Step 6: Run tests and commit**

Run:

```powershell
npm run typecheck
npm test -- tests/frontend/components/osiris-map.test.tsx
git add src/features/situation/map src/components/OsirisMap.tsx
git commit -m "refactor: extract map style layers and popup"
```

Expected: PASS.

### Task 8: Extract the Map Runtime Hook

**Files:**
- Create: `src/features/situation/map/use-map-runtime.ts`
- Modify: `src/components/OsirisMap.tsx`
- Test: `tests/frontend/components/osiris-map.test.tsx`

- [ ] **Step 1: Add a hook harness around the current map tests**

Assert the same initialization, event binding, source updates, popup,
mouse coordinates, view state, locate, reset, mode switch, status reporting,
and unmount behavior already characterized.

- [ ] **Step 2: Run and verify failure**

Expected: missing `useMapRuntime`.

- [ ] **Step 3: Extract runtime ownership**

The hook input is `OsirisMapProps`; it returns:

```ts
{
  containerRef,
  popupOpen,
  mapRuntimeStatus,
}
```

Move all refs, state, callbacks, and effects from `OsirisMap` into the hook without:

- changing dependency arrays;
- changing `remove()` calls;
- adding cancellation to terrain mode;
- adding request de-duplication;
- changing event registration order.

`OsirisMap` must render only the existing map container and
`MapResourceStatus` using the hook result.

- [ ] **Step 4: Run the complete frontend gate**

Run:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Expected: all commands pass.

- [ ] **Step 5: Commit**

```powershell
git add src/features/situation/map/use-map-runtime.ts src/components/OsirisMap.tsx
git commit -m "refactor: isolate MapLibre runtime"
```

### Task 9: Verify Frontend Compatibility

**Files:**
- Verify: `src/components/OsirisMap.tsx`
- Verify: `src/components/semantic/ReviewQueuePanel.tsx`
- Verify: `src/components/situation/situation-state.ts`
- Verify: `src/lib/platform-api.ts`

- [ ] **Step 1: Add static compatibility imports**

Create a test that imports every pre-refactor public export from the original paths.

- [ ] **Step 2: Run all frontend checks**

Run:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
git diff --check
```

Expected: all commands pass and no characterization assertion changes.

- [ ] **Step 3: Commit**

```powershell
git add tests/frontend
git commit -m "test: verify frontend compatibility exports"
```

