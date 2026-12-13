export interface NotificationNavPayload {
  userId?: unknown;
  kind?: unknown;
  entityType?: unknown;
  entityId?: unknown;
  sourceId?: unknown;
  targetPath?: unknown;
}

let pendingNotificationTarget: NotificationNavPayload | null = null;

export function setPendingNotificationTarget(payload: NotificationNavPayload | null): void {
  pendingNotificationTarget = payload;
}

export function consumePendingNotificationTarget(): NotificationNavPayload | null {
  const current = pendingNotificationTarget;
  pendingNotificationTarget = null;
  return current;
}

export function resolveNotificationRoute(data: NotificationNavPayload, activeUserId: string | null | undefined): string | null {
  if (typeof data.userId === 'string' && activeUserId && data.userId !== activeUserId) {
    return null;
  }

  const kind = typeof data.kind === 'string' ? data.kind : '';
  const entityType = typeof data.entityType === 'string' ? data.entityType : '';
  const entityId =
    typeof data.entityId === 'string'
      ? data.entityId
      : typeof data.sourceId === 'string'
        ? data.sourceId
        : null;

  if (typeof data.targetPath === 'string' && data.targetPath.startsWith('/')) {
    return data.targetPath;
  }
  if (entityType === 'conversation' && entityId) {
    return `/messages/${entityId}`;
  }
  if (kind === 'follow_request' || kind === 'friend_request') {
    return '/social/connections?tab=requests';
  }
  if ((entityType === 'study_event' || kind === 'study_event') && entityId) {
    return `/events/create?eventId=${entityId}`;
  }
  if (entityType === 'study_event' || kind === 'study_event') {
    return '/events/create';
  }
  if ((entityType === 'group' || kind === 'group_invite') && entityId) {
    return `/groups/${entityId}`;
  }
  if ((entityType === 'comment' || entityType === 'post') && entityId) {
    return `/community/comments/${entityId}`;
  }
  if ((entityType === 'challenge' || kind === 'study_challenge' || kind === 'study_encouragement')) {
    return '/community/engagement';
  }
  if (entityType === 'room' && entityId) {
    return `/rooms/${entityId}`;
  }
  if (entityType === 'room' || kind === 'room_invite') {
    return '/(tabs)/timer?view=rooms';
  }
  if (entityType === 'plan' || kind === 'plan_shared' || kind === 'task_assigned') {
    return '/planner/shared';
  }
  if (entityType === 'profile' && entityId) {
    return `/profile/public?id=${entityId}`;
  }
  if (entityType === 'journal') {
    return '/learn/journal';
  }
  return null;
}
