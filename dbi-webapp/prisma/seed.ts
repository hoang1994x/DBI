import { PrismaClient, UserRole, AssessmentStatus, CapaActionType, CapaPriority, CapaStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import * as XLSX from "xlsx";
import path from "path";
import fs from "fs";

const prisma = new PrismaClient();

async function main() {
  console.log("🚀 Bắt đầu seed dữ liệu DBI Enterprise Toolkit vào MySQL...");

  // 1. Tạo phòng ban
  const deptData = [
    { code: "BAN_CDS", name: "Ban Chỉ đạo Chuyển đổi số", description: "Điều phối, phê duyệt lộ trình và chỉ tiêu DBI" },
    { code: "IT", name: "Phòng CNTT & Dữ liệu", description: "Hạ tầng, phần mềm, dữ liệu và an toàn thông tin" },
    { code: "QA", name: "Phòng Đảm bảo Chất lượng (QA)", description: "Kiểm tra chéo, tuân thủ GMP số và hồ sơ bằng chứng" },
    { code: "SX", name: "Khối Sản xuất & Nhà máy", description: "Vận hành sản xuất, nhà máy thông minh, OEE, SCADA" },
    { code: "KD", name: "Khối Kinh doanh & Khách hàng", description: "Khách hàng, thị trường và hiệu quả kinh doanh số" },
  ];

  const depts: Record<string, number> = {};
  for (const d of deptData) {
    const rec = await prisma.department.upsert({
      where: { code: d.code },
      update: { name: d.name, description: d.description },
      create: d,
    });
    depts[d.code] = rec.id;
  }

  // 2. Tạo tài khoản mẫu cho 5 vai trò
  const passwordHash = await bcrypt.hash("Dbi@2026", 10);
  const usersData: Array<{
    username: string;
    email: string;
    fullName: string;
    role: UserRole;
    deptCode: string;
  }> = [
    { username: "admin", email: "admin@dkpharma.local", fullName: "Nguyễn Văn An (Admin CĐS)", role: UserRole.ADMIN, deptCode: "BAN_CDS" },
    { username: "assessor_sx", email: "sx@dkpharma.local", fullName: "Trần Thị Bình (Đơn vị Sản xuất)", role: UserRole.ASSESSOR, deptCode: "SX" },
    { username: "assessor_it", email: "it@dkpharma.local", fullName: "Lê Minh Cường (Đơn vị CNTT)", role: UserRole.ASSESSOR, deptCode: "IT" },
    { username: "crosscheck_qa", email: "qa@dkpharma.local", fullName: "Phạm Thu Dung (QA Kiểm tra chéo)", role: UserRole.CROSS_CHECKER, deptCode: "QA" },
    { username: "reviewer_pmo", email: "pmo@dkpharma.local", fullName: "Hoàng Đức Anh (PMO Rà soát)", role: UserRole.REVIEWER, deptCode: "BAN_CDS" },
    { username: "approver_gd", email: "gd@dkpharma.local", fullName: "Đỗ Quốc Việt (Ban Giám đốc)", role: UserRole.APPROVER, deptCode: "BAN_CDS" },
  ];

  const users: Record<string, number> = {};
  for (const u of usersData) {
    const rec = await prisma.user.upsert({
      where: { username: u.username },
      update: { fullName: u.fullName, role: u.role, departmentId: depts[u.deptCode] },
      create: {
        username: u.username,
        email: u.email,
        fullName: u.fullName,
        passwordHash,
        role: u.role,
        departmentId: depts[u.deptCode],
      },
    });
    users[u.username] = rec.id;
  }

  // 3. Đọc 2 file Excel gốc
  const toolkitPath = path.resolve(process.cwd(), "..", "DBI_Enterprise_Toolkit.xlsx");
  const dkPharmaPath = path.resolve(process.cwd(), "..", "DBI_Enterprise_Toolkit_DK_Pharma1111.xlsx");

  if (!fs.existsSync(dkPharmaPath)) {
    throw new Error(`Không tìm thấy file: ${dkPharmaPath}`);
  }

  const wbToolkit = fs.existsSync(toolkitPath) ? XLSX.readFile(toolkitPath) : null;
  const wbDk = XLSX.readFile(dkPharmaPath);

  // 4. Tạo FrameworkVersion v2.0-DK-PHARMA
  const version = await prisma.frameworkVersion.upsert({
    where: { code: "v2.0-DK-PHARMA" },
    update: {
      name: "Bộ tiêu chí DBI DK Pharma (186 tiêu chí chuẩn hóa)",
      isActive: true,
    },
    create: {
      code: "v2.0-DK-PHARMA",
      name: "Bộ tiêu chí DBI DK Pharma (186 tiêu chí chuẩn hóa)",
      description: "Chuẩn hóa từ 250 tiêu chí gốc xuống 186 tiêu chí chấm, thang điểm 0-5, 10 trụ cột.",
      isActive: true,
    },
  });

  // 5. Import 10 Trụ cột từ Toolkit hoặc mặc định
  const defaultPillars = [
    { code: "CL", name: "Chiến lược và quản trị", weight: 15, description: "Mức độ định hướng, cam kết và quản trị chương trình chuyển đổi số." },
    { code: "KH", name: "Khách hàng và thị trường", weight: 10, description: "Mức độ số hóa trải nghiệm khách hàng, bán hàng, chăm sóc và kênh thị trường." },
    { code: "VH", name: "Vận hành và quy trình", weight: 15, description: "Mức độ số hóa quy trình nội bộ, vận hành liên phòng ban và tự động hóa." },
    { code: "CN", name: "Công nghệ và hạ tầng", weight: 12, description: "Mức độ sẵn sàng của hạ tầng CNTT, ứng dụng, tích hợp và vận hành hệ thống." },
    { code: "DL", name: "Dữ liệu và phân tích", weight: 13, description: "Mức độ quản trị dữ liệu, chất lượng dữ liệu, báo cáo và phân tích." },
    { code: "NS", name: "Nhân sự và văn hóa số", weight: 10, description: "Mức độ năng lực số, đào tạo, văn hóa cải tiến và tiếp nhận thay đổi." },
    { code: "AT", name: "An toàn thông tin và rủi ro", weight: 10, description: "Mức độ bảo vệ hệ thống, dữ liệu, tài khoản, sao lưu và ứng phó sự cố." },
    { code: "SF", name: "Nhà máy thông minh", weight: 8, description: "Mức độ số hóa sản xuất, bảo trì, thiết bị, OEE, SCADA, CMMS, MES." },
    { code: "GMP", name: "Tuân thủ GMP số", weight: 5, description: "Mức độ số hóa hồ sơ, quy trình, truy xuất, audit trail và tuân thủ trong dược phẩm." },
    { code: "BC", name: "Hiệu quả kinh doanh số", weight: 2, description: "Mức độ đo lường lợi ích, ROI, năng suất, chi phí và giá trị tạo ra từ chuyển đổi số." },
  ];

  let pillarRows = defaultPillars;
  if (wbToolkit && wbToolkit.Sheets["Danh mục trụ cột"]) {
    const rawPillars = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wbToolkit.Sheets["Danh mục trụ cột"],
      { range: 2 }
    );
    const parsed = rawPillars
      .filter((r) => r["Mã trụ cột"] && r["Tên trụ cột"])
      .map((r) => ({
        code: String(r["Mã trụ cột"]).trim(),
        name: String(r["Tên trụ cột"]).trim(),
        weight: Number(r["Trọng số (%)"] || 0),
        description: r["Mô tả"] ? String(r["Mô tả"]).trim() : "",
      }));
    if (parsed.length > 0) pillarRows = parsed;
  }

  const pillarByName: Record<string, number> = {};
  const pillarByCode: Record<string, number> = {};
  for (let i = 0; i < pillarRows.length; i++) {
    const p = pillarRows[i];
    const rec = await prisma.pillar.upsert({
      where: { versionId_code: { versionId: version.id, code: p.code } },
      update: { name: p.name, weight: p.weight, description: p.description, sortOrder: i + 1 },
      create: {
        versionId: version.id,
        code: p.code,
        name: p.name,
        weight: p.weight,
        description: p.description,
        sortOrder: i + 1,
      },
    });
    pillarByName[p.name.toLowerCase()] = rec.id;
    pillarByCode[p.code] = rec.id;
  }

  // 6. Import 186 Tiêu chí từ sheet "Danh mục" của DK_Pharma1111
  const criteriaSheet = wbDk.Sheets["Danh mục"];
  const rawCriteria = XLSX.utils.sheet_to_json<Record<string, unknown>>(criteriaSheet, { range: 2 });

  const existingCriteriaCount = await prisma.criterion.count({
    where: { pillar: { versionId: version.id } },
  });

  const createdCriteria: Array<{ id: number; code: string; pillarCode: string }> = [];

  if (existingCriteriaCount === 0) {
    let sortIdx = 1;
    for (const row of rawCriteria) {
      const code = row["Mã"] ? String(row["Mã"]).trim() : "";
      const pillarName = row["Trụ cột"] ? String(row["Trụ cột"]).trim() : "";
      const criterionName = row["Tiêu chí"] ? String(row["Tiêu chí"]).trim() : "";
      if (!code || !criterionName) continue;

      // Tìm pillarId theo tên hoặc prefix mã
      let pillarId = pillarByName[pillarName.toLowerCase()];
      let pillarCode = "";
      if (!pillarId) {
        const prefix = code.replace(/[0-9]/g, "");
        pillarId = pillarByCode[prefix];
        pillarCode = prefix;
      } else {
        pillarCode = Object.keys(pillarByCode).find((k) => pillarByCode[k] === pillarId) || "";
      }
      if (!pillarId) continue;

      const c = await prisma.criterion.create({
        data: {
          pillarId,
          code,
          groupName: row["Nhóm"] ? String(row["Nhóm"]).trim() : "Chung",
          name: criterionName,
          evidenceHint: row["Bằng chứng gợi ý"] ? String(row["Bằng chứng gợi ý"]).trim() : null,
          level0Desc: row["Mức 0"] ? String(row["Mức 0"]).trim() : null,
          level1Desc: row["Mức 1"] ? String(row["Mức 1"]).trim() : null,
          level2Desc: row["Mức 2"] ? String(row["Mức 2"]).trim() : null,
          level3Desc: row["Mức 3"] ? String(row["Mức 3"]).trim() : null,
          level4Desc: row["Mức 4"] ? String(row["Mức 4"]).trim() : null,
          level5Desc: row["Mức 5"] ? String(row["Mức 5"]).trim() : null,
          sortOrder: sortIdx++,
        },
      });
      createdCriteria.push({ id: c.id, code: c.code, pillarCode });
    }
    console.log(`✅ Đã import ${createdCriteria.length} tiêu chí từ DK_Pharma1111.`);
  } else {
    const list = await prisma.criterion.findMany({
      where: { pillar: { versionId: version.id } },
      include: { pillar: true },
      orderBy: { sortOrder: "asc" },
    });
    for (const c of list) {
      createdCriteria.push({ id: c.id, code: c.code, pillarCode: c.pillar.code });
    }
    console.log(`ℹ️ Đã có sẵn ${createdCriteria.length} tiêu chí trong DB.`);
  }

  // 7. Import Nhật ký rà soát (250 mã gốc -> mã chấm)
  const mappingCount = await prisma.criterionMapping.count();
  if (mappingCount === 0 && wbDk.Sheets["Nhật ký rà soát"]) {
    const rawMappings = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wbDk.Sheets["Nhật ký rà soát"],
      { range: 2 }
    );
    const batch = rawMappings
      .filter((r) => r["Mã gốc"] && r["Mã chấm"])
      .map((r) => ({
        originalCode: String(r["Mã gốc"]).trim(),
        mappedCode: String(r["Mã chấm"]).trim(),
        decision: r["Quyết định đề xuất"] ? String(r["Quyết định đề xuất"]).trim() : "Giữ nội dung",
        originalContent: r["Nội dung gốc"] ? String(r["Nội dung gốc"]).trim() : null,
        reviewedContent: r["Nội dung sau rà soát"] ? String(r["Nội dung sau rà soát"]).trim() : null,
        reason: r["Lý do"] ? String(r["Lý do"]).trim() : null,
      }));
    if (batch.length > 0) {
      await prisma.criterionMapping.createMany({ data: batch });
      console.log(`✅ Đã import ${batch.length} dòng ánh xạ từ Nhật ký rà soát.`);
    }
  }

  // 8. Tạo 1 Đợt đánh giá mẫu Q4/2026 & phân công toàn bộ 186 tiêu chí
  const existingCycle = await prisma.assessmentCycle.findUnique({
    where: { code: "DBI-2026-Q4" },
  });

  if (!existingCycle && createdCriteria.length > 0) {
    const cycle = await prisma.assessmentCycle.create({
      data: {
        code: "DBI-2026-Q4",
        name: "Đánh giá Hiện trạng Chuyển đổi số DK Pharma Q4/2026",
        scope: "Toàn công ty & Nhà máy GMP",
        cutoffDate: new Date("2026-12-31"),
        evidencePeriod: "01/01/2026 - 30/11/2026",
        versionId: version.id,
        status: "OPEN",
        approvalLevels: 2,
        targetPhases: {
          "2027": 3.2,
          "2030": 4.2,
        },
        createdById: users["admin"],
      },
    });

    // Tạo 2 bằng chứng mẫu
    const ev1 = await prisma.evidence.create({
      data: {
        code: "BC001",
        title: "Quyết định ban hành Chiến lược CĐS 2026-2030",
        periodScope: "2026-2030",
        referenceUrl: "https://dms.dkpharma.local/docs/QD-CDS-2026.pdf",
        departmentId: depts["BAN_CDS"],
        dataDate: new Date("2026-03-15"),
        notes: "Đã được HĐQT phê duyệt chính thức",
        uploadedById: users["assessor_it"],
      },
    });

    const ev2 = await prisma.evidence.create({
      data: {
        code: "BC002",
        title: "Báo cáo OEE & Nhật ký SCADA Dây chuyền 1",
        periodScope: "Q3-Q4/2026",
        referenceUrl: "https://mes.dkpharma.local/reports/oee-line1",
        departmentId: depts["SX"],
        dataDate: new Date("2026-10-20"),
        notes: "Dữ liệu xuất từ hệ thống giám sát nhà máy",
        uploadedById: users["assessor_sx"],
      },
    });

    for (let i = 0; i < createdCriteria.length; i++) {
      const c = createdCriteria[i];
      const isPlant = ["SF", "GMP", "VH"].includes(c.pillarCode);
      const assessorId = isPlant ? users["assessor_sx"] : users["assessor_it"];

      const assignment = await prisma.criterionAssignment.create({
        data: {
          cycleId: cycle.id,
          criterionId: c.id,
          assessorId,
          crossCheckerId: users["crosscheck_qa"],
          reviewerId: users["reviewer_pmo"],
          approverL1Id: users["approver_gd"],
          approverL2Id: users["admin"],
          dueDate: new Date("2026-12-20"),
        },
      });

      // Tạo dữ liệu mẫu cho 10 tiêu chí đầu tiên ở các trạng thái khác nhau
      let status: AssessmentStatus = AssessmentStatus.DRAFT;
      let selfScore: number | null = null;
      let crossCheckScore: number | null = null;
      let finalScore: number | null = null;
      const target2027: number | null = 3;
      const target2030: number | null = 4;
      let gap2027: number | null = null;
      let gap2030: number | null = null;
      let lockedAt: Date | null = null;

      if (i < 4) {
        status = AssessmentStatus.LOCKED;
        selfScore = 3;
        crossCheckScore = 3;
        finalScore = 3;
        gap2027 = target2027 - finalScore;
        gap2030 = target2030 - finalScore;
        lockedAt = new Date();
      } else if (i >= 4 && i < 7) {
        status = AssessmentStatus.CROSS_CHECKED;
        selfScore = 2;
        crossCheckScore = 2;
      } else if (i >= 7 && i < 10) {
        status = AssessmentStatus.SUBMITTED;
        selfScore = 2;
      }

      const assessment = await prisma.assessment.create({
        data: {
          assignmentId: assignment.id,
          cycleId: cycle.id,
          criterionId: c.id,
          applicableScope: "Toàn công ty",
          selfScore,
          crossCheckScore,
          finalScore,
          status,
          target2027,
          target2030,
          gap2027,
          gap2030,
          lockedAt,
          lastUpdatedById: selfScore !== null ? assessorId : null,
        },
      });

      if (i < 10) {
        const evId = isPlant ? ev2.id : ev1.id;
        await prisma.assessmentEvidence.create({
          data: { assessmentId: assessment.id, evidenceId: evId },
        });
        await prisma.assessmentLog.create({
          data: {
            assessmentId: assessment.id,
            actorId: assessorId,
            actorRole: UserRole.ASSESSOR,
            action: "SUBMIT_SELF_ASSESSMENT",
            fromStatus: AssessmentStatus.DRAFT,
            toStatus: AssessmentStatus.SUBMITTED,
            newSelfScore: selfScore,
            comment: "Đã tự chấm điểm và đính kèm bằng chứng kiểm chứng.",
          },
        });
      }

      if (i < 4) {
        await prisma.assessmentLog.create({
          data: {
            assessmentId: assessment.id,
            actorId: users["approver_gd"],
            actorRole: UserRole.APPROVER,
            action: "APPROVE_FINAL",
            fromStatus: AssessmentStatus.REVIEWED,
            toStatus: AssessmentStatus.LOCKED,
            newFinalScore: finalScore,
            comment: "Phê duyệt chốt điểm hiện trạng đợt Q4/2026.",
          },
        });
      }
    }

    // Tạo 2 hành động khắc phục (CAPA) mẫu
    await prisma.capaAction.create({
      data: {
        code: "CAPA-2026-001",
        cycleId: cycle.id,
        criterionId: createdCriteria[4].id,
        title: "Chuẩn hóa quy trình đồng bộ dữ liệu kho & sản xuất lên ERP",
        description: "Xử lý sai lệch dữ liệu tồn kho giữa phân xưởng và kế toán trước kỳ đánh giá Q2/2027.",
        actionType: CapaActionType.DATA_FIX,
        priority: CapaPriority.CRITICAL,
        ownerId: users["assessor_it"],
        targetDate: new Date("2027-03-30"),
        kpi: "100% phiếu xuất nhập đồng bộ real-time, sai lệch < 0.1%",
        budget: "150.000.000 VNĐ",
        status: CapaStatus.IN_PROGRESS,
        createdById: users["reviewer_pmo"],
      },
    });

    await prisma.capaAction.create({
      data: {
        code: "CAPA-2026-002",
        cycleId: cycle.id,
        criterionId: createdCriteria[5].id,
        title: "Ban hành SOP lưu trữ hồ sơ lô điện tử đạt chuẩn GMP",
        description: "Số hóa nhật ký vận hành máy và audit trail theo quy định EU-GMP Annex 11.",
        actionType: CapaActionType.PROCESS_SOP,
        priority: CapaPriority.HIGH,
        ownerId: users["assessor_sx"],
        targetDate: new Date("2027-05-15"),
        kpi: "100% dây chuyền chính áp dụng e-Logbook",
        budget: "220.000.000 VNĐ",
        status: CapaStatus.PLANNED,
        createdById: users["admin"],
      },
    });

    console.log("✅ Đã khởi tạo Đợt đánh giá mẫu DBI-2026-Q4 cùng 186 phiếu phân công & CAPA.");
  }

  console.log("🎉 Hoàn tất seed dữ liệu!");
}

main()
  .catch((e) => {
    console.error("❌ Lỗi seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
