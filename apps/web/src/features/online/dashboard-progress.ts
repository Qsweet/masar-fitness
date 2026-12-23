interface Session {
  readonly key: string;
}
interface Activity {
  readonly activityKey: string;
  readonly completedAt: Date | null;
}

/** Ignore retired sessions and duplicate events when a program is edited. */
export function countCompletedSessions(
  sessions: readonly Session[],
  activity: readonly Activity[],
) {
  const keys = new Set(sessions.map((session) => session.key));
  const completed = new Set<string>();
  for (const row of activity) {
    if (row.completedAt !== null && keys.has(row.activityKey)) completed.add(row.activityKey);
  }
  return completed.size;
}
