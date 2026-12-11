import type { Permission, RoleName } from "./rbac";

export interface CachedUser {
  id: number;
  hrmId?: string | null;
  username: string;
  fullName: string;
  role: RoleName;
  position?: string | null;
  avatar?: string | null;
  dataSource?: string;
  department?: { id: number; code: string; name: string } | null;
  permissions?: Permission[];
}

interface SessionSnapshot {
  user: CachedUser;
  taskCounts: Record<string, number>;
  fetchedAt: number;
  countsFetchedAt: number;
}

let snapshot: SessionSnapshot | null = null;
let inflightSession: Promise<SessionSnapshot> | null = null;
let inflightCounts: Promise<Record<string, number>> | null = null;

const SESSION_TTL_MS = 60_000; // 60s cache cho /api/auth/me khi chuyển trang
const COUNTS_TTL_MS = 15_000; // 15s cache cho badge số lượng công việc

export function getCachedSession(): SessionSnapshot | null {
  return snapshot;
}

export function clearSessionCache() {
  snapshot = null;
  inflightSession = null;
  inflightCounts = null;
}

export function invalidateTaskCounts() {
  if (snapshot) {
    snapshot = { ...snapshot, countsFetchedAt: 0 };
  }
  inflightCounts = null;
}

export async function loadSessionCached(force = false): Promise<SessionSnapshot> {
  const now = Date.now();
  if (!force && snapshot && now - snapshot.fetchedAt < SESSION_TTL_MS) {
    if (now - snapshot.countsFetchedAt >= COUNTS_TTL_MS) {
      void refreshTaskCountsCached();
    }
    return snapshot;
  }

  if (inflightSession) return inflightSession;

  // Chờ /api/auth/me xong trước để SSO kịp gắn cookie dbi_session rồi mới gọi /api/my-tasks-count
  inflightSession = fetch("/api/auth/me")
    .then((res) => {
      if (!res.ok) throw new Error("Unauthenticated");
      return res.json();
    })
    .then(async (meData) => {
      const counts = await fetch("/api/my-tasks-count")
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{
                selfCount?: number;
                crossCheckCount?: number;
                reviewCount?: number;
                approveCount?: number;
              }>)
            : ({} as Record<string, number | undefined>)
        )
        .catch(() => ({} as Record<string, number | undefined>));

      const next: SessionSnapshot = {
        user: meData.user,
        taskCounts: {
          "/assessments/self": counts.selfCount || 0,
          "/assessments/cross-check": counts.crossCheckCount || 0,
          "/assessments/review": counts.reviewCount || 0,
          "/assessments/approve": counts.approveCount || 0,
        },
        fetchedAt: Date.now(),
        countsFetchedAt: Date.now(),
      };
      snapshot = next;
      return next;
    })
    .finally(() => {
      inflightSession = null;
    });

  return inflightSession;
}

export async function refreshTaskCountsCached(): Promise<Record<string, number> | null> {
  if (inflightCounts) return inflightCounts;

  inflightCounts = fetch("/api/my-tasks-count")
    .then((res) => (res.ok ? res.json() : null))
    .then((counts) => {
      const mapped = counts
        ? {
            "/assessments/self": counts.selfCount || 0,
            "/assessments/cross-check": counts.crossCheckCount || 0,
            "/assessments/review": counts.reviewCount || 0,
            "/assessments/approve": counts.approveCount || 0,
          }
        : snapshot?.taskCounts || {};
      if (snapshot) {
        snapshot = {
          ...snapshot,
          taskCounts: mapped,
          countsFetchedAt: Date.now(),
        };
      }
      return mapped;
    })
    .finally(() => {
      inflightCounts = null;
    });

  return inflightCounts;
}
