"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardCheck,
  History,
  FolderArchive,
  Route,
  Sliders,
  Users,
  UserCheck,
  KeyRound,
  LogOut,
  ShieldAlert,
  Menu,
  Sun,
  Moon,
  Bell,
  Settings,
  User as UserIcon,
  LayoutGrid,
} from "lucide-react";
import {
  getRequiredPermissionForPath,
  hasPermission,
  PERMISSION_LABELS,
  ROLE_LABELS,
  type Permission,
} from "@/lib/rbac";
import {
  clearSessionCache,
  getCachedSession,
  loadSessionCached,
  refreshTaskCountsCached,
  type CachedUser,
} from "@/lib/session-cache";

export type CurrentUser = CachedUser;

const PORTAL_URL =
  process.env.NEXT_PUBLIC_PORTAL_URL || "https://app.dkpharma.io.vn";

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    permission: Permission;
  }>;
}> = [
  {
    title: "Tổng quan & Theo dõi",
    items: [
      { href: "/", label: "Tổng quan DBI", icon: LayoutDashboard, permission: "dashboard:view" },
    ],
  },
  {
    title: "Thực hiện Đánh giá",
    items: [
      { href: "/assessments/self", label: "Đánh giá", icon: ClipboardCheck, permission: "assessment:self" },
      { href: "/roadmap", label: "Khắc phục (CAPA) & Lộ trình", icon: Route, permission: "capa:view" },
      { href: "/evidences", label: "Kho bằng chứng", icon: FolderArchive, permission: "evidence:view" },
      { href: "/my-history", label: "Lịch sử & Kết quả của tôi", icon: History, permission: "history:view_own" },
    ],
  },
  {
    title: "Quản trị Hệ thống",
    items: [
      { href: "/admin/results", label: "Kết quả theo Nhân sự", icon: UserCheck, permission: "results:view_all" },
      { href: "/admin/permissions", label: "Phân quyền & Nhân sự", icon: KeyRound, permission: "admin:rbac_manage" },
      { href: "/config", label: "Cấu hình Chỉ tiêu", icon: Sliders, permission: "config:view" },
      { href: "/admin", label: "Phân công Đánh giá", icon: Users, permission: "admin:users_manage" },
    ],
  },
];

