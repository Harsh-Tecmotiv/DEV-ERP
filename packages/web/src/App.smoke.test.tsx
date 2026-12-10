// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/contexts/AuthContext";
import { NotificationsProvider } from "@/contexts/NotificationsContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Breadcrumb } from "@/components/dashboard/Breadcrumb";
import App from "@/App";

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <AuthProvider>
        <NotificationsProvider>
          <QueryClientProvider client={queryClient}>
            <App />
          </QueryClientProvider>
        </NotificationsProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("App smoke test", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({
          error: { code: "UNAUTHORIZED", message: "No session" },
        }),
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("renders the login page for an anonymous visitor without crashing", async () => {
    renderApp();

    expect(await screen.findByText(/welcome back/i)).toBeInTheDocument();
    expect(
      screen.getByText(/sign in to your erp personnel account/i),
    ).toBeInTheDocument();
  });

  it("renders the breadcrumb from the location without a data router", () => {
    render(
      <MemoryRouter initialEntries={["/tasks/abc"]}>
        <Breadcrumb />
      </MemoryRouter>,
    );

    expect(screen.getByText("Tasks")).toBeInTheDocument();
  });

  it("shows the error instead of a white screen when a page throws", () => {    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const Boom = () => {
      throw new Error("boom");
    };

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );

    expect(screen.getByText(/something went wrong/i)).toBeInTheDocument();
    expect(screen.getByText(/boom/)).toBeInTheDocument();
    spy.mockRestore();
  });
});
