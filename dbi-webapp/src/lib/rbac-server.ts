import { prisma } from "./prisma";
import {
  ALL_PERMISSIONS,
  ALL_ROLES,
  isValidPermission,
  LOCKED_ADMIN_PERMISSIONS,
  ROLE_PERMISSIONS,
  type Permission,
  type RoleName,
} from "./rbac";

let cachedMatrix: Record<RoleName, Permission[]> | null = null;
let cacheExpiresAt = 0;
const CACHE_TTL_MS = 10_000;

export function invalidateRbacCache() {
  cachedMatrix = null;
  cacheExpiresAt = 0;
}

export async function getFullRbacMatrix(): Promise<Record<RoleName, Permission[]>> {
  const now = Date.now();
  if (cachedMatrix && now < cacheExpiresAt) {
    return cachedMatrix;
  }

  const overrides = await prisma.rolePermission.findMany();
  const overrideMap = new Map<string, boolean>();
  for (const row of overrides) {
    overrideMap.set(`${row.role}:${row.permission}`, row.granted);
  }

  const matrix = {} as Record<RoleName, Permission[]>;

  for (const role of ALL_ROLES) {
    const defaults = new Set<Permission>(ROLE_PERMISSIONS[role]);
    const effective: Permission[] = [];

    for (const perm of ALL_PERMISSIONS) {
      if (role === "ADMIN" && LOCKED_ADMIN_PERMISSIONS.includes(perm)) {
        effective.push(perm);
        continue;
      }
      const key = `${role}:${perm}`;
      const granted = overrideMap.has(key) ? overrideMap.get(key)! : defaults.has(perm);
      if (granted) effective.push(perm);
    }

    matrix[role] = effective;
  }

  cachedMatrix = matrix;
  cacheExpiresAt = now + CACHE_TTL_MS;
  return matrix;
}

export async function getEffectivePermissionsForRole(role: RoleName): Promise<Permission[]> {
  const matrix = await getFullRbacMatrix();
  return matrix[role] || [...ROLE_PERMISSIONS[role]];
}

export function sanitizeRolePermissions(
  role: RoleName,
  incoming: unknown
): Permission[] {
  const set = new Set<Permission>();
  if (Array.isArray(incoming)) {
    for (const p of incoming) {
      if (typeof p === "string" && isValidPermission(p)) {
        set.add(p);
      }
    }
  }
  if (role === "ADMIN") {
    for (const locked of LOCKED_ADMIN_PERMISSIONS) {
      set.add(locked);
    }
  }
  return ALL_PERMISSIONS.filter((p) => set.has(p));
}
