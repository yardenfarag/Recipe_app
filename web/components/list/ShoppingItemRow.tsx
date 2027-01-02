"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, Home, MoreHorizontal, Pencil, ScrollText, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import type { CulinaryUnitLanguage } from "@shared/lib/culinaryUnits";
import { amountText } from "@shared/lib/shopping/amounts";
import { editFields, editPatch, type LineFields, type ShoppingLine } from "@shared/lib/shopping/lines";
import { isRenamed, originsText } from "@shared/lib/shopping/lineText";

import { MemberAvatar } from "@/components/household/HouseholdAvatar";
import { CheckMark } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";
import { parseQuantity } from "@/lib/list/shoppingListView";

export type MoveTarget = "next" | "previous" | "first" | "last";

export type ShoppingItemRowProps = {
  line: ShoppingLine;
  language: CulinaryUnitLanguage;
  onToggle: (line: ShoppingLine) => void;
  /** Shows the change and saves it; the row closes at once. */
  onSave: (line: ShoppingLine, patch: Partial<LineFields>) => void;
  onRemove: (line: ShoppingLine) => void;
  onKeepAtHome: (line: ShoppingLine) => void;
  /** From the "also listed" badge, on a line that may be the same thing as another (line.alike). */
  onCombine: (line: ShoppingLine) => void;
  /** Opens the lines this one is made of. */
  onOriginals: (line: ShoppingLine) => void;
  /** Arrow keys on an item move between items, across groups. */
  onMove: (line: ShoppingLine, to: MoveTarget) => void;
  checkboxRef: (element: HTMLButtonElement | null) => void;
  /** Someone else in the household who put this on the list (ADR 034): their picture, and "Added by" for readers. */
  addedBy?: { displayName: string; avatarUrl: string | null } | null;
};

const MOVE_KEYS: Record<string, MoveTarget> = { ArrowDown: "next", ArrowUp: "previous", Home: "first", End: "last" };

/** "50 g + 2 tbsp" may only break after the plus, never between a number and its unit. */
function unbroken(amount: string): string {
  const parts = amount.split(" + ");
  return parts.length > 1 ? parts.map((part) => part.replaceAll(" ", "\u00a0")).join("\u00a0+ ") : amount;
}

const menuItemClass =
  "relative flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-xl px-3 py-1.5 text-[15px] text-text outline-none data-[highlighted]:bg-element";

/**
 * One line on the list, which may stand for several rows (ADR 057). Click or Space checks it off. With the
 * keyboard: arrows move, E edits in place, Delete removes. The row's own buttons (have at home, edit, remove) show on hover or focus with a mouse, always on touch;
 * on a phone's width they are in a menu behind one button.
 */
export function ShoppingItemRow(props: ShoppingItemRowProps) {
  const [editing, setEditing] = useState(false);
  const ownCheckbox = useRef<HTMLButtonElement | null>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false;
      ownCheckbox.current?.focus();
    }
  }, [editing]);

  const stopEditing = () => {
    returnFocus.current = true;
    setEditing(false);
  };

  if (editing) return <EditRow {...props} onDone={stopEditing} />;
  return (
    <ViewRow
      {...props}
      checkboxRef={(element) => {
        ownCheckbox.current = element;
        props.checkboxRef(element);
      }}
      onEdit={() => setEditing(true)}
      focusRow={() => ownCheckbox.current?.focus({ preventScroll: true })}
    />
  );
}

