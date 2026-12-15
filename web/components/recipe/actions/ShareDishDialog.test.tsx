import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ShareDishDialog } from "@/components/recipe/actions/ShareDishDialog";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const calls = vi.hoisted(() => ({
  started: vi.fn(),
  shared: vi.fn(),
  copyLink: vi.fn(),
  copyPicture: vi.fn(),
  download: vi.fn(),
  toast: vi.fn(),
  retry: vi.fn(),
  spec: vi.fn(),
  canSend: false,
  failed: false,
}));
const blob = new Blob(["x"], { type: "image/png" });
vi.mock("@/lib/analytics", () => ({ captureRecipeShareStarted: calls.started, captureRecipeShared: calls.shared }));
vi.mock("@/lib/recipe/actions/share", () => ({ copyRecipeLink: calls.copyLink }));
vi.mock("@shared/lib/toast", () => ({ showToast: calls.toast }));
vi.mock("@/lib/usePicture", () => ({
  pageFonts: () => ({ display: "Display", body: "Body" }),
  canSendPicture: () => calls.canSend,
  copyPicture: calls.copyPicture,
  downloadPicture: calls.download,
  usePicture: (spec: unknown) => {
    calls.spec(spec);
    return calls.failed ? { picture: null, failed: true, retry: calls.retry } : { picture: { blob, url: "blob:dish" }, failed: false, retry: calls.retry };
  },
}));

const open = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <ShareDishDialog open onClose={vi.fn()} recipeId="r1" dish="Lemon Pasta" photo="https://x/mine.jpg" />
      </TooltipProvider>
    </I18nextProvider>,
  );
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  for (const call of Object.values(calls)) if (typeof call === "function") call.mockReset();
  calls.canSend = false;
  calls.failed = false;
});

describe("ShareDishDialog (PIN-219)", () => {
  it("shows the picture, with the photo and the dish on it and nothing about the cook", () => {
    open();
    expect(screen.getByRole("img", { name: /Lemon Pasta/ }).getAttribute("src")).toBe("blob:dish");
    expect(calls.spec.mock.calls[0][0]).toMatchObject({ dish: "Lemon Pasta", photo: "https://x/mine.jpg", site: "pinch-app.io" });
    expect(calls.started).toHaveBeenCalledWith("photo");
    expect(calls.shared).not.toHaveBeenCalled();
  });

  it("on a computer it can be downloaded or copied", async () => {
    calls.copyPicture.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    open();
    expect(screen.queryByRole("button", { name: "Send the picture" })).toBeNull();
    fireEvent.click(button("Download the picture"));
    expect(calls.download).toHaveBeenCalledWith("blob:dish", expect.stringMatching(/\.png$/));
    expect(calls.shared).toHaveBeenLastCalledWith({ kind: "photo", outcome: "downloaded" });

    fireEvent.click(button("Copy the picture"));
    await waitFor(() => expect(calls.toast).toHaveBeenCalledWith(expect.any(String), "error"));
    expect(calls.shared).toHaveBeenCalledOnce();
    fireEvent.click(button("Copy the picture"));
    await waitFor(() => expect(calls.shared).toHaveBeenLastCalledWith({ kind: "photo", outcome: "copied" }));
  });

  it("on a phone it goes to another app, and closing the share sheet isn't a share", async () => {
    calls.canSend = true;
    const share = vi.fn().mockRejectedValueOnce(new DOMException("closed", "AbortError")).mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    open();
    fireEvent.click(button("Send the picture"));
    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    expect(calls.shared).not.toHaveBeenCalled();
    fireEvent.click(button("Send the picture"));
    await waitFor(() => expect(calls.shared).toHaveBeenCalledWith({ kind: "photo", outcome: "shared" }));
    // The picture alone: next to a text, some apps turn it down.
    expect(Object.keys(share.mock.calls[1][0])).toEqual(["files"]);
  });

  it("the link is copied on its own, also when there is no picture", async () => {
    calls.failed = true;
    calls.copyLink.mockResolvedValue(true);
    open();
    fireEvent.click(button("Try again"));
    expect(calls.retry).toHaveBeenCalledOnce();
    fireEvent.click(button("Copy the recipe link"));
    await waitFor(() => expect(calls.toast).toHaveBeenCalledWith(expect.any(String), "success"));
    expect(calls.copyLink).toHaveBeenCalledWith("r1");
    expect(calls.started).toHaveBeenLastCalledWith("link");
  });
});
