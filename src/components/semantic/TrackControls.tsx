'use client';

import type { ChangeEvent } from 'react';

import { formatTimestamp } from '@/lib/entity-presentation';
import type { TrackPoint } from '@/lib/platform-types';

export interface TrackRange {
  from: string;
  to: string;
}

interface Props {
  range: TrackRange;
  points: TrackPoint[];
  selectedPointId: string | null;
  loading: boolean;
  error: string | null;
  onRangeChange: (range: TrackRange) => void;
  onLoad: () => void;
  onPointSelect: (pointId: string) => void;
}

export function dateTimeLocalToIso(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}

function isoToDateTimeLocal(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds(),
  )}`;
}

export function isValidTrackRange(range: TrackRange): boolean {
  if (!range.from || !range.to) return true;
  const from = new Date(range.from).getTime();
  const to = new Date(range.to).getTime();
  return Number.isFinite(from) && Number.isFinite(to) && from < to;
}

function rangeError(range: TrackRange): string | null {
  if (!range.from || !range.to) return null;
  if (!isValidTrackRange(range)) return '结束时间必须晚于开始时间';
  return null;
}

export default function TrackControls({
  range,
  points,
  selectedPointId,
  loading,
  error,
  onRangeChange,
  onLoad,
  onPointSelect,
}: Props) {
  const validationError = rangeError(range);
  const selectedPoint =
    points.find((point) => point.track_point_id === selectedPointId) || null;

  const handleRangeChange =
    (key: keyof TrackRange) => (event: ChangeEvent<HTMLInputElement>) => {
      onRangeChange({
        ...range,
        [key]: dateTimeLocalToIso(event.target.value),
      });
    };

  return (
    <section className="semantic-section semantic-track" aria-label="历史轨迹">
      <div className="semantic-section__heading">历史轨迹</div>

      <div className="semantic-attribute-grid">
        <label className="semantic-attribute">
          <span>开始时间</span>
          <input
            type="datetime-local"
            step="1"
            value={isoToDateTimeLocal(range.from)}
            onChange={handleRangeChange('from')}
          />
        </label>
        <label className="semantic-attribute">
          <span>结束时间</span>
          <input
            type="datetime-local"
            step="1"
            value={isoToDateTimeLocal(range.to)}
            onChange={handleRangeChange('to')}
          />
        </label>
      </div>

      {validationError && (
        <div className="semantic-error">{validationError}</div>
      )}
      {error && <div className="semantic-error">{error}</div>}

      <button
        className="semantic-track__load"
        type="button"
        disabled={loading || Boolean(validationError)}
        onClick={onLoad}
      >
        {loading ? '加载轨迹中…' : '加载轨迹'}
      </button>

      {points.length === 0 ? (
        <div className="semantic-empty">暂无轨迹点</div>
      ) : (
        <div className="semantic-list">
          {points.map((point) => (
            <button
              className={`semantic-row semantic-track__point ${
                selectedPointId === point.track_point_id
                  ? 'semantic-track__point--selected'
                  : ''
              }`}
              type="button"
              key={point.track_point_id}
              onClick={() => onPointSelect(point.track_point_id)}
            >
              <span className="semantic-row__main">
                <strong>{formatTimestamp(point.observed_at)}</strong>
                <span>
                  {point.latitude.toFixed(6)}, {point.longitude.toFixed(6)}
                </span>
              </span>
              <span className="semantic-row__meta">
                <span>记录：{point.unified_record_id}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {selectedPoint && (
        <div className="semantic-evidence semantic-track__selected">
          <span>已选轨迹点</span>
          <strong>
            {formatTimestamp(selectedPoint.observed_at)} ·{' '}
            {selectedPoint.latitude.toFixed(6)},{' '}
            {selectedPoint.longitude.toFixed(6)} · 记录：
            {selectedPoint.unified_record_id}
          </strong>
        </div>
      )}
    </section>
  );
}
