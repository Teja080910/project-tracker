import type { Notification } from '@/lib/types';

export interface NotificationGroup {
  key: string;
  link: string | null;
  title: string;
  items: Notification[];
  latest: Notification;
  count: number;
  unreadCount: number;
  allRead: boolean;
  allReviewed: boolean;
  priority: Notification['priority'];
  actors: NonNullable<Notification['actor']>[];
  project: Notification['project'];
  created_at: string;
}

const PRIORITY_RANK: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function timestamp(value?: string | null): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function groupKey(notification: Notification): string {
  return notification.link
    ? `link:${notification.link}`
    : `notification:${notification.id}`;
}

function groupTitle(latest: Notification, count: number): string {
  if (count <= 1) return latest.title;
  const taskContext = latest.title.match(/#\d+\s*·\s*.+$/);
  if (taskContext) return `Updates on ${taskContext[0]}`;
  const taskNumber = latest.title.match(/#\d+/);
  if (taskNumber) return `Updates on ${taskNumber[0]}`;
  return `${count} updates`;
}

/**
 * Group notifications that point at the same task/project link into one
 * conversation card, preserving the newest notification first.
 */
export function groupNotifications(notifications: Notification[]): NotificationGroup[] {
  const sorted = [...notifications].sort(
    (a, b) => timestamp(b.created_at) - timestamp(a.created_at)
  );
  const grouped = new Map<string, Notification[]>();
  for (const notification of sorted) {
    const key = groupKey(notification);
    const list = grouped.get(key);
    if (list) list.push(notification);
    else grouped.set(key, [notification]);
  }

  return [...grouped.entries()].map(([key, items]) => {
    const latest = items[0]!;
    const actorsById = new Map<string, NonNullable<Notification['actor']>>();
    let priority = latest.priority;
    for (const item of items) {
      if (item.actor && !actorsById.has(item.actor.id)) {
        actorsById.set(item.actor.id, item.actor);
      }
      if (
        item.priority &&
        (!priority ||
          (PRIORITY_RANK[item.priority] ?? 0) > (PRIORITY_RANK[priority] ?? 0))
      ) {
        priority = item.priority;
      }
    }
    const unreadCount = items.filter((item) => !item.read).length;
    return {
      key,
      link: latest.link,
      title: groupTitle(latest, items.length),
      items,
      latest,
      count: items.length,
      unreadCount,
      allRead: unreadCount === 0,
      allReviewed: items.every((item) => item.reviewed),
      priority,
      actors: [...actorsById.values()],
      project: latest.project ?? items.find((item) => item.project)?.project ?? null,
      created_at: latest.created_at,
    };
  });
}
