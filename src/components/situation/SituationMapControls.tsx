'use client';

import { Expand, Mountain, RotateCcw, Square } from 'lucide-react';

import type { OfflineMapMode } from '@/components/OsirisMap';

interface Props {
  mapMode: OfflineMapMode;
  onMapModeChange: (mode: OfflineMapMode) => void;
  onReset: () => void;
  onFullscreen: () => void;
}

export default function SituationMapControls(props: Props) {
  return (
    <div className="situation-map-controls" aria-label="地图控制">
      <div className="situation-map-controls__modes">
        <button
          type="button"
          aria-pressed={props.mapMode === 'flat'}
          className={props.mapMode === 'flat' ? 'is-active' : ''}
          onClick={() => props.onMapModeChange('flat')}
          title="平面地图"
        >
          <Square size={14} aria-hidden="true" />
          <span>平面地图</span>
        </button>
        <button
          type="button"
          aria-pressed={props.mapMode === 'terrain'}
          className={props.mapMode === 'terrain' ? 'is-active' : ''}
          onClick={() => props.onMapModeChange('terrain')}
          title="三维地图"
        >
          <Mountain size={14} aria-hidden="true" />
          <span>三维地图</span>
        </button>
      </div>
      <button
        type="button"
        onClick={props.onReset}
        title="复位地图"
        aria-label="复位地图"
      >
        <RotateCcw size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={props.onFullscreen}
        title="全屏"
        aria-label="全屏"
      >
        <Expand size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