function getInitials(name?: string) {
  if (!name) return "DK";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const cached = getCachedSession();
  const [user, setUser] = useState<CurrentUser | null>(() => cached?.user ?? null);
  const [taskCounts, setTaskCounts] = useState<Record<string, number>>(
    () => cached?.taskCounts ?? {}
  );
  const [loading, setLoading] = useState(() => !cached);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    Promise.resolve().then(() => {
      const saved = window.localStorage.getItem("dbi_theme");
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
        document.documentElement.setAttribute("data-theme", saved);
      }
      const savedCollapsed = window.localStorage.getItem("dbi_sidebar_collapsed");
      if (savedCollapsed === "1") {
        setSidebarCollapsed(true);
      }
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    let active = true;
    loadSessionCached()
      .then((snap) => {
        if (!active) return;
        setUser(snap.user);
        setTaskCounts(snap.taskCounts);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        clearSessionCache();
        router.push("/login");
      });
    return () => {
      active = false;
    };
  }, [router]);

  // Đồng bộ badge đếm công việc khi có cập nhật ngầm mà không chặn chuyển trang
  useEffect(() => {
    const onRefreshCounts = () => {
      refreshTaskCountsCached().then((counts) => {
        if (counts) setTaskCounts(counts);
      });
    };
    window.addEventListener("dbi:refresh-counts", onRefreshCounts);
    return () => window.removeEventListener("dbi:refresh-counts", onRefreshCounts);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    window.localStorage.setItem("dbi_theme", next);
  };

  const handleToggleSidebar = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileMenuOpen((v) => !v);
    } else {
      setSidebarCollapsed((v) => {
        const next = !v;
        window.localStorage.setItem("dbi_sidebar_collapsed", next ? "1" : "0");
        return next;
      });
    }
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    clearSessionCache();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login?logout=1");
  };

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-sm"
        style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-secondary)" }}
      >
        Đang tải hệ thống DK.DBI...
      </div>
    );
  }

  const requiredPermission = getRequiredPermissionForPath(pathname);
  const isAuthorized =
    !requiredPermission ||
    !user ||
    hasPermission(user.role, requiredPermission, user.permissions);

  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      hasPermission(user?.role, item.permission, user?.permissions)
    ),
  })).filter((group) => group.items.length > 0);

  const pendingTaskItems = [
    {
      href: "/assessments/self",
      label: "Tiêu chí cần đánh giá",
      count: taskCounts["/assessments/self"] || 0,
      perm: "assessment:self" as Permission,
    },
  ].filter(
    (t) => t.count > 0 && hasPermission(user?.role, t.perm, user?.permissions)
  );

  const totalPendingTasks = pendingTaskItems.reduce((sum, t) => sum + t.count, 0);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      {/* Top Navbar (đồng bộ thiết kế DK Pharma / DK.QLTB: 60px fixed) */}
      <header
        className="fixed top-0 left-0 right-0 z-50 h-[60px] px-4 flex items-center justify-between"
        style={{
          backgroundColor: "var(--bg-secondary)",
          borderBottom: "1px solid var(--border-color)",
        }}
      >
        {/* Left: Hamburger + DK Pharma Logo + Divider + App Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleToggleSidebar}
            title="Thu gọn / Mở rộng Menu"
            className="flex items-center justify-center p-1.5 rounded-md transition-colors cursor-pointer"
            style={{ color: "var(--text-primary)" }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--bg-hover)")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            <Menu className="w-5 h-5" />
          </button>

          <Link href="/" className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/dkpharmalogo.png"
              alt="DKPharma Logo"
              className="h-9 w-auto object-contain block shrink-0"
            />
            <div
              className="hidden md:block h-[22px] w-px shrink-0"
              style={{ backgroundColor: "var(--border-color)" }}
            />
            <span
              className="hidden md:block text-[16.5px] font-bold tracking-[0.4px] uppercase whitespace-nowrap truncate"
              style={{ color: "var(--text-primary)" }}
            >
              HỆ THỐNG ĐÁNH GIÁ NĂNG LỰC CHUYỂN ĐỔI SỐ
            </span>
          </Link>
        </div>

        {/* Right: Notification bell, Theme toggle, UserCard */}
        <div className="flex items-center gap-2">
          {/* Pending Tasks / Notification Dropdown */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setUserMenuOpen(false);
              }}
              title="Công việc đánh giá cần xử lý"
              className="relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
              style={{
                backgroundColor: notifOpen ? "var(--bg-hover)" : "var(--bg-secondary)",
                border: "1px solid var(--border-color)",
                color: "var(--text-primary)",
              }}
            >
              <Bell className="w-4 h-4" />
              {totalPendingTasks > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {totalPendingTasks > 99 ? "99+" : totalPendingTasks}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                className="absolute right-0 top-[46px] w-72 rounded-lg shadow-lg py-2 z-50"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <div
                  className="px-3.5 py-2 text-xs font-bold uppercase tracking-wide"
                  style={{
                    color: "var(--text-secondary)",
                    borderBottom: "1px solid var(--border-color)",
                  }}
                >
                  Hàng đợi cần xử lý ({totalPendingTasks})
                </div>
                {pendingTaskItems.length === 0 ? (
                  <div
                    className="px-3.5 py-4 text-xs text-center"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Bạn không có tiêu chí tồn đọng nào.
                  </div>
                ) : (
                  <div className="py-1">
                    {pendingTaskItems.map((t) => (
                      <Link
                        key={t.href}
                        href={t.href}
                        onClick={() => setNotifOpen(false)}
                        className="flex items-center justify-between px-3.5 py-2.5 text-xs transition-colors"
                        style={{ color: "var(--text-primary)" }}
                        onMouseEnter={(e) =>
                          (e.currentTarget.style.backgroundColor = "var(--bg-hover)")
                        }
                        onMouseLeave={(e) =>
                          (e.currentTarget.style.backgroundColor = "transparent")
                        }
                      >
                        <span className="font-medium">{t.label}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                          {t.count}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Light / Dark Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            title="Chuyển chế độ Sáng / Tối"
            className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
            style={{
              backgroundColor: "var(--bg-secondary)",
              border: "1px solid var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* UserCard Dropdown (đồng bộ PJ01) */}
          {user && (
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 px-1.5 py-1 rounded-lg transition-colors cursor-pointer select-none"
                style={{
                  backgroundColor: userMenuOpen ? "var(--bg-hover)" : "transparent",
                }}
                onMouseEnter={(e) => {
                  if (!userMenuOpen) e.currentTarget.style.backgroundColor = "var(--bg-hover)";
                }}
                onMouseLeave={(e) => {
                  if (!userMenuOpen) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <div className="hidden sm:flex flex-col text-right leading-tight">
                  <span
                    className="font-bold text-[13.5px]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {user.fullName}
                  </span>
                  <span
                    className="text-[11.5px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {ROLE_LABELS[user.role] || user.role}
                    {user.department?.name ? ` • ${user.department.name}` : ""}
                  </span>
                </div>

                {/* Crimson Red Avatar / HRM Avatar matching DK Pharma suite */}
                <div
                  className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center shrink-0 font-bold text-[13px] text-white"
                  style={{
                    backgroundColor: "#b91c1c",
                    border: "2px solid var(--border-color)",
                  }}
                >
                  {user.avatar && !avatarError ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatar}
                      alt={user.fullName}
                      className="w-full h-full object-cover"
                      onError={() => setAvatarError(true)}
                    />
                  ) : (
                    getInitials(user.fullName)
                  )}
                </div>
              </button>

              {userMenuOpen && (
                <div
                  className="absolute right-0 top-[46px] min-w-[215px] rounded-lg shadow-lg py-1.5 z-50"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  {hasPermission(user.role, "config:view", user.permissions) && (
                    <Link
                      href="/config"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-[13px] transition-colors"
                      style={{ color: "var(--text-primary)" }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.backgroundColor = "var(--bg-hover)")
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.backgroundColor = "transparent")
                      }
                    >
                      <Settings className="w-4 h-4" style={{ color: "var(--text-secondary)" }} />
                      <span>Cài đặt chỉ tiêu</span>
                    </Link>
                  )}

                  <Link
                    href="/my-history"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-[13px] transition-colors"
                    style={{ color: "var(--text-primary)" }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.backgroundColor = "var(--bg-hover)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.backgroundColor = "transparent")
                    }
                  >
                    <UserIcon className="w-4 h-4" style={{ color: "var(--text-secondary)" }} />
                    <span>Hồ sơ & Kết quả cá nhân</span>
                  </Link>

                  <a
                    href={PORTAL_URL}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-[13px] transition-colors"
                    style={{ color: "var(--text-primary)" }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.backgroundColor = "var(--bg-hover)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.backgroundColor = "transparent")
                    }
                  >
                    <LayoutGrid className="w-4 h-4" style={{ color: "var(--text-secondary)" }} />
                    <span>Tất cả ứng dụng DK</span>
                  </a>

                  <div
                    className="my-1 h-px"
                    style={{ backgroundColor: "var(--border-color)" }}
                  />

                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] font-semibold transition-colors cursor-pointer"
                    style={{ color: "var(--danger)" }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.backgroundColor = "var(--bg-hover)")
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.backgroundColor = "transparent")
                    }
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 top-[60px] bg-slate-900/40 z-30 md:hidden"
        />
      )}

      {/* Light Collapsible Left Sidebar (250px, đồng bộ DK.QLTB) */}
      <aside
        className={`fixed top-[60px] bottom-0 left-0 z-40 w-[250px] flex flex-col transition-transform duration-200 ease-in-out ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarCollapsed ? "md:-translate-x-full" : "md:translate-x-0"}`}
        style={{
          backgroundColor: "var(--bg-secondary)",
          borderRight: "1px solid var(--border-color)",
        }}
      >
        <nav className="flex-1 px-2 py-3 space-y-4 overflow-y-auto">
          {visibleNavGroups.map((group) => (
            <div key={group.title}>
              <div
                className="px-3 mb-1 text-[10.5px] font-bold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname === item.href ||
                        (item.href === "/admin/results" &&
                          pathname.startsWith("/admin/results/"));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-[6px] text-[13px] transition-colors"
                      style={{
                        backgroundColor: active ? "var(--bg-hover)" : "transparent",
                        color: active ? "var(--text-primary)" : "var(--text-secondary)",
                        fontWeight: active ? 600 : 500,
                      }}
                    >
                      <span
                        style={{
                          color: active ? "var(--text-primary)" : "var(--text-muted)",
                        }}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                      </span>
                      <span className="flex-1 truncate">{item.label}</span>
                      {taskCounts[item.href] > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          {taskCounts[item.href]}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer matching DK.QLTB */}
        <div
          className="px-4 py-3.5 text-xs font-medium"
          style={{
            borderTop: "1px solid var(--border-color)",
            color: "var(--text-muted)",
          }}
        >
          DK.DBI v1.0
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 pt-[60px] transition-[padding] duration-200 ease-in-out ${
          sidebarCollapsed ? "md:pl-0" : "md:pl-[250px]"
        }`}
      >
        <div className="max-w-7xl mx-auto p-4 md:p-6">
          {isAuthorized ? (
            children
          ) : (
            <div className="max-w-lg mx-auto mt-16 bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs space-y-4">
              <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  403 — Không có quyền truy cập (RBAC)
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Vai trò hiện tại của bạn (<strong>{user ? ROLE_LABELS[user.role] : ""}</strong>)
                  không được cấp quyền{" "}
                  <strong>
                    {requiredPermission ? PERMISSION_LABELS[requiredPermission] : ""}
                  </strong>
                  .
                </p>
              </div>
              <Link
                href="/"
                className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Quay về Tổng quan DBI
              </Link>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
