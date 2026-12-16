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

test("service target report defaults to this week and automatically loads actuals for every global service", async () => {
  const fridaySessionId = "00000000-0000-0000-0000-000000000011";
  const sundaySessionId = "00000000-0000-0000-0000-000000000012";
  const baseEnvelope = {
    meta: { period: { start: "2026-12-14", end: "2026-12-20", label: "This week" } },
    kpis: [],
    tables: [{
      key: "targets",
      columns: [],
      rows: [
        { id: 1, leader_name: "Alex Leader", week_identifier: "2026-W51", target_count: 10, service: "friday" },
        { id: 2, leader_name: "Alex Leader", week_identifier: "2026-W51", target_count: 10, service: "sunday" },
      ],
    }],
    series: [],
  };
  getCatalogMock.mockResolvedValue([
    { report_type: "service_target", title: "Service Target", implemented: true },
  ]);
  getReportMock.mockImplementation(async (_fetch, _type, params) => {
    if (params.session_id === fridaySessionId) {
      return {
        ...baseEnvelope,
        tables: [{
          ...baseEnvelope.tables[0],
          rows: [{ id: 1, leader_name: "Alex Leader", week_identifier: "2026-W51", service: "Friday", actual: 7 }],
        }],
      };
    }
    if (params.session_id === sundaySessionId) {
      return {
        ...baseEnvelope,
        tables: [{
          ...baseEnvelope.tables[0],
          rows: [{ id: 2, leader_name: "Alex Leader", week_identifier: "2026-W51", service: "Sunday", actual: 9 }],
        }],
      };
    }
    return baseEnvelope;
  });

  const authFetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({
      events: [
        { session_id: fridaySessionId, eventName: "Friday Global Service", date: "2026-12-18", isGlobal: true },
        { session_id: sundaySessionId, eventName: "Sunday Global Service", date: "2026-12-20", isGlobal: true },
      ],
    }),
  }));
  const { AuthContext } = await import("../../src/contexts/AuthContext");

  render(
    <AuthContext.Provider value={{ authFetch, user: { role: "admin" } }}>
      <MemoryRouter initialEntries={["/reports/service_target"]}>
        <Routes>
          <Route path="/reports/:reportType" element={<Reports />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );

  await waitFor(() => {
    expect(getReportMock).toHaveBeenCalledWith(
      authFetch,
      "service_target",
      expect.objectContaining({ period: "thisWeek" }),
    );
    expect(authFetch).toHaveBeenCalledWith(
      expect.stringContaining(
        "/events/eventsdata?start_date=2026-12-14&end_date=2026-12-20&is_global=true&limit=500",
      ),
    );
    expect(getReportMock).toHaveBeenCalledWith(
      authFetch,
      "service_target",
      expect.objectContaining({
        period: "thisWeek",
        session_id: fridaySessionId,
        actuals_service: "friday",
      }),
    );
    expect(getReportMock).toHaveBeenCalledWith(
      authFetch,
      "service_target",
      expect.objectContaining({
        period: "thisWeek",
        session_id: sundaySessionId,
        actuals_service: "sunday",
      }),
    );
  });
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