function ViewRow({
  line,
  language,
  onToggle,
  onRemove,
  onKeepAtHome,
  onCombine,
  onOriginals,
  onMove,
  checkboxRef,
  onEdit,
  focusRow,
  addedBy,
}: ShoppingItemRowProps & { onEdit: () => void; focusRow: () => void }) {
  const { t } = useTranslation();
  const amount = amountText(line.amounts, language);
  const origins = originsText(line, t);
  const alike = line.alike.length > 0 ? t("list.alsoListed", { count: line.alike.length + 1 }) : null;
  const addedByText = addedBy ? t("household.addedBy", { name: addedBy.displayName }) : null;

  /** From the menu: the row takes the focus first, so the page hands it on to the next item instead of losing it. */
  function withRowFocus(action: (line: ShoppingLine) => void) {
    focusRow();
    action(line);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const move = MOVE_KEYS[event.key];
    if (move) {
      event.preventDefault();
      onMove(line, move);
    } else if (event.key === "e" || event.key === "E" || event.key === "F2") {
      event.preventDefault();
      onEdit();
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onRemove(line);
    }
  }

  return (
    <li className="group flex flex-wrap items-center gap-1 rounded-2xl pe-1 transition-colors hover:bg-element">
      <button
        ref={checkboxRef}
        type="button"
        role="checkbox"
        data-track="shopping_list.item.toggle"
        aria-checked={line.checked}
        aria-label={[line.name, amount, origins, alike, addedByText].filter(Boolean).join(", ")}
        aria-keyshortcuts="ArrowDown ArrowUp E Delete"
        data-list-item
        onClick={() => onToggle(line)}
        onKeyDown={onKeyDown}
        // The row wraps: this and its buttons, then the small notes on a line of their own.
        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 py-2 text-start max-sm:basis-[calc(100%-3.25rem)]"
      >
        <CheckMark checked={line.checked} />
        {/* On a phone anything small about the item goes under its name, which gets the width (PIN-256). */}
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="flex max-w-full min-w-0 items-center gap-2 sm:flex-1">
            <span
              className={cn(
                "min-w-0 text-[15px] font-semibold [overflow-wrap:anywhere]",
                line.checked ? "text-muted line-through decoration-muted/70" : "text-text",
              )}
            >
              {line.name}
            </span>
            {addedBy && addedByText ? (
              // Right after the name, so it reads as "olive oil, added by Avi" and never floats in the space the
              // hover actions keep. Screen readers get it from the row's label above; the name shows on hover.
              <Tooltip label={addedByText}>
                <span data-testid="added-by" aria-hidden className={cn("shrink-0", line.checked && "opacity-60")}>
                  <MemberAvatar name={addedBy.displayName} avatarUrl={addedBy.avatarUrl} className="h-6 w-6 text-[24px] ring-1 ring-border" />
                </span>
              </Tooltip>
            ) : null}
          </span>
          {amount ? (
            <span dir="auto" className={cn("text-sm tabular-nums sm:max-w-[40%] sm:shrink-0 sm:text-end", line.checked ? "text-muted/70" : "text-muted")}>
              {unbroken(amount)}
            </span>
          ) : null}
        </span>
      </button>
      {origins || alike ? (
        // Under the name (44 px in: the row's padding, the tick box and the gap). Beside it, two of these in a long
        // language leave the name no room.
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 order-last basis-full ps-11 pb-2.5">
          {origins ? (
            <button
              type="button"
              data-track="shopping_list.item.originals"
              aria-label={`${line.name}: ${origins}`}
              onClick={() => onOriginals(line)}
              // The ::after makes the small text 44 px tall to a finger without making it look bigger.
              className="relative text-start text-xs font-semibold text-muted underline decoration-border underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-3.5 hover:text-text hover:decoration-current"
            >
              {origins}
            </button>
          ) : null}
          {alike ? (
            <button
              type="button"
              data-track="shopping_list.item.duplicate_badge"
              onClick={() => onCombine(line)}
              className="relative shrink-0 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-bold whitespace-nowrap text-warning after:absolute after:inset-x-0 after:-inset-y-2.5 hover:brightness-95"
            >
              {alike}
            </button>
          ) : null}
        </div>
      ) : null}
      <RowMenu
        line={line}
        onEdit={onEdit}
        onOriginals={() => onOriginals(line)}
        onKeepAtHome={() => withRowFocus(onKeepAtHome)}
        onRemove={() => withRowFocus(onRemove)}
      />
      <div className="hidden shrink-0 items-center transition-opacity sm:flex pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100">
        {!line.checked ? (
          <IconButton
            label={t("list.keepThisLabel", { name: line.name })}
            trackId="shopping_list.item.keep_in_pantry"
            icon={<Home className="h-[18px] w-[18px]" />}
            onClick={() => onKeepAtHome(line)}
          />
        ) : null}
        {isRenamed(line) ? (
          <IconButton
            label={t("list.seeOriginal")}
            trackId="shopping_list.item.originals"
            icon={<ScrollText className="h-[18px] w-[18px]" />}
            onClick={() => onOriginals(line)}
          />
        ) : (
          // Its room, so the amounts of all rows line up.
          <span aria-hidden className="w-11" />
        )}
        <IconButton label={t("list.editItemLabel", { name: line.name })} trackId="shopping_list.item.edit" icon={<Pencil className="h-[18px] w-[18px]" />} onClick={onEdit} />
        <IconButton
          label={t("list.removeItemLabel", { name: line.name })}
          trackId="shopping_list.item.remove"
          icon={<Trash2 className="h-[18px] w-[18px]" />}
          onClick={() => onRemove(line)}
          className="hover:text-danger"
        />
      </div>
    </li>
  );
}

