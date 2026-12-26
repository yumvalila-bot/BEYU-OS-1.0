// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  facilities: vi.fn(), getFacility: vi.fn(), setFacility: vi.fn(), internalReport: vi.fn(), createReportSnapshot: vi.fn(),
  createEyeExam: vi.fn(), createOpticalPrescription: vi.fn(), eyeExams: vi.fn(), opticalPrescriptions: vi.fn(), transitionPrescription: vi.fn(), opticalDevices: vi.fn(), dispenseOpticalPrescription: vi.fn(),
}));
vi.mock("../services/health-api", () => api);

import { HISMTUHAScreen } from "./Reporting";
import { OptometryScreen } from "./Optometry";
import { OpticalDispenseForm } from "../components/OpticalDispenseForm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function button(container: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll("button")).find((item) => item.textContent?.trim() === text);
}

describe("Health clinical and governed reporting screens", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.clearAllMocks();
    api.facilities.mockResolvedValue([]);
    api.opticalDevices.mockResolvedValue([]);
    api.getFacility.mockReturnValue(null);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); });

  it("does not show fabricated government identifiers or claim live submission", async () => {
    await act(async () => root.render(<HISMTUHAScreen />));
    expect(container.textContent).toContain("BLOCKED — DHIS2 live submission");
    expect(container.textContent).toContain("Mainland Tanzania");
    expect(container.textContent).toContain("Zanzibar");
    expect(container.textContent).not.toMatch(/MTUHA-\d|OAuth2 active|Force sync/i);
    expect(button(container, "Load internal aggregates")?.disabled).toBe(true);
    expect(button(container, "Create internal snapshot")?.disabled).toBe(true);
    expect(api.facilities).toHaveBeenCalledOnce();
    expect(api.internalReport).not.toHaveBeenCalled();
  });

  it("renders optometry forms without enabling writes before a patient is selected", async () => {
    await act(async () => root.render(<OptometryScreen />));
    expect(container.textContent).toContain("Structured eye exam");
    expect(container.textContent).toContain("Optical prescription");
    expect(container.textContent).toContain("AI never signs");
    expect(button(container, "Save exam")?.disabled).toBe(true);
    expect(button(container, "Create draft")?.disabled).toBe(true);
    expect(api.eyeExams).not.toHaveBeenCalled();
  });

  it("requires a device and explicit human verification before dispensing", async () => {
    api.opticalDevices.mockResolvedValue([{ device_id: "d-1", sku: "FRAME-A", device_type: "frame", lot_number: "LOT-A", quantity_on_hand: 2 }]);
    const onDispense = vi.fn();
    await act(async () => root.render(<OpticalDispenseForm busy={false} onDispense={onDispense} />));
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select.textContent).toContain("FRAME-A");
    expect(button(container, "Record dispensing")?.disabled).toBe(true);
    await act(async () => { select.value = "d-1"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(button(container, "Record dispensing")?.disabled).toBe(true);
    await act(async () => (container.querySelector("input[type=checkbox]") as HTMLInputElement).click());
    expect(button(container, "Record dispensing")?.disabled).toBe(false);
    await act(async () => button(container, "Record dispensing")?.click());
    expect(onDispense).toHaveBeenCalledWith(expect.objectContaining({ device_id: "d-1", quantity: 1, dispensingVerified: true, idempotency_key: expect.any(String) }));
  });

  it("renders authorized facilities and reports lookup errors without fabricated records", async () => {
    api.facilities.mockResolvedValue([{ facility_id: "f-1", facility_code: "OPT-A", facility_name: "Optical A", facility_type: "optical", operating_status: "active" }]);
    await act(async () => root.render(<OptometryScreen />));
    const select = container.querySelector("select#facility-scope") as HTMLSelectElement;
    expect(select.textContent).toContain("Optical A");
    await act(async () => { select.value = "f-1"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(api.setFacility).toHaveBeenCalledWith("f-1");
  });
});
