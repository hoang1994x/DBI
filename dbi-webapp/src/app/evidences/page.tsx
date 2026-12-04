"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { Plus, ExternalLink, FolderArchive } from "lucide-react";

interface EvidenceItem {
  id: number;
  code: string;
  title: string;
  periodScope: string | null;
  referenceUrl: string | null;
  notes: string | null;
  createdAt: string;
  department?: { name: string } | null;
  uploadedBy: { fullName: string };
  _count: { assessments: number };
}

export default function EvidencesPage() {
  const [list, setList] = useState<EvidenceItem[]>([]);
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const periodScope = "Q4/2026";
  const [referenceUrl, setReferenceUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const res = await fetch("/api/evidences");
    if (res.ok) {
      const d = await res.json();
      setList(d.evidences || []);
    }
  };

  useEffect(() => {
    let active = true;
    fetch("/api/evidences")
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (active && d) setList(d.evidences || []);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    let res: Response;
    if (file) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("code", code);
      fd.append("title", title);
      fd.append("periodScope", periodScope);
      fd.append("notes", notes);
      res = await fetch("/api/evidences/upload", { method: "POST", body: fd });
    } else {
      res = await fetch("/api/evidences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, title, periodScope, referenceUrl, notes }),
      });
    }
    setSubmitting(false);
    if (res.ok) {
      setTitle("");
      setCode("");
      setReferenceUrl("");
      setNotes("");
      setFile(null);
      load();
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Kho Bằng chứng Tập trung</h1>
        </div>

        <form
          onSubmit={handleCreate}
          className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Mã bằng chứng (tùy chọn)
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="VD: BC003"
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tên hồ sơ / dữ liệu *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Biên bản nghiệm thu hệ thống ERP..."
              required
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tệp đính kèm hoặc Link DMS
            </label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-600 mb-1"
            />
            {!file && (
              <input
                type="text"
                value={referenceUrl}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://dms..."
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            )}
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Thêm hồ sơ
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Mã</th>
                <th className="py-3 px-3">Tên hồ sơ / dữ liệu</th>
                <th className="py-3 px-3">Kỳ dữ liệu</th>
                <th className="py-3 px-3">Đơn vị sở hữu</th>
                <th className="py-3 px-3">Người tải lên</th>
                <th className="py-3 px-3 text-center">Số tiêu chí gắn</th>
                <th className="py-3 px-4 text-right">Liên kết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-bold text-blue-700">{ev.code}</td>
                  <td className="py-3 px-3 font-medium text-slate-900">
                    <div className="flex items-center gap-2">
                      <FolderArchive className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{ev.title}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{ev.periodScope || "—"}</td>
                  <td className="py-3 px-3 text-slate-600">{ev.department?.name || "—"}</td>
                  <td className="py-3 px-3 text-slate-600">{ev.uploadedBy.fullName}</td>
                  <td className="py-3 px-3 text-center font-semibold">{ev._count.assessments}</td>
                  <td className="py-3 px-4 text-right">
                    {ev.referenceUrl ? (
                      <a
                        href={ev.referenceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                      >
                        Mở <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