/** On a phone the row's actions sit behind this one button, so the name gets the width (PIN-256). */
function RowMenu({
  line,
  onEdit,
  onOriginals,
  onKeepAtHome,
  onRemove,
}: {
  line: ShoppingLine;
  onEdit: () => void;
  onOriginals: () => void;
  onKeepAtHome: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    // Not modal: an action moves the focus (to the edit field, or to the next item) while the menu is still closing.
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <IconButton
          label={t("list.itemMoreLabel", { name: line.name })}
          trackId="shopping_list.item.more"
          icon={<MoreHorizontal className="h-5 w-5" />}
          tooltip={false}
          className="sm:hidden"
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          collisionPadding={12}
          className="z-50 min-w-52 animate-pop-in rounded-2xl border border-border bg-surface p-1.5 shadow-lift sm:hidden"
        >
          {!line.checked ? (
            <Menu.Item className={menuItemClass} data-track="shopping_list.item.keep_in_pantry" onSelect={onKeepAtHome}>
              <Home aria-hidden className="h-[18px] w-[18px] shrink-0 text-muted" />
              <span>
                {t("list.keepThis")}
                <span className="block text-xs text-muted">{t("list.keepThisHint")}</span>
              </span>
            </Menu.Item>
          ) : null}
          <Menu.Item className={menuItemClass} data-track="shopping_list.item.edit" onSelect={onEdit}>
            <Pencil aria-hidden className="h-[18px] w-[18px] shrink-0 text-muted" />
            {t("common.edit")}
          </Menu.Item>
          {isRenamed(line) ? (
            <Menu.Item className={menuItemClass} data-track="shopping_list.item.originals" onSelect={onOriginals}>
              <ScrollText aria-hidden className="h-[18px] w-[18px] shrink-0 text-muted" />
              {t("list.seeOriginal")}
            </Menu.Item>
          ) : null}
          <Menu.Separator className="my-1.5 h-px bg-border" />
          <Menu.Item className={cn(menuItemClass, "text-danger")} data-track="shopping_list.item.remove" onSelect={onRemove}>
            <Trash2 aria-hidden className="h-[18px] w-[18px] shrink-0" />
            {t("common.remove")}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Editing in place: Enter saves, Escape puts it back as it was. */
function EditRow({ line, onSave, onDone }: ShoppingItemRowProps & { onDone: () => void }) {
  const { t } = useTranslation();
  const [before] = useState(() => editFields(line));
  const [name, setName] = useState(before.name);
  const [quantityText, setQuantityText] = useState(before.quantity != null ? String(before.quantity) : "");
  const [unit, setUnit] = useState(before.unit ?? "");
  const [error, setError] = useState<string | null>(null);

  function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("list.enterItemName"));
      return;
    }
    const quantity = parseQuantity(quantityText);
    if (!quantity.ok) {
      setError(t("list.positiveQuantity"));
      return;
    }
    onSave(line, editPatch(line, { name, quantity: quantity.quantity, unit }));
    onDone();
  }

  const field =
    "h-11 min-w-0 rounded-btn border border-border bg-surface px-3 text-base text-text placeholder:text-muted/80 transition-[border-color,box-shadow] hover:border-muted/60 focus:border-primary focus:ring-4 focus:ring-primary/15";

  return (
    <li className="rounded-2xl bg-element p-2">
      <form
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onDone();
          }
        }}
        noValidate
        aria-label={t("list.editItem")}
        className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
      >
        <input
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          aria-label={t("list.itemName")}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `edit-error-${line.id}` : undefined}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          maxLength={120}
          autoComplete="off"
          className={cn(field, "basis-full sm:flex-1 sm:basis-auto")}
        />
        <input
          value={quantityText}
          onChange={(event) => {
            setQuantityText(event.target.value);
            setError(null);
          }}
          aria-label={t("a11y.quantity")}
          placeholder={t("list.quantityShort")}
          inputMode="decimal"
          maxLength={10}
          autoComplete="off"
          className={cn(field, "w-20 px-2 text-center tabular-nums")}
        />
        <input
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
          aria-label={t("list.unit")}
          placeholder={t("list.unit")}
          maxLength={30}
          autoComplete="off"
          className={cn(field, "w-0 flex-1 sm:w-28 sm:flex-none")}
        />
        <div className="flex shrink-0 items-center">
          <IconButton
            type="submit"
            label={t("common.save")}
            trackId="shopping_list.edit.save"
            icon={<Check className="h-5 w-5" />}
            className="text-primary-text hover:text-primary-text"
          />
          <IconButton label={t("common.cancel")} trackId="shopping_list.edit.cancel" icon={<X className="h-5 w-5" />} onClick={onDone} />
        </div>
      </form>
      {error ? (
        <p id={`edit-error-${line.id}`} role="alert" className="mt-1.5 px-1 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}
