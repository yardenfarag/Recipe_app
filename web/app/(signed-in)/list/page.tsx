"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { CalendarDays, CircleAlert, Eraser, Info, MoreHorizontal, ShoppingBasket, Trash2, UtensilsCrossed, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { resolveCulinaryLanguage } from "@shared/lib/culinaryUnits";
import { listText } from "@shared/lib/events/eventView";
import { isShared, memberWhoAddedAll } from "@shared/lib/household";
import { placeForAisle } from "@shared/lib/pantry";
import { idsOf, linesForName, namesToKeep, shoppingLines, withAlike, type LineFields, type LineOptions, type ShoppingLine } from "@shared/lib/shopping/lines";
import { showToast } from "@shared/lib/toast";
import { joinErrorSentences, translateAppError } from "@shared/lib/translateAppError";

import { useAuth } from "@/components/AuthProvider";
import { HouseholdStrip, HouseholdStripSkeleton, ShopTogetherCard } from "@/components/household/HouseholdStrip";
import { useLanguage } from "@/components/LanguageProvider";
import { AddFromRecipesDialog } from "@/components/list/AddFromRecipesDialog";
import { AddItemForm } from "@/components/list/AddItemForm";
import { OriginalsDialog } from "@/components/list/OriginalsDialog";
import { ShoppingItemRow, type MoveTarget } from "@/components/list/ShoppingItemRow";
import { ShoppingListSkeleton } from "@/components/PageSkeletons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Tile, TileBadge, TileLabel } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { useHousehold } from "@/lib/household/HouseholdProvider";
import { HOUSEHOLD_SHARED_KEY, useLastKnown } from "@/lib/household/localFlags";
import { displayOrder, groupShoppingList, neighbourId } from "@/lib/list/shoppingListView";
import { usePantryStaples } from "@/lib/list/usePantryStaples";
import { useListNames } from "@/lib/list/useListNames";
import { useShoppingList } from "@/lib/list/useShoppingList";
import { pantryFor } from "@/lib/pantry/usePantry";

type Notice = { message: string; action?: { label: string; trackId: string; run: () => Promise<void> } };
type Confirm = { kind: "checked" } | { kind: "all" } | { kind: "combine"; lines: ShoppingLine[] } | null;

const menuItemClass =
  "relative flex h-10 cursor-pointer select-none items-center gap-3 rounded-xl px-3 text-[15px] text-text outline-none pointer-coarse:h-11 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-element";

/**
 * The shopping list: what to buy, grouped the way a shop is laid out (aisles in columns on a wide screen), with
 * everything checked at the end. One line for each thing to buy, whatever the recipes call it (ADR 057). Type to add, click or Space to check off, arrows to move. The same list as the
 * mobile app.
 */
