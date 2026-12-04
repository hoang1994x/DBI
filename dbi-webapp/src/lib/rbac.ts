export type RoleName =
  | "ADMIN"
  | "ASSESSOR"
  | "CROSS_CHECKER"
  | "REVIEWER"
  | "APPROVER";

export const ALL_ROLES: readonly RoleName[] = [
  "ADMIN",
  "APPROVER",
  "REVIEWER",
  "CROSS_CHECKER",
  "ASSESSOR",
];

export type Permission =
  | "dashboard:view"
  | "assessment:self"
  | "assessment:cross_check"
  | "assessment:review"
  | "assessment:approve"
  | "evidence:view"
  | "evidence:upload"
  | "capa:view"
  | "capa:manage"
  | "history:view_own"
  | "results:view_all"
  | "results:export"
  | "config:view"
  | "config:manage"
  | "config:version_manage"
  | "admin:users_manage"
  | "admin:rbac_manage";

export const ROLE_LABELS: Record<RoleName, string> = {
  ADMIN: "Ban Chỉ đạo / Admin",
  ASSESSOR: "Đơn vị Thực hiện",
  CROSS_CHECKER: "Kiểm tra chéo",
  REVIEWER: "Đơn vị Rà soát (PMO)",
  APPROVER: "Cấp Phê duyệt",
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  "dashboard:view": "Xem Tổng quan DBI & Tiến độ",
  "assessment:self": "Thực hiện Bước 1: Tự đánh giá",
  "assessment:cross_check": "Thực hiện Bước 2: Kiểm tra chéo",
  "assessment:review": "Thực hiện Bước 3: Rà soát & Thẩm định",
  "assessment:approve": "Thực hiện Bước 4: Phê duyệt Chốt điểm",
  "evidence:view": "Xem Kho bằng chứng",
  "evidence:upload": "Tải lên tài liệu bằng chứng",
  "capa:view": "Xem Lộ trình & CAPA",
  "capa:manage": "Quản lý hành động CAPA",
  "history:view_own": "Xem Lịch sử & Kết quả cá nhân",
  "results:view_all": "Xem kết quả đánh giá của từng nhân sự",
  "results:export": "Xuất báo cáo Excel theo nhân sự",
  "config:view": "Xem Cấu hình Chỉ tiêu",
  "config:manage": "Chỉnh sửa Trọng số, Trụ cột & Tiêu chí",
  "config:version_manage": "Nhân bản phiên bản bộ tiêu chí",
  "admin:users_manage": "Quản lý nhân sự, phân công & đợt đánh giá",
  "admin:rbac_manage": "Quản lý Ma trận Phân quyền (RBAC)",
};

export const PERMISSION_GROUPS: ReadonlyArray<{
  group: string;
  description: string;
  permissions: readonly Permission[];
}> = [
  {
    group: "Tổng quan & Báo cáo",
    description: "Quyền xem biểu đồ tổng hợp, tiến độ quy trình và kết quả từng nhân sự",
    permissions: [
      "dashboard:view",
      "history:view_own",
      "results:view_all",
      "results:export",
    ],
  },
  {
    group: "Quy trình Đánh giá 4 Bước",
    description: "Quyền thao tác trên từng bước trong quy trình kiểm soát độc lập",
    permissions: [
      "assessment:self",
      "assessment:cross_check",
      "assessment:review",
      "assessment:approve",
    ],
  },
  {
    group: "Hồ sơ Bằng chứng & Khắc phục (CAPA)",
    description: "Quyền xem, tải lên tài liệu kiểm chứng và quản trị kế hoạch hành động",
    permissions: [
      "evidence:view",
      "evidence:upload",
      "capa:view",
      "capa:manage",
    ],
  },
  {
    group: "Quản trị Hệ thống & Cấu hình",
    description: "Quyền cấu hình bộ tiêu chí, quản lý nhân sự, phân công và phân quyền RBAC",
    permissions: [
      "config:view",
      "config:manage",
      "config:version_manage",
      "admin:users_manage",
      "admin:rbac_manage",
    ],
  },
];

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSION_GROUPS.flatMap(
  (g) => g.permissions
);

