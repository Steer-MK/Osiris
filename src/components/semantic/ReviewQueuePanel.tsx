'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, FilePlus2, RefreshCw, X } from 'lucide-react';

import {
  listReviewTasks,
  PlatformApiError,
  resolveReviewTask,
} from '@/lib/platform-api';
import type {
  ReviewAction,
  ReviewDecision,
  ReviewTask,
} from '@/lib/platform-types';

interface Props {
  actor?: string;
  onResolved?: () => void;
}

interface ReviewDraft {
  rationale: string;
  targetEntityId: string;
}

export const reviewActions: Array<{
  action: ReviewAction;
  label: string;
  icon: typeof Check;
}> = [
  { action: 'assign_existing', label: '分配已有实体', icon: Check },
  { action: 'create_new', label: '创建新实体', icon: FilePlus2 },
  { action: 'reject', label: '驳回任务', icon: X },
];

export function validateReviewDecision(
  decision: Pick<ReviewDecision, 'action' | 'rationale' | 'targetEntityId'>,
): string | null {
  if (!decision.rationale?.trim()) return '请填写审核理由';
  if (decision.action === 'assign_existing' && !decision.targetEntityId?.trim()) {
    return '分配已有实体时必须填写目标实体 ID';
  }
  return null;
}

export function formatReviewTaskConflict(task: ReviewTask): {
  conflicts: Array<{ key: string; value: string }>;
  matchedEntityIds: string[];
} {
  const { key_type: keys, key_value: values } = task.details;
  return {
    conflicts: keys.map((key, index) => ({
      key,
      value: values[index] || '未提供',
    })),
    matchedEntityIds: task.details.matched_entity_ids,
  };
}

const FIELD_LABELS: Record<string, string> = {
  imo: 'IMO',
  mmsi: 'MMSI',
  tail_number: '机舷号',
  batch_number: '批号',
  callsign: '呼号',
  english_name: '英文名称',
  target_name: '目标名称',
  registration_number: '注册号',
  identification_number: '正向识别号',
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: '待审核',
  RESOLVED: '已处理',
  REJECTED: '已驳回',
};

const ENTITY_TYPE_LABELS: Record<string, string> = {
  aircraft: '飞机',
  vessel: '舰船',
};

function fieldLabel(key: string): string {
  return FIELD_LABELS[key] || key;
}

function taskStatusLabel(status: string): string {
  return STATUS_LABELS[status] || status;
}

function taskSourceLabel(task: ReviewTask): string {
  const { details } = task;
  return [
    details.reconnaissance_system || '未标注侦查系统',
    ENTITY_TYPE_LABELS[details.entity_type] || details.entity_type,
  ].join(' · ');
}

function formatTimestamp(value: string | null): string {
  if (!value) return '未标注时间';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('zh-CN', { hour12: false });
}

function emptyDraft(): ReviewDraft {
  return { rationale: '', targetEntityId: '' };
}