export default function ListPage() {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const unitLanguage = resolveCulinaryLanguage(language);
  const { items, loading: loadingItems, error, refresh, add, merge, combine, keepSeparate, toggleChecked, updateLine, removeItems, restoreItems, clearChecked, clearAll } =
    useShoppingList();
  const { keepStaple, dropStaple, isStaple } = usePantryStaples();
  const { user } = useAuth();
  const { household, loading: householdLoading } = useHousehold();
  const shared = isShared(household);
  const likelyShared = useLastKnown(HOUSEHOLD_SHARED_KEY, household ? shared : null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [fromRecipesOpen, setFromRecipesOpen] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const checkboxes = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<string | null>(null);

  const { names, ready } = useListNames(user?.id, items, !loadingItems, language);
  const loading = loadingItems || !ready;
  const options = useMemo((): LineOptions => ({ language, names }), [language, names]);
  const lines = useMemo(() => shoppingLines(items, options), [items, options]);
  const { groups, checked } = useMemo(() => groupShoppingList(lines), [lines]);
  const order = useMemo(() => displayOrder(lines), [lines]);
  const [originals, setOriginals] = useState<ShoppingLine | null>(null);
  const checkedCount = checked.length;

  // "/" jumps to the add field from anywhere on the page, unless you are already typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (document.querySelector("[role=dialog], [role=menu]")) return;
      event.preventDefault();
      nameRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A checked item moves to the end, so focus goes on to the next one: Space, Space, Space ticks off a run of them.
  useLayoutEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    checkboxes.current.get(id)?.focus();
  }, [lines]);

  /** When an item leaves its place, the one after it takes the focus, if the item had it. */
  const passFocusOn = useCallback(
    (line: ShoppingLine, fallbackToSelf: boolean) => {
      if (document.activeElement !== checkboxes.current.get(line.id)) return;
      pendingFocus.current = neighbourId(order, line.id) ?? (fallbackToSelf ? line.id : null);
      if (!pendingFocus.current) nameRef.current?.focus();
    },
    [order],
  );

  const failed = useCallback(
    (titleKey: string) => (caught: unknown) => showToast(joinErrorSentences(t(titleKey), translateAppError(caught, t)), "error"),
    [t],
  );

  /** A change that failed has nothing to undo or follow up on. A newer notice stays. */
  const takeBack = useCallback((offer: Notice | null) => setNotice((current) => (current === offer ? null : current)), []);

  const toggle = useCallback(
    (line: ShoppingLine) => {
      passFocusOn(line, true);
      const saved = toggleChecked(idsOf(line));
      // Just bought, and not at home yet: offer to put it in the pantry (PIN-181). One tap, never automatic.
      let offer: Notice | null = null;
      if (!line.checked && user && !isStaple(line.name)) {
        const { aisle } = line;
        offer = {
          message: t("pantry.bought.prompt", { name: line.name }),
          action: {
            label: t("pantry.bought.add"),
            trackId: "shopping_list.notice.add_to_pantry",
            run: async () => {
              showToast(t("pantry.bought.added", { name: line.name }));
              await pantryFor(user.id).add([{ name: line.name, place: placeForAisle(aisle), aisle, source: "shopping_list" }]);
            },
          },
        };
        setNotice(offer);
      }
      saved.catch((caught) => {
        takeBack(offer);
        failed("list.updateFailed")(caught);
      });
    },
    [failed, isStaple, passFocusOn, t, takeBack, toggleChecked, user],
  );

  const save = useCallback(
    (line: ShoppingLine, patch: Partial<LineFields>) => {
      updateLine(line, patch).catch(failed("list.updateFailed"));
    },
    [failed, updateLine],
  );

  const remove = useCallback(
    (line: ShoppingLine) => {
      passFocusOn(line, false);
      const offer: Notice = {
        message: t("web.list.removed", { name: line.name }),
        action: { label: t("web.list.undo"), trackId: "shopping_list.notice.undo_remove", run: () => restoreItems(line.items) },
      };
      const saved = removeItems(idsOf(line));
      setNotice(offer);
      saved.catch((caught) => {
        takeBack(offer);
        failed("list.removeFailed")(caught);
      });
    },
    [failed, passFocusOn, removeItems, restoreItems, t, takeBack],
  );

  const keepAtHome = useCallback(
    (line: ShoppingLine) => {
      passFocusOn(line, false);
      const kept = namesToKeep(line);
      Promise.all(kept.map(keepStaple)).catch(() => showToast(t("settings.kitchenSaveFailed"), "error"));
      const offer: Notice = {
        message: t("list.pantrySaved", { name: line.name }),
        action: {
          label: t("web.list.undo"),
          trackId: "shopping_list.notice.undo_keep_in_pantry",
          run: async () => {
            await Promise.all([...kept.map(dropStaple), restoreItems(line.items)]);
          },
        },
      };
      const saved = removeItems(idsOf(line));
      setNotice(offer);
      saved.catch((caught) => {
        takeBack(offer);
        failed("list.removeFailed")(caught);
      });
    },
    [dropStaple, failed, keepStaple, passFocusOn, removeItems, restoreItems, t, takeBack],
  );

  const linesFor = useCallback((name: string) => linesForName(name, items, lines, options), [items, lines, options]);

  const addManual = useCallback(
    async (name: string, quantity: number | null, unit: string | null) => {
      const { added, joined, separate, saved } = add([{ name, quantity, unit }], options);
      let offer: Notice | null = null;
      if (joined.length > 0) {
        offer = {
          message: t("list.joinedNamed", { name: joined[0].name }),
          action: {
            label: t("list.keepSeparate"),
            trackId: "shopping_list.notice.keep_separate",
            run: () => keepSeparate(added, joined[0].rest),
          },
        };
      } else if (separate.length > 0) {
        offer = { message: t("list.alreadyListed", { name: separate[0] }) };
      }
      setNotice(offer);
      try {
        await saved;
      } catch (caught) {
        takeBack(offer);
        failed("list.addFailed")(caught);
        throw caught;
      }
    },
    [add, failed, keepSeparate, options, t, takeBack],
  );

  // Moves by the rows on screen, from the one that has focus.
  const move = useCallback((_line: ShoppingLine, to: MoveTarget) => {
    const rows = Array.from(document.querySelectorAll<HTMLButtonElement>("#main button[role=checkbox][data-list-item]"));
    const index = rows.findIndex((row) => row === document.activeElement);
    const target = to === "first" ? rows[0] : to === "last" ? rows[rows.length - 1] : rows[index + (to === "next" ? 1 : -1)];
    target?.focus();
  }, []);

  const rowProps = (line: ShoppingLine) => ({
    line,
    language: unitLanguage,
    onToggle: toggle,
    onSave: save,
    onRemove: remove,
    onKeepAtHome: keepAtHome,
    onCombine: (target: ShoppingLine) => setConfirm({ kind: "combine", lines: withAlike(target, lines) }),
    onOriginals: setOriginals,
    onMove: move,
    addedBy: shared ? memberWhoAddedAll(household, line.items) : null,
    checkboxRef: (element: HTMLButtonElement | null) => {
      // A row that moves group is a new element; the newest one wins. Removed ids are left (a few bytes).
      if (element) checkboxes.current.set(line.id, element);
    },
  });

  const loadFailed = Boolean(error) && items.length === 0 && !loading;
  const empty = !loading && !loadFailed && items.length === 0;
  const wide = groups.length > 1;

  return (
    <>
      <PageHeader
        title={t("list.title")}
        changingSubtitle
        subtitle={lines.length > 0 ? t("list.progress", { left: lines.length - checkedCount, checked: checkedCount }) : t("list.subtitle")}
        actions={
          <>
            {/* On an empty list the same button is the page's main one, below. */}
            {empty ? null : (
              <Button variant="secondary" trackId="shopping_list.from_recipes" onClick={() => setFromRecipesOpen(true)}>
                <UtensilsCrossed aria-hidden className="h-[18px] w-[18px]" />
                {t("list.fromRecipes")}
              </Button>
            )}
            <Menu.Root>
              <Menu.Trigger asChild>
                <IconButton
                  variant="tile"
                  label={t("a11y.moreOptions")}
                  trackId="shopping_list.more"
                  icon={<MoreHorizontal className="h-5 w-5" />}
                  disabled={lines.length === 0}
                />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content
                  align="end"
                  sideOffset={6}
                  collisionPadding={12}
                  className="z-50 min-w-52 animate-pop-in rounded-2xl border border-border bg-surface p-1.5 shadow-lift"
                >
                  <Menu.Item className={menuItemClass} data-track="shopping_list.clear_checked" disabled={checkedCount === 0} onSelect={() => setConfirm({ kind: "checked" })}>
                    <Eraser aria-hidden className="h-[18px] w-[18px] text-muted" />
                    {t("list.clearChecked")}
                  </Menu.Item>
                  <Menu.Separator className="my-1.5 h-px bg-border" />
                  <Menu.Item className={cn(menuItemClass, "text-danger")} data-track="shopping_list.clear_all" onSelect={() => setConfirm({ kind: "all" })}>
                    <Trash2 aria-hidden className="h-[18px] w-[18px]" />
                    {t("list.clearList")}
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </>
        }
      />

      {loadFailed ? (
        <ErrorState title={t("list.loadFailedTitle")} body={t("list.loadFailedBody")} trackId="shopping_list.load_error" onRetry={() => void refresh()} />
      ) : (
        <div className={cn("flex w-full max-w-2xl flex-col gap-4", wide && "xl:max-w-5xl")}>
          <div className="flex max-w-2xl flex-col gap-3">
            {household && shared ? <HouseholdStrip household={household} /> : householdLoading && likelyShared ? <HouseholdStripSkeleton /> : null}
            <AddItemForm ref={nameRef} linesFor={linesFor} onAdd={addManual} />

            {error && items.length > 0 ? (
              <div role="alert" className="flex items-center gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
                <CircleAlert aria-hidden className="h-4 w-4 shrink-0" />
                <span className="flex-1">{t("list.refreshFailed")}</span>
                <button type="button" data-track="shopping_list.refresh_error.retry" onClick={() => void refresh()} className="font-semibold underline underline-offset-2">
                  {t("common.retry")}
                </button>
              </div>
            ) : null}

            {notice ? <NoticeBar notice={notice} onDismiss={() => setNotice(null)} onError={failed("list.updateFailed")} /> : null}
          </div>

          {loading ? (
            <ShoppingListSkeleton />
          ) : empty ? (
            <EmptyState
              icon={<ShoppingBasket aria-hidden />}
              title={t("list.emptyTitle")}
              body={t("web.list.emptyBody")}
              action={
                <Button trackId="shopping_list.from_recipes" onClick={() => setFromRecipesOpen(true)}>
                  <UtensilsCrossed aria-hidden className="h-[18px] w-[18px]" />
                  {t("list.fromRecipes")}
                </Button>
              }
              second={
                <Link href="/plan?send=1" data-track="shopping_list.empty.from_plan" className={buttonClasses({ variant: "ghost" })}>
                  <CalendarDays aria-hidden className="h-[18px] w-[18px]" />
                  {t("states.fromPlan")}
                </Link>
              }
            />
          ) : (
            <>
              {groups.length > 0 ? (
                <div className={cn(wide && "xl:columns-2 xl:gap-4")}>
                  {groups.map((group) => (
                    <Group key={group.aisle} title={t(`list.aisles.${group.aisle}`)} count={group.lines.length}>
                      {group.lines.map((line) => (
                        <ShoppingItemRow key={line.id} {...rowProps(line)} />
                      ))}
                    </Group>
                  ))}
                </div>
              ) : null}

              {checked.length > 0 ? (
                <Group
                  title={t("list.checkedSection")}
                  count={checked.length}
                  muted
                  action={
                    <Button variant="ghost" size="sm" trackId="shopping_list.clear_checked" onClick={() => setConfirm({ kind: "checked" })}>
                      <Eraser aria-hidden className="h-4 w-4" />
                      {t("list.clearChecked")}
                    </Button>
                  }
                >
                  {checked.map((line) => (
                    <ShoppingItemRow key={line.id} {...rowProps(line)} />
                  ))}
                </Group>
              ) : null}

              <p className="hidden px-1 text-xs text-muted pointer-fine:block">{t("web.list.keyboardHint")}</p>
            </>
          )}

          {loading || shared ? null : <ShopTogetherCard household={household} className="max-w-2xl" />}
        </div>
      )}

      <AddFromRecipesDialog open={fromRecipesOpen} onOpenChange={setFromRecipesOpen} onAdd={(added) => merge(added, options)} />

      <OriginalsDialog
        line={originals}
        names={names}
        household={household}
        language={unitLanguage}
        onClose={() => setOriginals(null)}
        onKeepSeparate={(line) => void keepSeparate(idsOf(line)).catch(failed("list.updateFailed"))}
      />

      <ConfirmDialog
        open={confirm?.kind === "checked"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("list.clearCheckedTitle")}
        description={t("list.clearCheckedBody", { count: checkedCount })}
        confirmLabel={t("list.clearChecked")}
        trackId="shopping_list.clear_checked_dialog"
        onConfirm={() => void clearChecked().catch(failed("list.clearFailed"))}
      />
      <ConfirmDialog
        open={confirm?.kind === "all"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("list.deleteAllTitle")}
        description={t("list.deleteAllBody", { count: lines.length })}
        confirmLabel={t("list.deleteAll")}
        trackId="shopping_list.clear_all_dialog"
        onConfirm={() => void clearAll().catch(failed("list.deleteFailed"))}
      />
      <ConfirmDialog
        open={confirm?.kind === "combine"}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={t("list.duplicateTitle")}
        description={confirm?.kind === "combine" ? t("list.combineBody", { names: listText(confirm.lines.map((line) => line.name), language) }) : undefined}
        confirmLabel={t("list.combine")}
        trackId="shopping_list.combine_dialog"
        confirmVariant="primary"
        onConfirm={() => {
          if (confirm?.kind !== "combine") return;
          void combine(confirm.lines.flatMap(idsOf)).catch(failed("list.combineFailed"));
        }}
      />
    </>
  );
}

