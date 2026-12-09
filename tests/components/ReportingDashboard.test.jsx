import React from "react";
import { describe, expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import ReportingDashboard from "../../src/Pages/ReportingDashboard";
import { getDashboard } from "../../src/api/reportingApi";
import { makeAuthFetch, renderWithProviders } from "./helpers";

vi.mock("../../src/api/reportingApi", () => ({
  getDashboard: vi.fn(),
}));

const dashboard = {
  kpis: [
    { key: "staff_interns_youth", label: "Staff, interns & youth", value: 12 },
  ],
  series: [],
  tables: [],
};

describe("ReportingDashboard report links", () => {
  test("carries a custom date range through the link search params", async () => {
    getDashboard.mockResolvedValue(dashboard);

    renderWithProviders(
      <MemoryRouter
        initialEntries={["/reporting/dashboard?start_date=2025-01-01&end_date=2025-01-31&custom=true"]}
      >
        <Routes>
          <Route path="/reporting/dashboard" element={<ReportingDashboard />} />
        </Routes>
      </MemoryRouter>,
      { authFetch: makeAuthFetch() },
    );

    const link = await screen.findByRole("link", { name: /Staff, interns & youth/ });
    expect(link).toHaveAttribute(
      "href",
      "/reports/staff_interns_youth?start_date=2025-01-01&end_date=2025-01-31&custom=true",
    );
  });
});
