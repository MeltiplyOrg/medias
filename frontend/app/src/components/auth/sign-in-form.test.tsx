// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { TestMemoryRouter } from "@/test/router";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import * as authClientModule from "@/lib/auth-client";
import type * as envModule from "@/lib/env";

import { SignInForm } from "./sign-in-form";

const devMode = vi.hoisted(() => ({ enabled: true }));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof envModule>();
  return { ...actual, isDevMode: () => devMode.enabled };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("SignInForm development prefill", () => {
  it("prefills the seeded owner credentials on the local sign-in form", async () => {
    devMode.enabled = true;
    vi.spyOn(authClientModule.authClient, "setupStatus").mockResolvedValue({
      initialized: true,
      deploymentMode: "selfhost",
    });

    render(
      <TestMemoryRouter initialEntries={["/sign-in"]}>
        <SignInForm />
      </TestMemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Email address")).toHaveValue("alpha@medias.local");
    });
    expect(screen.getByLabelText("Password")).toHaveValue("MediasLocal1!");
  });

  it("leaves the credentials empty outside development mode", async () => {
    devMode.enabled = false;
    vi.spyOn(authClientModule.authClient, "setupStatus").mockResolvedValue({
      initialized: true,
      deploymentMode: "selfhost",
    });

    render(
      <TestMemoryRouter initialEntries={["/sign-in"]}>
        <SignInForm />
      </TestMemoryRouter>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Checking installation…");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByLabelText("Email address")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("keeps first-run setup credentials empty", async () => {
    devMode.enabled = true;
    vi.spyOn(authClientModule.authClient, "setupStatus").mockResolvedValue({
      initialized: false,
      deploymentMode: "selfhost",
    });

    render(
      <TestMemoryRouter initialEntries={["/sign-in"]}>
        <SignInForm />
      </TestMemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Your name")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Email address")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.queryByLabelText("Setup secret")).toBeNull();

    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Workspace name")).toHaveValue("Ada's workspace");

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Setup secret")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Create owner account" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Workspace name")).toHaveValue("Ada's workspace");
  });
});

