import React, { useContext } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import supabase from "../../supabaseClient";
import { AuthContext, AuthProvider } from "../../src/contexts/AuthContext";

vi.mock("../../supabaseClient", () => {
  const auth = {
    getSession: vi.fn(),
    refreshSession: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChange: vi.fn(),
    signInWithPassword: vi.fn(),
    setSession: vi.fn(),
    signUp: vi.fn(),
    updateUser: vi.fn(),
  };
  return { default: { auth }, supabase: { auth } };
});

const makeToken = (expSeconds) =>
  `header.${btoa(JSON.stringify({ exp: expSeconds }))}.signature`;

const futureExp = () => Math.floor(Date.now() / 1000) + 3600;
const pastExp = () => Math.floor(Date.now() / 1000) - 3600;

function Consumer() {
  const { authFetch, user, setUser } = useContext(AuthContext);
  return (
    <>
      <span data-testid="user">{user?.email || "none"}</span>
      <button type="button" onClick={() => setUser({ email: "jane@example.test" })}>
        sign-in
      </button>
      <button
        type="button"
        onClick={() => authFetch("https://api.test/protected").catch(() => {})}
      >
        request
      </button>
    </>
  );
}

describe("AuthProvider session expiry", () => {
  beforeEach(() => {
    localStorage.clear();
    supabase.auth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    supabase.auth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("logs out when the access token is expired and refresh fails", async () => {
    supabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: makeToken(pastExp()) } },
      error: null,
    });
    supabase.auth.refreshSession.mockResolvedValue({
      data: { session: null },
      error: new Error("Invalid Refresh Token"),
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "sign-in" }));
    expect(screen.getByTestId("user")).toHaveTextContent("jane@example.test");

    await userEvent.click(screen.getByRole("button", { name: "request" }));

    await waitFor(() => expect(supabase.auth.signOut).toHaveBeenCalled());
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("logs out when the backend rejects the token and refresh fails", async () => {
    supabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: makeToken(futureExp()) } },
      error: null,
    });
    supabase.auth.refreshSession.mockResolvedValue({
      data: { session: null },
      error: new Error("Invalid Refresh Token"),
    });
    const fetchMock = vi.fn().mockResolvedValue({ status: 401, ok: false });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "sign-in" }));
    await userEvent.click(screen.getByRole("button", { name: "request" }));

    await waitFor(() => expect(supabase.auth.signOut).toHaveBeenCalled());
    expect(screen.getByTestId("user")).toHaveTextContent("none");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
