import { request } from "./auth";

let facilityId: string | null = null;
export function setFacility(id: string | null): void { facilityId = id || null; }
export function getFacility(): string | null { return facilityId; }
function headers(): Record<string,string> { return facilityId ? { "X-Facility-Id": facilityId } : {}; }

export interface Facility { facility_id: string; facility_code: string; facility_name: string; facility_type: string; operating_status: string; }
export interface InternalReport { period_start: string; period_end: string; facility_id: string | null; jurisdiction: string; scope: string; submission_status: string; mapping_status: string; missing_mappings: string[]; opd: Record<string, unknown>; lab: unknown[]; imaging: unknown[]; pharmacy: unknown[]; ambulance: unknown[]; }
export interface EyeExam { exam_id: string; exam_date: string; laterality_focus?: string; signed_at?: string | null; facility_id?: string | null; }
export interface OpticalPrescription { prescription_id: string; workflow_status: string; prescription_type: string; version: number; facility_id?: string | null; }
export interface OpticalDevice { device_id: string; sku: string; device_type: string; lot_number: string | null; quantity_on_hand: number; }

export function facilities(): Promise<Facility[]> { return request("/api/facilities"); }
export function internalReport(start: string, end: string, jurisdiction: string): Promise<InternalReport> {
  const params = new URLSearchParams({ period_start: start, period_end: end, jurisdiction });
  return request(`/api/reporting/mtuha?${params.toString()}`, { headers: headers() });
}
export function createReportSnapshot(start: string, end: string, jurisdiction: string): Promise<{ report_id: string; workflow_status: string }> {
  return request("/api/reporting/mtuha/snapshots", { method: "POST", headers: headers(), body: JSON.stringify({ period_start: start, period_end: end, jurisdiction }) });
}
export function eyeExams(patient: string): Promise<EyeExam[]> { return request(`/api/eye-exams?${new URLSearchParams({ patient_id: patient })}`, { headers: headers() }); }
export function createEyeExam(input: Record<string, unknown>): Promise<EyeExam> { return request("/api/eye-exams", { method: "POST", headers: headers(), body: JSON.stringify(input) }); }
export function opticalPrescriptions(patient: string): Promise<OpticalPrescription[]> { return request(`/api/optical-prescriptions?${new URLSearchParams({ patient_id: patient })}`, { headers: headers() }); }
export function createOpticalPrescription(input: Record<string, unknown>): Promise<OpticalPrescription> { return request("/api/optical-prescriptions", { method: "POST", headers: headers(), body: JSON.stringify(input) }); }
export function transitionPrescription(id: string, action: "review" | "sign" | "issue" | "cancel" | "expire", reason?: string): Promise<OpticalPrescription> { return request(`/api/optical-prescriptions/${id}/${action}`, { method: "POST", headers: headers(), body: JSON.stringify(reason ? { reason } : {}) }); }
export function opticalDevices(): Promise<OpticalDevice[]> { return request("/api/optical-prescriptions/devices", { headers: headers() }); }
export function dispenseOpticalPrescription(id: string, input: Record<string, unknown>): Promise<Record<string, unknown>> { return request(`/api/optical-prescriptions/${id}/dispense`, { method: "POST", headers: headers(), body: JSON.stringify(input) }); }