describe("SignInForm cloud mode", () => {
  const server = setupServer();

  beforeAll(() => {
    devMode.enabled = false;
    server.listen({ onUnhandledFrame: "error" });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  interface CloudApiCapture {
    signUpBody?: unknown;
    signUpSetupSecret: string | null;
    resendBody?: unknown;
    resendCount: number;
  }

  function useCloudApi(
    initialized: boolean,
    signUpResponse: { token?: string } = {},
  ): CloudApiCapture {
    const capture: CloudApiCapture = { signUpSetupSecret: null, resendCount: 0 };
    server.use(
      http.get("http://localhost:8787/api/auth/setup-status", () =>
        HttpResponse.json({ initialized, deploymentMode: "cloud" }),
      ),
      http.post("http://localhost:8787/api/auth/sign-up/email", async ({ request }) => {
        capture.signUpBody = await request.json();
        capture.signUpSetupSecret = request.headers.get("x-setup-secret");
        return HttpResponse.json(signUpResponse);
      }),
      http.post("http://localhost:8787/api/auth/send-verification-email", async ({ request }) => {
        capture.resendBody = await request.json();
        capture.resendCount += 1;
        return HttpResponse.json({});
      }),
    );
    return capture;
  }

  function submitSignUpForm() {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  }

  function renderSignInForm(props?: { onSuccess?: () => void; search?: { verified: true } }) {
    return render(
      <TestMemoryRouter initialEntries={["/sign-in"]}>
        <SignInForm {...props} />
      </TestMemoryRouter>,
    );
  }

  it("offers public sign-in with a create-account path and no selfhost copy", async () => {
    useCloudApi(false);
    renderSignInForm();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    expect(screen.queryByLabelText("Setup secret")).toBeNull();
    expect(screen.queryByText(/Self-hosted\./)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Create your account." })).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Your name")).toBeInTheDocument();
    expect(screen.queryByLabelText("Setup secret")).toBeNull();
    expect(screen.queryByLabelText("Workspace name")).toBeNull();

    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByLabelText("Workspace name")).toHaveValue("Ada's workspace");
    expect(
      screen.getByText("We’ll send a verification link to your email address."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Setup secret")).toBeNull();
  });

  it("shows the check-your-email state after sign-up and resends verification", async () => {
    const capture = useCloudApi(true);
    renderSignInForm();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    submitSignUpForm();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Check your email." })).toBeInTheDocument();
    });
    expect(capture.signUpBody).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "Password1!",
      callbackURL: expect.stringContaining("/sign-in?verified=1"),
    });
    expect(capture.signUpSetupSecret).toBeNull();
    expect(screen.getByText("We sent a verification link to ada@example.com.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resend verification" }));

    await waitFor(() => {
      expect(capture.resendBody).toEqual({
        email: "ada@example.com",
        callbackURL: expect.stringContaining("/sign-in?verified=1"),
      });
    });
    await waitFor(() => {
      expect(
        screen.getByText("If verification is needed, a new link will arrive by email."),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
  });

  it("sends the chosen Workspace name with a cloud sign-up", async () => {
    const capture = useCloudApi(true);
    renderSignInForm();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Workspace name"), {
      target: { value: "Northwind Studio" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(capture.signUpBody).toMatchObject({ workspace_name: "Northwind Studio" });
    });
  });

  it("completes sign-up immediately when the API returns a token", async () => {
    useCloudApi(true, { token: "jwt-1" });
    const onSuccess = vi.fn();
    renderSignInForm({ onSuccess });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    submitSignUpForm();

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledOnce();
    });
  });

  it("cools down resend verification after a successful send until the email changes", async () => {
    const capture = useCloudApi(true);
    renderSignInForm();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    const resendButton = screen.getByRole("button", { name: "Resend verification" });
    fireEvent.click(resendButton);

    await waitFor(() => {
      expect(capture.resendCount).toBe(1);
    });
    await waitFor(() => {
      expect(resendButton).toBeDisabled();
    });
    fireEvent.click(resendButton);
    expect(capture.resendCount).toBe(1);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "grace@example.com" },
    });
    await waitFor(() => {
      expect(resendButton).not.toBeDisabled();
    });
  });

  it("shows the verified notice on the cloud sign-in screen", async () => {
    useCloudApi(true);
    renderSignInForm({ search: { verified: true } });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    expect(screen.getByText("Email verified.")).toBeInTheDocument();
  });

  async function submitSignIn() {
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "ada@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  }

  it("shows the Retry-After wait and holds sign-in retry while rate limited", async () => {
    useCloudApi(true);
    let attempts = 0;
    server.use(
      http.post("http://localhost:8787/api/auth/sign-in/email", () => {
        attempts += 1;
        return HttpResponse.json(
          {
            error: {
              code: "rate_limited",
              message: "Too many authentication attempts. Retry later.",
            },
          },
          { headers: { "Retry-After": "120" }, status: 429 },
        );
      }),
    );
    renderSignInForm();

    await submitSignIn();

    await waitFor(() => {
      expect(
        screen.getByText("Too many authentication attempts. Try again in about 2 minutes."),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(attempts).toBe(1);
  });

  it("scopes a sign-in rate-limit hold away from recovery and sign-up", async () => {
    const capture = useCloudApi(true);
    let resetAttempts = 0;
    server.use(
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json(
          { message: "Too many authentication attempts. Retry later." },
          { headers: { "Retry-After": "120" }, status: 429 },
        ),
      ),
      http.post("http://localhost:8787/api/auth/request-password-reset", () => {
        resetAttempts += 1;
        return HttpResponse.json({});
      }),
    );
    renderSignInForm();
    await submitSignIn();
    await waitFor(() => {
      expect(screen.getByText(/Try again in about 2 minutes/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    expect(screen.queryByText(/Try again in about 2 minutes/)).toBeNull();
    const sendReset = screen.getByRole("button", { name: "Send reset link" });
    expect(sendReset).not.toBeDisabled();
    fireEvent.click(sendReset);
    await waitFor(() => expect(resetAttempts).toBe(1));

    fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));

    expect(screen.getByText(/Try again in about 2 minutes/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByRole("heading", { name: "Create your account." })).toBeInTheDocument();
    expect(screen.queryByText(/Try again in about 2 minutes/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Password1!" } });
    submitSignUpForm();
    await waitFor(() => expect(capture.signUpBody).toBeDefined());
    expect(screen.getByRole("heading", { name: "Check your email." })).toBeInTheDocument();
    expect(screen.queryByText(/Try again in about 2 minutes/)).toBeNull();
  });

  it("clears the rate-limit alert when the wait ends", async () => {
    useCloudApi(true);
    server.use(
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json(
          { message: "Too many authentication attempts. Retry later." },
          { headers: { "Retry-After": "1" }, status: 429 },
        ),
      ),
    );
    renderSignInForm();
    await submitSignIn();
    await waitFor(() => {
      expect(screen.getByText(/Try again in about 1 minute/)).toBeInTheDocument();
    });

    await waitFor(
      () => {
        expect(screen.queryByText(/Try again in about 1 minute/)).toBeNull();
        expect(screen.getByRole("button", { name: "Sign in" })).not.toBeDisabled();
      },
      { timeout: 2_500 },
    );
  });

  it("keeps bad-credentials copy distinct from rate-limit copy", async () => {
    useCloudApi(true);
    server.use(
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json(
          { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
          { status: 401 },
        ),
      ),
    );
    renderSignInForm();

    await submitSignIn();

    await waitFor(() => {
      expect(screen.getByText("Invalid email or password")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Too many authentication attempts/)).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).not.toBeDisabled();
  });

  it("shows actionable suspended-account copy instead of a session failure", async () => {
    useCloudApi(true);
    server.use(
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json(
          {
            code: "ACCOUNT_SUSPENDED",
            message:
              "This account is suspended. Contact a workspace administrator to restore access.",
          },
          { status: 403 },
        ),
      ),
    );
    renderSignInForm();

    await submitSignIn();

    await waitFor(() => {
      expect(
        screen.getByText(
          "This account is suspended. Contact a workspace administrator to restore access.",
        ),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("Failed to create session")).toBeNull();
  });
});
