import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getDbiSummaryData } from "@/lib/dbi-summary";
import { STANDARD_LEVEL_RUBRIC } from "@/lib/user-evaluation";

function jsonContent(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorContent(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

/**
 * Create a standard Model Context Protocol (MCP) server for the DK Pharma
 * Digital Capability Assessment (DBI) platform.
 */
export function createDbiMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "dkpharma-dbi-mcp",
      version: "1.0.0",
    },
    {
      capabilities: {
        logging: {},
      },
    }
  );

  // 1. Tool: list_cycles
  server.registerTool(
    "list_cycles",
    {
      title: "Danh sách Đợt đánh giá DBI",
      description:
        "Liệt kê các đợt đánh giá năng lực chuyển đổi số (DBI) hiện có trong hệ thống kèm mã đợt, trạng thái và số tiêu chí.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const cycles = await prisma.assessmentCycle.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          code: true,
          name: true,
          scope: true,
          status: true,
          evidencePeriod: true,
          version: { select: { code: true, name: true } },
          _count: { select: { assessments: true, capas: true } },
        },
      });
      return jsonContent({ cycles });
    }
  );

  // 2. Tool: get_dbi_overview
  server.registerTool(
    "get_dbi_overview",
    {
      title: "Tổng quan Điểm & Trụ cột DBI",
      description:
        "Lấy điểm DBI hiện trạng, mức trưởng thành, trọng số/điểm trung bình từng trụ cột và top tiêu chí ưu tiên khắc phục của một đợt đánh giá (mặc định đợt mới nhất).",
      inputSchema: {
        cycleCode: z
          .string()
          .trim()
          .optional()
          .describe("Mã đợt đánh giá (VD: DBI-2026-Q4). Bỏ trống để lấy đợt mới nhất."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ cycleCode }) => {
      const data = await getDbiSummaryData({ cycleCode: cycleCode || undefined });
      if (!data.cycle || !data.summary) {
        return errorContent(
          cycleCode
            ? `Không tìm thấy đợt đánh giá có mã "${cycleCode}".`
            : "Hệ thống chưa có đợt đánh giá nào."
        );
      }

      return jsonContent({
        cycle: data.cycle,
        summary: data.summary,
        pillars: data.pillars.map((p) => ({
          code: p.code,
          name: p.name,
          weight: p.weight,
          totalCriteria: p.totalCriteria,
          applicableCount: p.applicableCount,
          avgSelf: p.avgSelf,
          avgFinal: p.avgFinal,
          avgTarget2027: p.avgTarget2027,
          avgTarget2030: p.avgTarget2030,
        })),
        topGaps: data.topGaps,
      });
    }
  );

  // 3. Tool: get_pillar_progress
  server.registerTool(
    "get_pillar_progress",
    {
      title: "Tiến độ Nhân sự theo Trụ cột",
      description:
        "Thống kê tiến độ đánh giá của nhân sự được phân công theo từng Trụ cột: tổng nhân sự được giao, đã hoàn tất, đang làm dở và chưa đánh giá.",
      inputSchema: {
        cycleCode: z
          .string()
          .trim()
          .optional()
          .describe("Mã đợt đánh giá (mặc định đợt mới nhất)."),
        pillarCode: z
          .string()
          .trim()
          .optional()
          .describe("Lọc theo mã trụ cột (VD: CL, KH, VH, CN, DL, AT, GMP)."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ cycleCode, pillarCode }) => {
      const data = await getDbiSummaryData({ cycleCode: cycleCode || undefined });
      if (!data.cycle) {
        return errorContent("Không tìm thấy đợt đánh giá phù hợp.");
      }

      const normalizedCode = pillarCode?.toUpperCase();
      const filteredPillars = normalizedCode
        ? data.pillars.filter((p) => p.code.toUpperCase() === normalizedCode)
        : data.pillars;

      if (normalizedCode && filteredPillars.length === 0) {
        return errorContent(`Không tìm thấy trụ cột có mã "${pillarCode}".`);
      }

      return jsonContent({
        cycle: { id: data.cycle.id, code: data.cycle.code, name: data.cycle.name },
        totals: {
          totalAssignedSlots: filteredPillars.reduce((s, p) => s + p.assignedUsersCount, 0),
          completedSlots: filteredPillars.reduce((s, p) => s + p.completedUsersCount, 0),
          inProgressSlots: filteredPillars.reduce((s, p) => s + p.inProgressUsersCount, 0),
          notStartedSlots: filteredPillars.reduce((s, p) => s + p.notStartedUsersCount, 0),
        },
        pillars: filteredPillars.map((p) => ({
          code: p.code,
          name: p.name,
          totalCriteria: p.totalCriteria,
          assignedUsersCount: p.assignedUsersCount,
          completedUsersCount: p.completedUsersCount,
          inProgressUsersCount: p.inProgressUsersCount,
          notStartedUsersCount: p.notStartedUsersCount,
          pendingUsersCount: p.pendingUsersCount,
        })),
      });
    }
  );

  // 4. Tool: list_pending_personnel
  server.registerTool(
    "list_pending_personnel",
    {
      title: "Danh sách Nhân sự Chưa hoàn tất Đánh giá",
      description:
        "Tra cứu chi tiết những nhân sự được phân công nhưng chưa đánh giá hoặc đang làm dở theo từng Trụ cột (kèm mã NV, họ tên, phòng ban và tiến độ).",
      inputSchema: {
        cycleCode: z
          .string()
          .trim()
          .optional()
          .describe("Mã đợt đánh giá (mặc định đợt mới nhất)."),
        pillarCode: z
          .string()
          .trim()
          .optional()
          .describe("Lọc theo mã trụ cột (VD: CL, GMP). Bỏ trống để xem tất cả trụ cột."),
        state: z
          .enum(["ALL", "NOT_STARTED", "IN_PROGRESS"])
          .optional()
          .default("ALL")
          .describe("ALL = tất cả còn thiếu; NOT_STARTED = chưa chấm câu nào; IN_PROGRESS = đang làm dở."),
        departmentCode: z
          .string()
          .trim()
          .optional()
          .describe("Lọc theo mã phòng ban."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ cycleCode, pillarCode, state, departmentCode }) => {
      const data = await getDbiSummaryData({ cycleCode: cycleCode || undefined });
      if (!data.cycle) {
        return errorContent("Không tìm thấy đợt đánh giá phù hợp.");
      }

      const normPillar = pillarCode?.toUpperCase();
      const normDept = departmentCode?.toUpperCase();

      const pillars = (
        normPillar
          ? data.pillars.filter((p) => p.code.toUpperCase() === normPillar)
          : data.pillars
      ).map((p) => {
        const users = p.pendingUsers.filter((u) => {
          if (state !== "ALL" && u.state !== state) return false;
          if (normDept && u.departmentCode?.toUpperCase() !== normDept) return false;
          return true;
        });
        return {
          pillarCode: p.code,
          pillarName: p.name,
          pendingCount: users.length,
          users,
        };
      });

      return jsonContent({
        cycle: { id: data.cycle.id, code: data.cycle.code, name: data.cycle.name },
        filter: { pillarCode: normPillar || "ALL", state, departmentCode: normDept || "ALL" },
        totalPendingEntries: pillars.reduce((s, p) => s + p.pendingCount, 0),
        pillars,
      });
    }
  );

  // 5. Tool: get_pillar_criteria
  server.registerTool(
    "get_pillar_criteria",
    {
      title: "Chi tiết Tiêu chí trong Trụ cột",
      description:
        "Xem danh sách tiêu chí của một Trụ cột cụ thể trong đợt đánh giá kèm điểm tổng hợp, trạng thái và số nhân sự đã chấm / được giao.",
      inputSchema: {
        pillarCode: z
          .string()
          .trim()
          .min(1)
          .describe("Mã trụ cột cần xem (VD: CL, KH, VH, CN, DL, AT, GMP)."),
        cycleCode: z
          .string()
          .trim()
          .optional()
          .describe("Mã đợt đánh giá (mặc định đợt mới nhất)."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ pillarCode, cycleCode }) => {
      const cycle = cycleCode
        ? await prisma.assessmentCycle.findFirst({ where: { code: cycleCode } })
        : await prisma.assessmentCycle.findFirst({ orderBy: { createdAt: "desc" } });

      if (!cycle) {
        return errorContent("Không tìm thấy đợt đánh giá.");
      }

      const normPillar = pillarCode.toUpperCase();
      const assessments = await prisma.assessment.findMany({
        where: {
          cycleId: cycle.id,
          criterion: {
            pillar: { isActive: true, code: normPillar },
          },
        },
        select: {
          id: true,
          status: true,
          selfScore: true,
          selfScoreWeighted: true,
          finalScore: true,
          criterion: {
            select: {
              code: true,
              groupName: true,
              name: true,
              pillar: { select: { code: true, name: true } },
            },
          },
          selfAssessments: {
            select: { status: true, score: true },
          },
        },
        orderBy: { criterion: { sortOrder: "asc" } },
      });

      if (assessments.length === 0) {
        return errorContent(`Không tìm thấy tiêu chí nào cho trụ cột "${normPillar}".`);
      }

      return jsonContent({
        cycle: { id: cycle.id, code: cycle.code, name: cycle.name },
        pillar: assessments[0].criterion.pillar,
        criteriaCount: assessments.length,
        criteria: assessments.map((a) => {
          const assigned = a.selfAssessments.length;
          const submitted = a.selfAssessments.filter(
            (s) => s.status === "SUBMITTED" || s.status === "PROPOSED_NA"
          ).length;
          return {
            code: a.criterion.code,
            groupName: a.criterion.groupName,
            name: a.criterion.name,
            status: a.status,
            selfScore: a.selfScoreWeighted ?? a.selfScore,
            finalScore: a.finalScore,
            assignedAssessors: assigned,
            submittedAssessors: submitted,
          };
        }),
      });
    }
  );

  // Resource 1: Standard 0-5 Rubric
  server.registerResource(
    "dbi-rubric-levels",
    "dbi://rubric/levels",
    {
      title: "Thang điểm chuẩn DBI (0–5)",
      description: "Định nghĩa chuẩn 6 mức điểm trưởng thành chuyển đổi số từ 0 (Không có) đến 5 (Tối ưu).",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(STANDARD_LEVEL_RUBRIC, null, 2),
        },
      ],
    })
  );

  // Resource 2: Latest DBI Overview Snapshot
  server.registerResource(
    "dbi-latest-overview",
    "dbi://overview/latest",
    {
      title: "Tổng quan Đợt đánh giá DBI mới nhất",
      description: "Snapshot JSON gồm điểm DBI hiện trạng, trụ cột và thống kê nhân sự chưa hoàn tất.",
      mimeType: "application/json",
    },
    async (uri) => {
      const data = await getDbiSummaryData();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(data, null, 2),
          },
        ],
      };
    }
  );

  // Prompt: Follow-up Report Template
  server.registerPrompt(
    "pending_followup_brief",
    {
      title: "Tổng hợp đôn đốc nhân sự chưa đánh giá",
      description: "Tạo báo cáo ngắn gọn theo từng trụ cột liệt kê nhân sự chưa hoàn tất đánh giá DBI.",
      argsSchema: {
        pillarCode: z
          .string()
          .optional()
          .describe("Mã trụ cột muốn tập trung (bỏ trống để kiểm tra toàn bộ)."),
      },
    },
    ({ pillarCode }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: pillarCode
              ? `Hãy gọi tool get_pillar_progress và list_pending_personnel cho trụ cột "${pillarCode}", sau đó tổng hợp danh sách nhân sự chưa đánh giá hoặc đang làm dở theo từng phòng ban kèm ghi chú đôn đốc ngắn gọn.`
              : "Hãy gọi tool get_dbi_overview, get_pillar_progress và list_pending_personnel để tổng hợp tình hình đánh giá DBI hiện tại và liệt kê các nhân sự/trụ cột còn thiếu cần đôn đốc.",
          },
        },
      ],
    })
  );

  return server;
}
