import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatVnd } from "@/lib/format";
import { canAccessProject } from "@/lib/project-access";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
};

export default async function ClaimPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/print/claim/${id}`);
  const claim = await prisma.expenseClaim.findUnique({
    where: { id },
    include: {
      wallet: { include: { user: { select: { name: true, role: true } } } },
      category: true,
      project: {
        include: {
          customer: { select: { name: true } },
          province: { select: { name: true } },
          commune: { select: { name: true } },
        },
      },
    },
  });
  if (!claim) notFound();
  if (!(await canAccessProject(session.user, claim.projectId))) notFound();
  const address = [claim.project.addressDetail ?? claim.project.siteAddress, claim.project.commune?.name, claim.project.province?.name]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mx-auto max-w-[760px] bg-white p-6 text-slate-900 print:p-0">
      <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <Link href="/wallet" className="text-xs font-semibold text-slate-600 hover:text-slate-900">← Quay lại Ví tạm ứng</Link>
        <PrintButton />
      </div>
      <header className="border-b-2 border-slate-900 pb-3">
        <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">ERPIRR — Đề nghị hoàn ứng / thanh toán chi phí</p>
        <h1 className="mt-1 text-xl font-bold">PHIẾU ĐỀ NGHỊ THANH TOÁN CHI PHÍ</h1>
        <p className="mt-1 text-sm">Số phiếu: <strong>{claim.claimNo}</strong> · Ngày {formatDateVi(claim.createdAt)}</p>
      </header>
      <table className="mt-4 w-full border-collapse text-sm">
        <tbody>
          <tr>
            <td className="w-44 border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Người đề nghị</td>
            <td className="border border-slate-300 px-3 py-2">{claim.wallet.user.name}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Dự án</td>
            <td className="border border-slate-300 px-3 py-2">
              <strong>{claim.project.code} — {claim.project.name}</strong>
              <p className="text-xs text-slate-500">{address || "—"}</p>
            </td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Ngày chi / Nội dung</td>
            <td className="border border-slate-300 px-3 py-2">{formatDateVi(claim.expenseDate)} · {claim.description}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Nhóm chi phí</td>
            <td className="border border-slate-300 px-3 py-2">{claim.category.code} — {claim.category.name}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Số tiền đề nghị</td>
            <td className="border border-slate-300 px-3 py-2 text-base font-bold">{formatVnd(claim.amount)}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Chứng từ đính kèm</td>
            <td className="border border-slate-300 px-3 py-2">{claim.receiptPath ? "Có chứng từ điện tử trên hệ thống" : "Không có"}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Trạng thái</td>
            <td className="border border-slate-300 px-3 py-2">
              {STATUS_LABELS[claim.status] ?? claim.status}
              {claim.approvedBy ? ` · Duyệt bởi ${claim.approvedBy} (${claim.approvedAt ? formatDateVi(claim.approvedAt) : ""})` : ""}
              {claim.rejectReason ? ` · Lý do từ chối: ${claim.rejectReason}` : ""}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
        <div>
          <p className="font-semibold">NGƯỜI ĐỀ NGHỊ</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1">{claim.wallet.user.name}</p>
        </div>
        <div>
          <p className="font-semibold">QUẢN LÝ DỰ ÁN / CHỈ HUY</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1 text-slate-500">Chưa ký</p>
        </div>
        <div>
          <p className="font-semibold">GIÁM ĐỐC / KẾ TOÁN DUYỆT</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1">{claim.approvedBy ?? "Chưa duyệt"}</p>
        </div>
      </div>
      <footer className="mt-8 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-400">
        ERPIRR · In từ hệ thống ngày {formatDateVi(new Date())} · {claim.claimNo}
      </footer>
    </div>
  );
}
