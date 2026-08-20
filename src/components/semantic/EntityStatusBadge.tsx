import type { IdentityStatus } from '@/lib/platform-types';

const labels: Record<string, string> = {
  IDENTIFIED: '已识别',
  UNKNOWN: '未知',
  IDENTITY_CONFLICT: '待审核',
  AUTO_MERGED: 'AUTO MERGED',
  REVIEW_REQUIRED: 'REVIEW',
  UNMATCHED: 'UNMATCHED',
  REVOKED: 'REVOKED',
  REJECTED: 'REJECTED',
};

export default function EntityStatusBadge({
  status,
}: {
  status: IdentityStatus | string;
}) {
  const tone =
    status === 'IDENTIFIED' || status === 'AUTO_MERGED'
      ? 'semantic-status--green'
      : status === 'IDENTITY_CONFLICT' || status === 'REVIEW_REQUIRED'
        ? 'semantic-status--gold'
        : status === 'REVOKED' || status === 'REJECTED'
          ? 'semantic-status--red'
        : 'semantic-status--cyan';

  return (
    <span className={`semantic-status ${tone}`}>
      {labels[status] || status || '未知'}
    </span>
  );
}
