import { prisma } from "./prisma";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";

export interface HrmProfile {
  id: string | number;
  username?: string;
  employeeCode?: string;
  employee_code?: string;
  name?: string;
  fullName?: string;
  full_name?: string;
  email?: string;
  department?: string | { name?: string } | null;
  position?: string | null;
  avatar?: string | null;
  is_active?: boolean | number;
  isActive?: boolean;
  deleted_at?: string | null;
  status?: string | null;
}

export class HrmError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export function getHrmApiUrl(): string {
  return (process.env.HRM_API_URL || "https://hrmserver.dkpharma.io.vn").replace(/\/$/, "");
}

export function isHrmProfileActive(profile: HrmProfile): boolean {
  if (!profile) return false;
  if (profile.is_active === false || profile.is_active === 0) return false;
  if (profile.isActive === false) return false;
  if (profile.deleted_at) return false;
  const st = String(profile.status || "").toUpperCase();
  if (["INACTIVE", "DISABLED", "TERMINATED", "RESIGNED", "BLOCKED"].includes(st)) {
    return false;
  }
  return true;
}

function extractDepartmentName(dept: HrmProfile["department"]): string | null {
  if (!dept) return null;
  if (typeof dept === "string") return dept.trim() || null;
  if (typeof dept === "object" && typeof dept.name === "string") {
    return dept.name.trim() || null;
  }
  return null;
}

function toDeptCode(name: string): string {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return `HRM_${normalized.slice(0, 24) || "DEPT"}`;
}

export async function findOrCreateDepartmentByName(
  deptName: string | null
): Promise<number | null> {
  if (!deptName || !deptName.trim()) return null;
  const cleanName = deptName.trim();

  const existingAll = await prisma.department.findMany({
    select: { id: true, code: true, name: true },
  });
  const byName = existingAll.find(
    (d) => d.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (byName) return byName.id;

  const baseCode = toDeptCode(cleanName);
  let code = baseCode;
  let suffix = 1;
  const usedCodes = new Set(existingAll.map((d) => d.code.toUpperCase()));
  while (usedCodes.has(code.toUpperCase())) {
    code = `${baseCode.slice(0, 27)}_${suffix++}`;
  }

  const created = await prisma.department.create({
    data: {
      code,
      name: cleanName,
      description: "Đồng bộ từ hệ thống HRM DK Pharma",
    },
  });
  return created.id;
}

export async function hrmGetProfile(accessToken: string): Promise<HrmProfile> {
  const root = getHrmApiUrl();
  let res: Response;
  try {
    res = await fetch(`${root}/users/me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new HrmError("Không kết nối được máy chủ HRM để xác minh tài khoản.", 503);
  }

  if (res.status === 401 || res.status === 403) {
    throw new HrmError("Phiên đăng nhập HRM đã hết hạn hoặc không hợp lệ.", 401);
  }
  if (!res.ok) {
    throw new HrmError("Máy chủ HRM không thể xác minh phiên đăng nhập.", 503);
  }

  const body = await res.json();
  const profile: HrmProfile | undefined = body?.user || body?.data || body;
  if (
    !profile ||
    (typeof profile.id !== "string" && typeof profile.id !== "number") ||
    String(profile.id).trim() === ""
  ) {
    throw new HrmError("HRM không trả về định danh người dùng hợp lệ.", 401);
  }
  if (!isHrmProfileActive(profile)) {
    throw new HrmError("Tài khoản HRM đã ngừng hoạt động.", 403);
  }
  return profile;
}

export async function hrmAssertApplication(accessToken: string): Promise<void> {
  const appId = (process.env.HRM_APPLICATION_ID || "").trim();
  const appKey = (process.env.HRM_APPLICATION_KEY || "").trim();
  if (!appId || !appKey) return;

  const root = getHrmApiUrl();
  let res: Response;
  try {
    res = await fetch(`${root}/users/me/applications`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new HrmError("Chưa kiểm tra được quyền truy cập ứng dụng từ HRM.", 503);
  }

  if (res.status === 401) throw new HrmError("Phiên HRM đã hết hạn.", 401);
  if (res.status === 403) throw new HrmError("HRM từ chối quyền truy cập ứng dụng.", 403);
  if (!res.ok) throw new HrmError("Không kiểm tra được quyền ứng dụng từ HRM.", 503);

  const body = await res.json();
  const applications = Array.isArray(body)
    ? body
    : body?.applications || body?.data?.applications || body?.data;
  if (!Array.isArray(applications)) {
    throw new HrmError("Dữ liệu cấp quyền ứng dụng từ HRM chưa đúng định dạng.", 503);
  }

  const allowed = applications.some((item: Record<string, unknown>) => {
    const app = (item?.application as Record<string, unknown> | undefined) || item;
    const activeApp = app?.is_active === true || app?.is_active === 1;
    const activeItem =
      item === app ||
      item?.is_active === undefined ||
      item?.is_active === true ||
      item?.is_active === 1;
    return (
      app &&
      String(app.id) === appId &&
      String(app.key) === appKey &&
      activeApp &&
      activeItem
    );
  });

  if (!allowed) {
    throw new HrmError(
      "Tài khoản chưa được HRM cấp quyền truy cập ứng dụng Đánh giá Chuyển đổi số (DBI).",
      403
    );
  }
}

export async function hrmValidateSession(accessToken: string): Promise<HrmProfile> {
  const [profile] = await Promise.all([
    hrmGetProfile(accessToken),
    hrmAssertApplication(accessToken),
  ]);
  return profile;
}

export async function hrmExchangeRefreshToken(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string }> {
  const root = getHrmApiUrl();
  let res: Response;
  try {
    res = await fetch(`${root}/auth/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken }),
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new HrmError("Không thể kết nối HRM để làm mới phiên.", 503);
  }

  if (res.status === 400 || res.status === 401 || res.status === 403) {
    throw new HrmError("Phiên HRM đã hết hạn. Vui lòng đăng nhập lại.", 401);
  }
  if (!res.ok) {
    throw new HrmError("Không thể gia hạn phiên HRM.", 503);
  }

  const data = await res.json();
  const nextAccess = data.accessToken || data.access_token || data.token;
  const nextRefresh = data.refreshToken || data.refresh_token || refreshToken;
  if (typeof nextAccess !== "string" || !nextAccess) {
    throw new HrmError("HRM không trả về accessToken hợp lệ.", 503);
  }
  return { accessToken: nextAccess, refreshToken: String(nextRefresh) };
}

