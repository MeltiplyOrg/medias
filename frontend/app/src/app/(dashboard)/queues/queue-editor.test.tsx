// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";
import { createSignedInQueryClient, createSignedInWrapper, signedInTestId } from "@/test/signed-in";
import type { CreateQueueInput } from "@/types";
import { QueueEditor } from "./page";

const profileId = "123e4567-e89b-42d3-a456-426614174001";

const network = {
  rejectNextAsDuplicate: false,
  requests: [] as CreateQueueInput[],
};

function createdQueue(body: CreateQueueInput) {
  return {
    id: "123e4567-e89b-42d3-a456-426614174000",
    brand_profile_id: body.brand_profile_id,
    name: body.name,
    timezone: body.timezone,
    slots: body.slots,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

const server = setupServer(
  http.post("http://localhost:8787/api/v1/queues", async ({ request }) => {
    const body = (await request.json()) as CreateQueueInput;
    network.requests.push(body);
    if (network.rejectNextAsDuplicate) {
      network.rejectNextAsDuplicate = false;
      return HttpResponse.json(
        {
          error: {
            code: "validation_error",
            message: "Slots must be unique.",
            request_id: "queue-editor-test",
            retryable: false,
            details: [],
          },
        },
        { status: 422 },
      );
    }
    return HttpResponse.json(createdQueue(body), { status: 201 });
  }),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());

afterEach(() => {
  cleanup();
  server.resetHandlers();
  network.rejectNextAsDuplicate = false;
  network.requests.length = 0;
  vi.clearAllMocks();
});

function typeDigit(input: HTMLElement, digit: string) {
  fireEvent(
    input,
    new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: digit,
    }),
  );
}

async function renderEditor(onSaved = vi.fn()) {
  const queryClient = createSignedInQueryClient();
  render(
    <I18nProvider>
      <QueueEditor
        queue={null}
        brandProfileId={profileId}
        open
        onOpenChange={() => {}}
        onSaved={onSaved}
      />
    </I18nProvider>,
    { wrapper: createSignedInWrapper(queryClient) },
  );
  await screen.findByTestId(signedInTestId);
  return onSaved;
}

function saveButton() {
  return screen.getByRole("button", { name: "Save Queue" });
}

describe("QueueEditor server validation", () => {
  it("keeps values and shows the server reason until a corrected save succeeds", async () => {
    network.rejectNextAsDuplicate = true;
    const onSaved = await renderEditor();

    fireEvent.change(screen.getByLabelText("Queue name"), { target: { value: "Launch plan" } });
    fireEvent.click(screen.getByRole("button", { name: "Add slot" }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(network.requests).toHaveLength(1));
    expect(network.requests[0]).toEqual({
      brand_profile_id: profileId,
      name: "Launch plan",
      timezone: expect.any(String),
      slots: [
        { weekday: 1, time: "09:00" },
        { weekday: 1, time: "09:00" },
      ],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Slots must be unique");
    expect(screen.getByLabelText("Queue name")).toHaveValue("Launch plan");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const minutes = screen.getAllByRole("spinbutton", { name: /minute/i });
    minutes[1].focus();
    typeDigit(minutes[1], "0");
    typeDigit(minutes[1], "1");
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() => expect(network.requests).toHaveLength(2));
    expect(network.requests[1]).toEqual({
      brand_profile_id: profileId,
      name: "Launch plan",
      timezone: expect.any(String),
      slots: [
        { weekday: 1, time: "09:00" },
        { weekday: 1, time: "09:01" },
      ],
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps save blocked after a rejected minute until the time is corrected", async () => {
    await renderEditor();

    fireEvent.change(screen.getByLabelText("Queue name"), { target: { value: "Launch plan" } });
    const minute = screen.getByRole("spinbutton", { name: /minute/i });
    minute.focus();
    typeDigit(minute, "9");
    typeDigit(minute, "9");
    expect(screen.getByRole("alert")).toHaveTextContent("Use a time from 00:00 to 23:59.");
    expect(saveButton()).toBeDisabled();

    fireEvent.focusOut(minute);
    await waitFor(() => expect(saveButton()).toBeDisabled());
    fireEvent.click(saveButton());
    expect(network.requests).toHaveLength(0);

    minute.focus();
    typeDigit(minute, "5");
    expect(saveButton()).toBeDisabled();
    typeDigit(minute, "5");
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() => expect(network.requests).toHaveLength(1));
    expect(network.requests[0]).toEqual(
      expect.objectContaining({ slots: [{ weekday: 1, time: "09:55" }] }),
    );
  });
});
