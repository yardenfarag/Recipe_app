import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ShareVersionDialog } from "@/components/recipe/actions/ShareVersionDialog";
import { TooltipProvider } from "@/components/ui/Tooltip";
import i18n from "@/lib/i18n";

const getShareVersion = vi.hoisted(() => vi.fn());
vi.mock("@shared/lib/supabase/recipeShare", () => ({ getShareVersion }));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", email: "x@y.test", user_metadata: { full_name: "Dana Cohen" } } }),
}));

const swaps = [
  { from: "Heavy cream", to: "Coconut milk" },
  { from: "Peanuts", to: null },
];
const preview = (patch: object = {}) => ({ status: "ok", version: { swaps, choice: null, ...patch } });

const open = () => {
  const props = { onClose: vi.fn(), onShare: vi.fn().mockResolvedValue(true), onNothingToShow: vi.fn() };
  render(
    <I18nextProvider i18n={i18n}>
      <TooltipProvider>
        <ShareVersionDialog open recipeId="r1" {...props} />
      </TooltipProvider>
    </I18nextProvider>,
  );
  return props;
};

/** Without the invisible marks that keep a name in its own direction. */
const text = (element: HTMLElement) => element.textContent?.replace(/[\u2068\u2069]/g, "");
const changes = () => screen.queryAllByRole("listitem").map(text);
const heading = () => text(screen.getByRole("heading", { level: 3 }));
const nameSwitch = () => screen.findByRole("switch", { name: "Add my first name" });
const share = () => fireEvent.click(screen.getByRole("button", { name: "Share" }));

beforeEach(() => getShareVersion.mockReset().mockResolvedValue(preview()));

describe("ShareVersionDialog", () => {
  it("shows what the link will say, with the name off, and shares just that", async () => {
    const { onShare } = open();
    expect((await nameSwitch()).getAttribute("aria-checked")).toBe("false");
    expect(heading()).toBe("A cook’s own version");
    expect(changes()).toEqual(["coconut milk instead of heavy cream", "no peanuts"]);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(document.body.textContent).not.toContain("Dana");
    share();
    await waitFor(() => expect(onShare).toHaveBeenCalledWith({ swaps: true, name: null }));
  });

  it("shows the name as it will be drawn, as soon as it is turned on", async () => {
    const { onShare } = open();
    fireEvent.click(await nameSwitch());
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "First name" });
    expect(field.value).toBe("Dana");
    expect(heading()).toBe("Dana’s version");
    fireEvent.change(field, { target: { value: " dee <3 " } });
    expect(heading()).toBe("dee’s version");
    share();
    await waitFor(() => expect(onShare).toHaveBeenCalledWith({ swaps: true, name: "dee" }));
  });

  it("asks for a name instead of sharing an empty one", async () => {
    const { onShare } = open();
    fireEvent.click(await nameSwitch());
    const field = screen.getByRole("textbox", { name: "First name" });
    fireEvent.change(field, { target: { value: "123" } });
    share();
    expect(await screen.findByText("Add a name, or turn this off.")).toBeDefined();
    expect(document.activeElement).toBe(field);
    expect(onShare).not.toHaveBeenCalled();
  });

  it("can leave out the list", async () => {
    const { onShare } = open();
    fireEvent.click(await screen.findByRole("switch", { name: "Show what I changed" }));
    expect(changes()).toEqual([]);
    expect(screen.getByText("This recipe was changed from the original.")).toBeDefined();
    share();
    await waitFor(() => expect(onShare).toHaveBeenCalledWith({ swaps: false, name: null }));
  });

  it("starts from what the live link shows now", async () => {
    getShareVersion.mockResolvedValue(preview({ choice: { swaps: false, name: "Dee" } }));
    open();
    expect((await nameSwitch()).getAttribute("aria-checked")).toBe("true");
    expect(heading()).toBe("Dee’s version");
    expect(changes()).toEqual([]);
  });

  it("says so when the changes can't be listed, with no switch for a list that isn't there", async () => {
    getShareVersion.mockResolvedValue(preview({ swaps: [] }));
    open();
    await nameSwitch();
    expect(screen.queryByRole("switch", { name: "Show what I changed" })).toBeNull();
    expect(screen.getByText(i18n.t("recipe.shareVersion.cantList"))).toBeDefined();
  });

  it("stays open and says why when there is no link", async () => {
    const { onShare } = open();
    onShare.mockResolvedValue(false);
    await nameSwitch();
    share();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t share");
  });

  it("tries again when it couldn't load", async () => {
    getShareVersion.mockResolvedValueOnce({ status: "failed", message: "offline" });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await nameSwitch();
    expect(changes()).toHaveLength(2);
  });

  it("gets out of the way when the server has nothing to show", async () => {
    getShareVersion.mockResolvedValue({ status: "ok", version: null });
    const { onNothingToShow } = open();
    await waitFor(() => expect(onNothingToShow).toHaveBeenCalledOnce());
  });
});