// Các quyền cốt lõi không cho phép tự gỡ khỏi vai trò ADMIN để tránh tự khóa quản trị viên
export const LOCKED_ADMIN_PERMISSIONS: readonly Permission[] = [
  "admin:rbac_manage",
  "admin:users_manage",
];

export const ROLE_PERMISSIONS: Record<RoleName, readonly Permission[]> = {
  ADMIN: [
    "dashboard:view",
    "assessment:self",
    "assessment:cross_check",
    "assessment:review",
    "assessment:approve",
    "evidence:view",
    "evidence:upload",
    "capa:view",
    "capa:manage",
    "history:view_own",
    "results:view_all",
    "results:export",
    "config:view",
    "config:manage",
    "config:version_manage",
    "admin:users_manage",
    "admin:rbac_manage",
  ],
  APPROVER: [
    "dashboard:view",
    "assessment:approve",
    "evidence:view",
    "capa:view",
    "capa:manage",
    "history:view_own",
    "results:view_all",
    "results:export",
    "config:view",
  ],
  REVIEWER: [
    "dashboard:view",
    "assessment:review",
    "evidence:view",
    "evidence:upload",
    "capa:view",
    "capa:manage",
    "history:view_own",
    "results:view_all",
    "results:export",
    "config:view",
    "config:manage",
  ],
  CROSS_CHECKER: [
    "dashboard:view",
    "assessment:cross_check",
    "evidence:view",
    "evidence:upload",
    "capa:view",
    "history:view_own",
  ],
  ASSESSOR: [
    "dashboard:view",
    "assessment:self",
    "evidence:view",
    "evidence:upload",
    "capa:view",
    "capa:manage",
    "history:view_own",
  ],
};

export function isValidPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}

export function getPermissions(role: string | undefined | null): Permission[] {
  if (!role || !(role in ROLE_PERMISSIONS)) return [];
  return [...ROLE_PERMISSIONS[role as RoleName]];
}

export function hasPermission(
  role: string | undefined | null,
  permission: Permission,
  effectivePermissions?: readonly Permission[] | null
): boolean {
  if (Array.isArray(effectivePermissions)) {
    return effectivePermissions.includes(permission);
  }
  if (!role || !(role in ROLE_PERMISSIONS)) return false;
  return ROLE_PERMISSIONS[role as RoleName].includes(permission);
}

export function hasAnyPermission(
  role: string | undefined | null,
  permissions: readonly Permission[],
  effectivePermissions?: readonly Permission[] | null
): boolean {
  return permissions.some((p) => hasPermission(role, p, effectivePermissions));
}

// Danh sách route cần kiểm soát RBAC (khớp theo tiền tố dài nhất trước)
export const ROUTE_PERMISSIONS: ReadonlyArray<{
  prefix: string;
  permission: Permission;
}> = [
  { prefix: "/admin/permissions", permission: "admin:rbac_manage" },
  { prefix: "/admin/results", permission: "results:view_all" },
  { prefix: "/admin", permission: "admin:users_manage" },
  { prefix: "/config", permission: "config:view" },
  { prefix: "/assessments/self", permission: "assessment:self" },
  { prefix: "/assessments/cross-check", permission: "assessment:cross_check" },
  { prefix: "/assessments/review", permission: "assessment:review" },
  { prefix: "/assessments/approve", permission: "assessment:approve" },
  { prefix: "/assessments", permission: "dashboard:view" },
  { prefix: "/evidences", permission: "evidence:view" },
  { prefix: "/roadmap", permission: "capa:view" },
  { prefix: "/my-history", permission: "history:view_own" },
  { prefix: "/", permission: "dashboard:view" },
];

export function getRequiredPermissionForPath(pathname: string): Permission | null {
  const match = ROUTE_PERMISSIONS.find(
    (r) =>
      r.prefix === "/"
        ? pathname === "/"
        : pathname === r.prefix || pathname.startsWith(`${r.prefix}/`)
  );
  return match ? match.permission : null;
}
