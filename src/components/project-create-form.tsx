"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { createProjectAction } from "@/app/actions";

interface CustomerOption {
  id: string;
  code: string;
  name: string;
}

interface ProvinceOption {
  code: number;
  name: string;
  shortCode: string;
  divisionType: string | null;
}

interface CommuneOption {
  code: number;
  name: string;
  divisionType: string | null;
}

interface AliasSuggestion {
  keyword: string;
  type: string;
  provinceCode: number;
  provinceName: string;
  provinceShortCode: string;
}

function CreatePrefillSync({
  onPrefill,
}: {
  onPrefill: (data: { name: string | null; customerId: string | null }) => void;
}) {
  const searchParams = useSearchParams();
  const shouldOpen = searchParams.get("newProject") === "1";
  const name = searchParams.get("name");
  const customerId = searchParams.get("customerId");
  useEffect(() => {
    if (shouldOpen) onPrefill({ name, customerId });
  }, [shouldOpen, name, customerId, onPrefill]);
  return null;
}

export function ProjectCreateForm({
  customers,
  provinces,
}: {
  customers: CustomerOption[];
  provinces: ProvinceOption[];
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [prefillName, setPrefillName] = useState("");
  const [prefillCustomerId, setPrefillCustomerId] = useState("");
  const [provinceCode, setProvinceCode] = useState<string>(
    provinces[0] ? String(provinces[0].code) : ""
  );
  const [communes, setCommunes] = useState<CommuneOption[]>([]);
  const [communeCode, setCommuneCode] = useState("");
  const [aliasQuery, setAliasQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AliasSuggestion[]>([]);

  const handlePrefill = useCallback(
    ({ name, customerId }: { name: string | null; customerId: string | null }) => {
      setOpen(true);
      if (name) setPrefillName(name);
      if (customerId && customers.some((c) => c.id === customerId)) {
        setPrefillCustomerId(customerId);
      }
    },
    [customers]
  );

  useEffect(() => {
    if (!provinceCode) {
      setCommunes([]);
      setCommuneCode("");
      return;
    }
    let cancelled = false;
    fetch(`/api/geo/communes?provinceCode=${provinceCode}`)
      .then((r) => r.json())
      .then((data: { communes?: CommuneOption[] }) => {
        if (cancelled) return;
        const list = data.communes ?? [];
        setCommunes(list);
        setCommuneCode(list[0] ? String(list[0].code) : "");
      })
      .catch(() => {
        if (!cancelled) setCommunes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [provinceCode]);

  useEffect(() => {
    const q = aliasQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/geo/alias?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((data: { suggestions?: AliasSuggestion[] }) => {
          setSuggestions(data.suggestions ?? []);
        })
        .catch(() => setSuggestions([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [aliasQuery]);

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createProjectAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Không thể tạo dự án");
      } else {
        setOpen(false);
      }
    });
  }

  return (
    <div>
      <Suspense fallback={null}>
        <CreatePrefillSync onPrefill={handlePrefill} />
      </Suspense>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
      >
        <Plus className="h-4 w-4" />
        <span>Tạo Dự án mới</span>
      </button>

      {open && (
        <form
          action={handleSubmit}
          className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Khởi tạo Hồ sơ Dự án Tưới Mới
            </h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-700"
            >
              Đóng
            </button>
          </div>

          {error && (
            <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tên dự án *
              </label>
              <input
                name="name"
                required
                value={prefillName}
                onChange={(e) => setPrefillName(e.target.value)}
                placeholder="VD: Hệ thống tưới cảnh quan Resort Hồ Tràm"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Phân khúc *
              </label>
              <select
                name="segment"
                defaultValue="LANDSCAPE"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="LANDSCAPE">Tưới Cảnh quan</option>
                <option value="AGRICULTURE">Tưới Nông nghiệp</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Khách hàng / Chủ đầu tư *
              </label>
              <select
                name="customerId"
                required
                value={prefillCustomerId || customers[0]?.id || ""}
                onChange={(e) => setPrefillCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Diện tích (m²)
              </label>
              <input
                name="totalAreaM2"
                type="number"
                min="0"
                defaultValue="1000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-emerald-700">
                Tìm nhanh theo tên cũ (Alias)
              </label>
              <input
                value={aliasQuery}
                onChange={(e) => setAliasQuery(e.target.value)}
                placeholder="VD: Thái Bình, Hải Dương, Thủ Đức..."
                className="w-full rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
              {suggestions.length > 0 && (
                <div className="mt-1 space-y-1 rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
                  {suggestions.map((s) => (
                    <button
                      key={`${s.provinceCode}-${s.type}-${s.keyword}`}
                      type="button"
                      onClick={() => {
                        setProvinceCode(String(s.provinceCode));
                        setAliasQuery(`${s.keyword} → ${s.provinceName}`);
                        setSuggestions([]);
                      }}
                      className="block w-full rounded px-2 py-1 text-left text-xs text-slate-700 hover:bg-emerald-50"
                    >
                      <strong>{s.keyword}</strong> ({s.type === "DISTRICT" ? "quận/huyện cũ" : "tỉnh cũ"}) →{" "}
                      <span className="text-emerald-700">{s.provinceName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tỉnh / Thành phố mới *
              </label>
              <select
                name="provinceCode"
                required
                value={provinceCode}
                onChange={(e) => setProvinceCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {provinces.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.shortCode} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Xã / Phường / Đặc khu *
              </label>
              <select
                name="communeCode"
                required
                value={communeCode}
                onChange={(e) => setCommuneCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {communes.length === 0 && <option value="">Đang tải...</option>}
                {communes.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Địa chỉ chi tiết (Số nhà / Đường / KCN / KĐT)
              </label>
              <input
                name="addressDetail"
                placeholder="VD: 145 Nguyễn Văn Hưởng, Khu đô thị Thảo Điền"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Vĩ độ GPS (Lat)
              </label>
              <input
                name="lat"
                type="number"
                step="any"
                placeholder="VD: 10.8038"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kinh độ GPS (Lng)
              </label>
              <input
                name="lng"
                type="number"
                step="any"
                placeholder="VD: 106.7336"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Bán kính công trình (m)
              </label>
              <input
                name="siteRadiusM"
                type="number"
                min="0"
                step="1"
                defaultValue="500"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Chỉ huy trưởng (PM)
              </label>
              <input
                name="pmName"
                placeholder="VD: Nguyễn Minh Tuấn"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Địa chỉ hiển thị cũ (tùy chọn, giữ tương thích)
              </label>
              <input
                name="siteAddress"
                placeholder="VD: Thảo Điền, TP. Thủ Đức, TP.HCM"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isPending ? "Đang lưu..." : "Lưu Hồ sơ Dự án"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
