import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Reports from "../../src/Pages/Reports";

const { getCatalogMock, getReportMock } = vi.hoisted(() => ({
  getCatalogMock: vi.fn(),
  getReportMock: vi.fn(),
}));

vi.mock("../../src/api/reportingApi", () => ({
  exportReport: vi.fn(),
  generateReport: vi.fn(),
  getCatalog: getCatalogMock,
  getReport: getReportMock,
}));
vi.mock("../../src/contexts/AuthContext", async () => {
  const ReactModule = await import("react");
  return { AuthContext: ReactModule.createContext(null) };
});
vi.mock("@mui/icons-material/ArrowBack", () => ({ default: () => null }));
vi.mock("@mui/icons-material/Download", () => ({ default: () => null }));
vi.mock("@mui/icons-material/Save", () => ({ default: () => null }));
vi.mock("../../src/features/reporting/components/KpiGrid", () => ({ default: () => null }));
vi.mock("../../src/features/reporting/components/PeriodPicker", () => ({ default: () => null }));
vi.mock("../../src/features/reporting/components/ReportEnvelopeView", () => ({ default: () => null }));
vi.mock("../../src/features/reporting/components/ReportStates", () => ({
  ComingSoonState: () => null,
  ReportErrorState: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("service target report loads global services for its period and applies selected session", async () => {
  const sessionId = "00000000-0000-0000-0000-000000000001";
  const reportEnvelope = {
    meta: { period: { start: "2026-12-01", end: "2026-12-31", label: "December 2026" } },
    kpis: [],
    tables: [],
    series: [],
  };
  getCatalogMock.mockResolvedValue([
    { report_type: "service_target", title: "Service Target", implemented: true },
  ]);
  getReportMock.mockResolvedValue(reportEnvelope);

  const authFetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      events: [{
        session_id: sessionId,
        eventName: "Friday Global Service",
        date: "2026-12-11",
        isGlobal: true,
      }],
    }),
  }));
  const { AuthContext } = await import("../../src/contexts/AuthContext");

  render(
    <AuthContext.Provider value={{ authFetch, user: { role: "admin" } }}>
      <MemoryRouter initialEntries={["/reports/service_target?period=2026-12"]}>
        <Routes>
          <Route path="/reports/:reportType" element={<Reports />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  const serviceSelect = await screen.findByTestId("service-target-global-event");
  await waitFor(() => expect(serviceSelect).not.toBeDisabled());
  expect(authFetch).toHaveBeenCalledWith(
    expect.stringContaining(
      "/events/eventsdata?start_date=2026-12-01&end_date=2026-12-31&is_global=true&limit=500",
    ),
  );

  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Global service" }));
  fireEvent.click(await screen.findByRole("option", { name: /Friday Global Service/ }));

  await waitFor(() => {
    expect(getReportMock).toHaveBeenCalledWith(
      authFetch,
      "service_target",
      expect.objectContaining({
        session_id: sessionId,
        actuals_service: "friday",
      }),
    );
  });
});