export default function ReviewQueuePanel({
  actor = 'analyst-local',
  onResolved,
}: Props) {
  const [pendingTasks, setPendingTasks] = useState<ReviewTask[]>([]);
  const [processedTasks, setProcessedTasks] = useState<ReviewTask[]>([]);
  const [tab, setTab] = useState<'pending' | 'processed'>('pending');
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pending, resolved, rejected] = await Promise.all([
        listReviewTasks({ status: 'PENDING', pageSize: 100 }),
        listReviewTasks({ status: 'RESOLVED', pageSize: 100 }),
        listReviewTasks({ status: 'REJECTED', pageSize: 100 }),
      ]);
      setPendingTasks(pending.items);
      setProcessedTasks([...resolved.items, ...rejected.items]);
    } catch (reason: unknown) {
      setError(
        reason instanceof PlatformApiError
          ? reason.message
          : '审核队列暂时不可用',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const pendingCount = pendingTasks.length;
  const processedCount = processedTasks.length;

  const updateDraft = useCallback(
    (taskId: string, patch: Partial<ReviewDraft>) => {
      setDrafts((current) => ({
        ...current,
        [taskId]: { ...(current[taskId] || emptyDraft()), ...patch },
      }));
    },
    [],
  );

  const decide = async (task: ReviewTask, action: ReviewAction) => {
    const draft = drafts[task.task_id] || emptyDraft();
    const validationError = validateReviewDecision({
      action,
      rationale: draft.rationale,
      targetEntityId: draft.targetEntityId,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const decision: ReviewDecision = {
      action,
      actor,
      rationale: draft.rationale.trim(),
      ...(action === 'assign_existing'
        ? { targetEntityId: draft.targetEntityId.trim() }
        : {}),
    };

    setBusyId(task.task_id);
    setError(null);
    try {
      await resolveReviewTask(task.task_id, decision);
      setDrafts((current) => {
        const next = { ...current };
        delete next[task.task_id];
        return next;
      });
      await load();
      onResolved?.();
    } catch (reason: unknown) {
      setError(
        reason instanceof PlatformApiError ? reason.message : '提交审核决定失败',
      );
    } finally {
      setBusyId(null);
    }
  };

  const groupedProcessedTasks = useMemo(
    () =>
      [...processedTasks].sort((left, right) =>
        (right.resolved_at || right.created_at).localeCompare(
          left.resolved_at || left.created_at,
        ),
      ),
    [processedTasks],
  );

  const tasks = tab === 'pending' ? pendingTasks : groupedProcessedTasks;

  return (
    <section className="semantic-review" aria-label="身份冲突审核队列">
      <div className="semantic-panel-heading">
        <div>
          <div className="semantic-kicker">身份一致性</div>
          <h1>
            审核队列 <span>{pendingCount}</span>
          </h1>
        </div>
        <button
          className="semantic-icon-button"
          type="button"
          onClick={() => void load()}
          disabled={loading}
          title="刷新审核队列"
          aria-label="刷新审核队列"
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="semantic-review__tabs" role="tablist" aria-label="审核任务状态">
        <button
          className={tab === 'pending' ? 'semantic-review__tab semantic-review__tab--active' : 'semantic-review__tab'}
          type="button"
          role="tab"
          aria-selected={tab === 'pending'}
          onClick={() => setTab('pending')}
        >
          待审核 <span>{pendingCount}</span>
        </button>
        <button
          className={tab === 'processed' ? 'semantic-review__tab semantic-review__tab--active' : 'semantic-review__tab'}
          type="button"
          role="tab"
          aria-selected={tab === 'processed'}
          onClick={() => setTab('processed')}
        >
          已处理 <span>{processedCount}</span>
        </button>
      </div>

      {error && <div className="semantic-error">{error}</div>}
      {loading && <div className="semantic-loading">正在加载审核任务</div>}

      <div className="semantic-review__list">
        {tasks.map((task) => {
          const draft = drafts[task.task_id] || emptyDraft();
          const { conflicts, matchedEntityIds } = formatReviewTaskConflict(task);
          const isPending = task.status === 'PENDING';

          return (
            <article className="semantic-review-card" key={task.task_id}>
              <div className="semantic-review-card__top">
                <div>
                  <strong>{task.task_id}</strong>
                  <small>{taskSourceLabel(task)}</small>
                </div>
                <span className="semantic-score">
                  {taskStatusLabel(task.status)}
                </span>
              </div>

              <div className="semantic-review-card__match">
                <span>记录号</span>
                <strong>{task.details.record_id || task.unified_record_id}</strong>
                <span className="semantic-review-card__version">
                  {formatTimestamp(task.created_at)}
                </span>
              </div>

              <div className="semantic-review-card__section">
                <span className="semantic-review-card__label">冲突属性</span>
                <div className="semantic-features">
                  {conflicts.length === 0 ? (
                    <span>未提供冲突属性</span>
                  ) : (
                    conflicts.map(({ key, value }) => (
                      <span key={`${key}-${value}`}>
                        {fieldLabel(key)}：{value}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="semantic-review-card__section">
                <span className="semantic-review-card__label">匹配实体 ID</span>
                <div className="semantic-features">
                  {matchedEntityIds.length === 0 ? (
                    <span>暂无候选实体</span>
                  ) : (
                    matchedEntityIds.map((entityId) => (
                      <span key={entityId}>{entityId}</span>
                    ))
                  )}
                </div>
              </div>

              {!isPending && task.resolution && (
                <div className="semantic-review-card__resolution">
                  <span>
                    处理动作：{task.resolution.action} · 操作人：
                    {task.resolution.actor}
                  </span>
                  {task.resolution.target_entity_id && (
                    <span>目标实体：{task.resolution.target_entity_id}</span>
                  )}
                  {task.resolution.rationale && (
                    <span>理由：{task.resolution.rationale}</span>
                  )}
                </div>
              )}

              {isPending && (
                <>
                  <label className="semantic-reassign">
                    <span>目标实体 ID（分配已有实体时填写）</span>
                    <input
                      value={draft.targetEntityId}
                      onChange={(event) =>
                        updateDraft(task.task_id, {
                          targetEntityId: event.target.value,
                        })
                      }
                      placeholder="输入实体 UUID"
                      aria-label={`目标实体 ID ${task.task_id}`}
                    />
                  </label>
                  <label className="semantic-reassign">
                    <span>审核理由</span>
                    <textarea
                      value={draft.rationale}
                      onChange={(event) =>
                        updateDraft(task.task_id, {
                          rationale: event.target.value,
                        })
                      }
                      placeholder="说明本次身份判断的依据"
                      aria-label={`审核理由 ${task.task_id}`}
                      rows={2}
                    />
                  </label>
                  <div className="semantic-review-card__actions">
                    {reviewActions.map(({ action, label, icon: Icon }) => (
                      <button
                        key={action}
                        type="button"
                        title={label}
                        aria-label={`${label} ${task.task_id}`}
                        disabled={busyId === task.task_id}
                        onClick={() => void decide(task, action)}
                      >
                        <Icon size={13} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </article>
          );
        })}
        {!loading && tasks.length === 0 && (
          <div className="semantic-empty">
            {tab === 'pending' ? '当前没有待审核任务' : '暂无已处理任务'}
          </div>
        )}
      </div>
    </section>
  );
}
