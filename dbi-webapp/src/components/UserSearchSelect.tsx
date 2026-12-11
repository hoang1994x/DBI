"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";

export interface SearchableUser {
  id: number;
  username: string;
  fullName: string;
  role: string;
  department?: { id: number; name: string } | null;
}

interface UserSearchSelectProps {
  users: SearchableUser[];
  value: string;
  onChange: (userId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  excludeIds?: number[];
  clearOnSelect?: boolean;
}

function normalizeText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

export default function UserSearchSelect({
  users,
  value,
  onChange,
  placeholder = "Gõ tên, mã NV hoặc phòng ban...",
  emptyLabel = "-- Giữ nguyên --",
  excludeIds,
  clearOnSelect = false,
}: UserSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedUser = useMemo(
    () => (value ? users.find((u) => String(u.id) === String(value)) || null : null),
    [users, value]
  );

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  const filtered = useMemo(() => {
    const excludeSet = excludeIds ? new Set(excludeIds) : null;
    const q = normalizeText(query.trim());
    const list = users.filter((u) => {
      if (excludeSet && excludeSet.has(u.id)) return false;
      if (!q) return true;
      const hay = normalizeText(
        `${u.fullName} ${u.username} ${u.department?.name || ""} ${u.role}`
      );
      return hay.includes(q);
    });
    return list.slice(0, 40);
  }, [users, excludeIds, query]);

  const handleSelect = (uid: string) => {
    onChange(uid);
    setQuery("");
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      {!open && selectedUser && !clearOnSelect ? (
        <div
          onClick={() => setOpen(true)}
          className="w-full flex items-center justify-between gap-2 h-8 border border-input bg-background rounded-md px-2.5 text-xs cursor-pointer hover:border-ring transition-colors"
        >
          <div className="min-w-0 truncate">
            <span className="font-semibold text-foreground">{selectedUser.fullName}</span>{" "}
            <span className="text-muted-foreground">({selectedUser.username})</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
              setQuery("");
            }}
            title="Xóa chọn"
            className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5 pointer-events-none" />
          <input
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder={selectedUser && !clearOnSelect ? selectedUser.fullName : placeholder}
            className="w-full h-8 pl-8 pr-7 border border-input bg-background text-foreground rounded-md text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="absolute left-0 right-0 mt-1 bg-popover text-popover-foreground border border-border rounded-md shadow-lg z-40 max-h-56 overflow-y-auto divide-y divide-border/60">
          {!clearOnSelect && (
            <button
              type="button"
              onClick={() => handleSelect("")}
              className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent cursor-pointer"
            >
              {emptyLabel}
            </button>
          )}
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-400 text-center">
              Không tìm thấy nhân sự phù hợp
            </div>
          ) : (
            filtered.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => handleSelect(String(u.id))}
                className={`w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 cursor-pointer flex items-center justify-between gap-2 ${
                  String(u.id) === String(value) ? "bg-blue-50/70 font-semibold" : ""
                }`}
              >
                <div className="min-w-0 truncate">
                  <div className="text-slate-900 truncate">{u.fullName}</div>
                  <div className="text-[10px] text-slate-500 truncate">
                    @{u.username} • {u.department?.name || u.role}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
