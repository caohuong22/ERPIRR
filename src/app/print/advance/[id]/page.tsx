import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateVi, formatVnd } from "@/lib/format";
import { canAccessProject } from "@/lib/project-access";
import { ROLE_LABELS } from "@/lib/roles";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Từ chối",
  DISBURSED: "Đã giải ngân",
};

export default async function AdvancePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/print/advance/${id}`);
  const advance = await prisma.cashAdvanceRequest.findUnique({
    where: { id },
    include: {
      wallet: { include: { user: { select: { name: true, role: true } } } },
      project: {
        include: {
          customer: { select: { name: true } },
          province: { select: { name: true } },
          commune: { select: { name: true } },
        },
      },
    },
  });
  if (!advance) notFound();
  if (!(await canAccessProject(session.user, advance.projectId))) notFound();
  const address = [advance.project.addressDetail ?? advance.project.siteAddress, advance.project.commune?.name, advance.project.province?.name]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mx-auto max-w-[760px] bg-white p-6 text-slate-900 print:p-0">
      <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <Link href="/wallet" className="text-xs font-semibold text-slate-600 hover:text-slate-900">← Quay lại Ví tạm ứng</Link>
        <PrintButton />
      </div>
      <header className="border-b-2 border-slate-900 pb-3">
        <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">ERPIRR — Đề nghị tạm ứng</p>
        <h1 className="mt-1 text-xl font-bold">GIẤY ĐỀ NGHỊ TẠM ỨNG</h1>
        <p className="mt-1 text-sm">Số phiếu: <strong>{advance.requestNo}</strong> · Ngày {formatDateVi(advance.createdAt)}</p>
      </header>
      <table className="mt-4 w-full border-collapse text-sm">
        <tbody>
          <tr>
            <td className="w-44 border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Người đề nghị</td>
            <td className="border border-slate-300 px-3 py-2">{advance.wallet.user.name} — {ROLE_LABELS[advance.wallet.user.role] ?? advance.wallet.user.role}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Dự án</td>
            <td className="border border-slate-300 px-3 py-2"><strong>{advance.project.code} — {advance.project.name}</strong><p className="text-xs text-slate-500">{address || "—"}</p></td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Số tiền tạm ứng</td>
            <td className="border border-slate-300 px-3 py-2 text-base font-bold">{formatVnd(advance.amount)}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Mục đích</td>
            <td className="border border-slate-300 px-3 py-2">{advance.purpose}</td>
          </tr>
          <tr>
            <td className="border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold">Trạng thái</td>
            <td className="border border-slate-300 px-3 py-2">
              {STATUS_LABELS[advance.status] ?? advance.status}
              {advance.approvedBy ? ` · Duyệt bởi ${advance.approvedBy} (${advance.approvedAt ? formatDateVi(advance.approvedAt) : ""})` : ""}
              {advance.disbursedBy ? ` · Giải ngân bởi ${advance.disbursedBy}` : ""}
              {advance.rejectReason ? ` · Lý do từ chối: ${advance.rejectReason}` : ""}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
        <div>
          <p className="font-semibold">NGƯỜI ĐỀ NGHỊ</p>
          <p className="text-[11px] text-slate-500">(Ký, ghi rõ họ tên)</p>
          <div className="h-20" />
          <p className="border-t border-slate-400 pt-1">{advance.wallet.user.name}</p>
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
          <p className="border-t border-slate-400 pt-1">{advance.approvedBy ?? "Chưa duyệt"}</p>
        </div>
      </div>
      <footer className="mt-8 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-400">
        ERPIRR · In từ hệ thống ngày {formatDateVi(new Date())} · {advance.requestNo}
      </footer>
    </div>
  );
}
