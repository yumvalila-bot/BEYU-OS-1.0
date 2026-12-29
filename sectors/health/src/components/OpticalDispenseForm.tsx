import { useEffect, useState } from "react";
import { opticalDevices, type OpticalDevice } from "../services/health-api";

interface Props { onDispense: (input: Record<string, unknown>) => void; busy: boolean; }

export function OpticalDispenseForm({ onDispense, busy }: Props) {
  const [devices, setDevices] = useState<OpticalDevice[]>([]);
  const [device, setDevice] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let active = true;
    void opticalDevices().then((rows) => { if (active) setDevices(rows); }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Optical inventory unavailable"); });
    return () => { active = false; };
  }, []);
  const selected = devices.find((item) => item.device_id === device);
  return <div className="mt-3 border-t border-slate-200 pt-3"><h3 className="text-xs font-semibold text-navy-800">Dispense linked device</h3><label className="mt-2 block text-xs text-slate-600">Available device<select value={device} onChange={(e) => { setDevice(e.target.value); setKey(crypto.randomUUID()); }} className="mt-1 w-full rounded border border-slate-200 p-2"><option value="">Select an authorized facility device</option>{devices.map((item) => <option key={item.device_id} value={item.device_id}>{item.sku} · {item.quantity_on_hand} available{item.lot_number ? ` · ${item.lot_number}` : ""}</option>)}</select></label><label className="mt-2 block text-xs text-slate-600">Quantity<input type="number" min="1" max={selected?.quantity_on_hand ?? undefined} value={quantity} onChange={(e) => { setQuantity(Number(e.target.value)); setKey(crypto.randomUUID()); }} className="mt-1 w-full rounded border border-slate-200 p-2" /></label><label className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />I verified the prescription, device and lot for this patient.</label><button disabled={busy || !device || !selected?.lot_number || !verified || !Number.isInteger(quantity) || quantity < 1 || (selected !== undefined && quantity > selected.quantity_on_hand)} onClick={() => onDispense({ device_id: device, quantity, prescriptionValid: true, deviceLinked: true, deviceTraceable: Boolean(selected?.lot_number), dispensingVerified: verified, idempotency_key: key })} className="btn-outline mt-3 text-xs disabled:opacity-50">Record dispensing</button>{error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}<p className="mt-2 text-xs text-slate-500">Operational stock only; external device regulatory verification is not performed.</p></div>;
}
