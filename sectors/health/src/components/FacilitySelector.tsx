import { useEffect, useState } from "react";
import { facilities, getFacility, setFacility, type Facility } from "../services/health-api";

export function FacilitySelector() {
  const [items,setItems] = useState<Facility[]>([]); const [selected,setSelected] = useState(getFacility() ?? ""); const [error,setError] = useState("");
  useEffect(() => { let active = true; void facilities().then((rows) => { if (active) setItems(rows); }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Facility lookup unavailable"); }); return () => { active = false; }; }, []);
  return <div className="card p-4"><label htmlFor="facility-scope" className="block text-xs font-semibold text-navy-800">Facility context</label><select id="facility-scope" value={selected} onChange={(e) => { setSelected(e.target.value); setFacility(e.target.value || null); }} className="mt-2 w-full rounded-lg border border-slate-200 p-2 text-sm"><option value="">Tenant scope (no facility selected)</option>{items.map((f) => <option key={f.facility_id} value={f.facility_id}>{f.facility_name} · {f.facility_code}</option>)}</select><p className="mt-2 text-xs text-slate-500">Selections are verified by the server; clinical signatures require an authorized facility.</p>{error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}</div>;
}
