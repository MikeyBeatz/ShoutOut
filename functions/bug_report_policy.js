// The server creation timestamp bounds legacy reports even when the client's
// clock put expiresAt after the promised deadline. Never extend an earlier one.
export const bugReportRetentionMs = 60 * 86400000;
export const bugReportIdPattern = /^[A-Za-z0-9_-]{1,128}$/;

export function bugReportPath(userId, reportId) {
  if (typeof userId !== 'string' || typeof reportId !== 'string' ||
      !bugReportIdPattern.test(userId) || !bugReportIdPattern.test(reportId)) return null;
  return `bugReports/${userId}/${reportId}/screenshot`;
}

function millis(value) {
  const ms = value instanceof Date ? value.getTime() : typeof value?.toMillis === 'function' ? value.toMillis() : NaN;
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms) : null;
}

export function bugReportExpiryMs(data) {
  const created = millis(data?.createdAt), expiry = millis(data?.expiresAt);
  if (created === null || expiry === null) return null;
  return Math.min(created + bugReportRetentionMs, expiry);
}