/** One aisle (or "Checked"): its name and how many are in it, then the items. */
function Group({
  title,
  count,
  muted = false,
  action,
  children,
}: {
  title: string;
  count: number;
  muted?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    // The checked group is an outline with no fill, so what is left to buy stands out.
    <Tile as="section" className={cn("mb-4 break-inside-avoid p-2 sm:p-3", muted && "bg-transparent")}>
      <div className="flex min-h-11 items-center justify-between gap-3 ps-3 pe-1">
        <TileLabel as="h2" className="flex min-w-0 items-center gap-2.5">
          {title}
          <TileBadge aria-hidden className="tabular-nums">
            {count}
          </TileBadge>
          <span className="sr-only">, {t("a11y.itemCount", { count })}</span>
        </TileLabel>
        {action}
      </div>
      <ul className="mt-1 flex flex-col">{children}</ul>
    </Tile>
  );
}

/** What just happened, with the one thing that undoes or follows it (Undo, Combine). Stays until dismissed. */
function NoticeBar({ notice, onDismiss, onError }: { notice: Notice; onDismiss: () => void; onError: (caught: unknown) => void }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center gap-3 rounded-2xl bg-warning-soft py-2 ps-4 pe-2 text-sm text-text">
      <Info aria-hidden className="h-4 w-4 shrink-0 text-warning" />
      <span className="min-w-0 flex-1">{notice.message}</span>
      {notice.action ? (
        <Button
          variant="ghost"
          size="sm"
          trackId={notice.action.trackId}
          className="text-warning"
          onClick={() => {
            onDismiss();
            notice.action?.run().catch(onError);
          }}
        >
          {notice.action.label}
        </Button>
      ) : null}
      <IconButton
        label={t("common.dismiss")}
        trackId="shopping_list.notice.dismiss"
        icon={<X className="h-4 w-4" />}
        tooltip={false}
        onClick={onDismiss}
        className="h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11"
      />
    </div>
  );
}