export async function hrmLogin(username: string, password: string) {
  const root = getHrmApiUrl();
  let res: Response;
  try {
    res = await fetch(`${root}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username, password }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new HrmError("Không kết nối được tới máy chủ HRM.", 503);
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    const detail = errBody?.message || errBody?.error;
    throw new HrmError(
      detail ? `HRM: ${detail}` : "Thông tin đăng nhập HRM không hợp lệ.",
      res.status === 403 ? 403 : 401
    );
  }

  const data = await res.json();
  const accessToken =
    data.accessToken ||
    data.access_token ||
    data.token ||
    data.data?.accessToken ||
    data.data?.access_token;
  const refreshToken =
    data.refreshToken ||
    data.refresh_token ||
    data.data?.refreshToken ||
    data.data?.refresh_token ||
    null;
  if (typeof accessToken !== "string" || !accessToken) {
    throw new HrmError("HRM không trả về accessToken hợp lệ.", 503);
  }

  const profile = await hrmValidateSession(accessToken);
  const user = await resolveOrCreateHrmUser(profile);
  return { accessToken, refreshToken: refreshToken ? String(refreshToken) : null, profile, user };
}

export async function resolveOrCreateHrmUser(profile: HrmProfile) {
  const hrmId = String(profile.id).trim();
  const rawUsername = String(
    profile.username || profile.employeeCode || profile.employee_code || `hrm_${hrmId}`
  ).trim();
  const fullName = String(
    profile.name || profile.fullName || profile.full_name || rawUsername
  ).trim();
  const email =
    typeof profile.email === "string" && profile.email.includes("@")
      ? profile.email.trim().toLowerCase()
      : null;
  const deptName = extractDepartmentName(profile.department);
  const departmentId = await findOrCreateDepartmentByName(deptName);

  const existing =
    (await prisma.user.findUnique({ where: { hrmId }, include: { department: true } })) ||
    (await prisma.user.findUnique({ where: { username: rawUsername }, include: { department: true } })) ||
    (email
      ? await prisma.user.findUnique({ where: { email }, include: { department: true } })
      : null);

  const adminCodes = (process.env.ADMIN_EMPLOYEE_CODE || "")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const isAutoAdmin = adminCodes.includes(rawUsername.toLowerCase());

  if (existing) {
    if (!existing.isActive) {
      throw new HrmError("Tài khoản DBI của bạn đang bị tạm khóa.", 403);
    }
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        hrmId,
        fullName,
        ...(isAutoAdmin && existing.role !== UserRole.ADMIN ? { role: UserRole.ADMIN } : {}),
        ...(email && email !== existing.email ? { email } : {}),
        ...(departmentId ? { departmentId } : {}),
        position: profile.position ?? existing.position,
        avatar: profile.avatar ?? existing.avatar,
        dataSource: "HRM",
        lastHrmSyncedAt: new Date(),
      },
      include: { department: { select: { id: true, code: true, name: true } } },
    });
  }

  const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

  return prisma.user.create({
    data: {
      hrmId,
      username: rawUsername,
      email,
      fullName,
      passwordHash: randomPasswordHash,
      role: isAutoAdmin ? UserRole.ADMIN : UserRole.ASSESSOR,
      departmentId,
      position: profile.position || null,
      avatar: profile.avatar || null,
      dataSource: "HRM",
      lastHrmSyncedAt: new Date(),
      isActive: true,
    },
    include: { department: { select: { id: true, code: true, name: true } } },
  });
}

function extractArray(raw: Record<string, unknown>, keys: string[]): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  for (const k of keys) {
    const val = raw?.[k];
    if (Array.isArray(val)) return val;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const nested = val as Record<string, unknown>;
      for (const nk of keys) {
        if (Array.isArray(nested[nk])) return nested[nk] as unknown[];
      }
    }
  }
  return null;
}

function parsePagination(raw: Record<string, unknown>, count: number) {
  const sources = [
    raw?.meta,
    raw?.pagination,
    (raw?.data as Record<string, unknown> | undefined)?.meta,
    (raw?.data as Record<string, unknown> | undefined)?.pagination,
    raw,
  ].filter(Boolean) as Array<Record<string, unknown>>;

  const pickNum = (keys: string[]) => {
    for (const s of sources) {
      for (const k of keys) {
        const n = Number(s[k]);
        if (Number.isFinite(n) && n > 0) return n;
      }
    }
    return undefined;
  };

  const currentPage = pickNum(["page", "currentPage", "current_page"]) || 1;
  const limit = pickNum(["limit", "pageSize", "page_size", "perPage", "per_page"]) || count;
  const total = pickNum(["total", "totalItems", "total_items", "count"]);
  const declaredTotalPages = pickNum(["totalPages", "total_pages", "pageCount", "page_count"]);
  const totalPages = declaredTotalPages || (total && limit ? Math.ceil(total / limit) : 1);
  return { currentPage, totalPages };
}

export async function syncUsersFromHrm(accessToken: string) {
  const root = getHrmApiUrl();

  const fetchUsersPage = async (page?: number) => {
    const url = new URL(`${root}/users`);
    if (page !== undefined) url.searchParams.set("page", String(page));
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401 || res.status === 403) {
      throw new HrmError(
        "Token HRM hiện tại không có quyền lấy danh sách nhân sự từ HRM (vui lòng đăng nhập lại bằng tài khoản HRM có quyền Admin).",
        403
      );
    }
    if (!res.ok) {
      throw new HrmError(`Lỗi khi gọi API HRM /users (${res.status}).`, 502);
    }
    const raw = (await res.json()) as Record<string, unknown>;
    const users = extractArray(raw, ["data", "users", "items", "results"]) as HrmProfile[] | null;
    if (!users) {
      throw new HrmError("Dữ liệu /users từ HRM không đúng định dạng danh sách.", 502);
    }
    return { raw, users };
  };

  const fetchDepartments = async (): Promise<Array<Record<string, unknown>>> => {
    try {
      const res = await fetch(`${root}/departments`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return [];
      const raw = (await res.json()) as Record<string, unknown>;
      const list = extractArray(raw, ["data", "departments", "items", "results"]);
      return (list as Array<Record<string, unknown>>) || [];
    } catch {
      return [];
    }
  };

  const [firstPage, hrmDepts] = await Promise.all([fetchUsersPage(), fetchDepartments()]);
  const { totalPages } = parsePagination(firstPage.raw, firstPage.users.length);
  const safeTotalPages = Math.min(totalPages, 200);

  const allHrmUsers: HrmProfile[] = [...firstPage.users];
  for (let p = 2; p <= safeTotalPages; p++) {
    const next = await fetchUsersPage(p);
    allHrmUsers.push(...next.users);
  }

  const uniqueMap = new Map<string, HrmProfile>();
  for (const u of allHrmUsers) {
    if (u?.id !== undefined && u?.id !== null) {
      uniqueMap.set(String(u.id).trim(), u);
    }
  }
  if (uniqueMap.size === 0) {
    throw new HrmError("HRM trả về danh sách nhân sự rỗng; đã hủy đồng bộ.", 400);
  }

  // Đồng bộ danh mục phòng ban từ /departments
  let departmentsCount = 0;
  for (const d of hrmDepts) {
    if (!d || d.deleted_at || !d.name) continue;
    await findOrCreateDepartmentByName(String(d.name));
    departmentsCount++;
  }

  const syncTime = new Date();
  let createdCount = 0;
  let updatedCount = 0;
  const placeholderHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

  for (const [hrmId, profile] of uniqueMap.entries()) {
    const rawUsername = String(
      profile.username || profile.employeeCode || profile.employee_code || `hrm_${hrmId}`
    ).trim();
    const fullName = String(
      profile.name || profile.fullName || profile.full_name || rawUsername
    ).trim();
    const email =
      typeof profile.email === "string" && profile.email.includes("@")
        ? profile.email.trim().toLowerCase()
        : null;
    const deptName = extractDepartmentName(profile.department);
    const departmentId = await findOrCreateDepartmentByName(deptName);
    const activeInHrm = isHrmProfileActive(profile);

    const existing =
      (await prisma.user.findUnique({ where: { hrmId } })) ||
      (await prisma.user.findUnique({ where: { username: rawUsername } })) ||
      (email ? await prisma.user.findUnique({ where: { email } }) : null);

    if (existing) {
      const emailOwner =
        email && email !== existing.email
          ? await prisma.user.findUnique({ where: { email }, select: { id: true } })
          : null;
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          hrmId,
          fullName,
          ...(email && !emailOwner ? { email } : {}),
          ...(departmentId ? { departmentId } : {}),
          position: profile.position ?? existing.position,
          avatar: profile.avatar ?? existing.avatar,
          isActive: activeInHrm,
          dataSource: "HRM",
          lastHrmSyncedAt: syncTime,
        },
      });
      updatedCount++;
    } else {
      const emailOwner = email
        ? await prisma.user.findUnique({ where: { email }, select: { id: true } })
        : null;
      await prisma.user.create({
        data: {
          hrmId,
          username: rawUsername,
          email: emailOwner ? null : email,
          fullName,
          passwordHash: placeholderHash,
          role: UserRole.ASSESSOR,
          departmentId,
          position: profile.position || null,
          avatar: profile.avatar || null,
          dataSource: "HRM",
          lastHrmSyncedAt: syncTime,
          isActive: activeInHrm,
        },
      });
      createdCount++;
    }
  }

  const activeIds = Array.from(uniqueMap.keys());
  const deactivated = await prisma.user.updateMany({
    where: {
      dataSource: "HRM",
      hrmId: { not: null, notIn: activeIds },
      isActive: true,
    },
    data: { isActive: false },
  });

  return {
    syncedCount: uniqueMap.size,
    createdCount,
    updatedCount,
    deactivatedCount: deactivated.count,
    departmentsCount,
  };
}
