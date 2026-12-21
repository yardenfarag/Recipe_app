"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";

import { APP_LANGUAGES } from "@shared/lib/appLanguages";
import { chatLanguageOf, type ChatLanguage } from "@shared/lib/recipeChat/types";

/** The app languages Pinchat answers in, each by its own name. */
const LANGUAGES = APP_LANGUAGES.filter((lang) => chatLanguageOf(lang.code) === lang.code);

/** The language conversation mode listens in: a pill on the listening bar that opens the app's own menu. */
export function ListenLanguageMenu({ value, onChange }: { value: ChatLanguage; onChange: (language: ChatLanguage) => void }) {
  const { t } = useTranslation();
  const label = t("recipeChat.talkLanguage");
  const current = LANGUAGES.find((lang) => lang.code === value);
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${current?.nativeLabel ?? value}`}
          data-testid="chat-talk-language"
          data-track="recipe_chat.talk.language"
          className="group inline-flex h-11 max-w-30 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface ps-3.5 pe-2.5 text-sm font-semibold text-text transition-colors hover:bg-element data-[state=open]:bg-element"
        >
          <span lang={value} className="truncate">
            {current?.nativeLabel ?? value}
          </span>
          <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          data-testid="chat-talk-language-menu"
          className="z-50 min-w-52 animate-pop-in rounded-2xl border border-border bg-surface p-1.5 shadow-lift"
        >
          <Menu.Label className="px-3 pt-1.5 pb-1 text-xs font-semibold text-muted">{label}</Menu.Label>
          <Menu.RadioGroup value={value} onValueChange={(next) => onChange(chatLanguageOf(next))}>
            {LANGUAGES.map((lang) => (
              <Menu.RadioItem
                key={lang.code}
                value={lang.code}
                data-track={`recipe_chat.talk.language.${lang.code}`}
                className="flex h-10 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] text-text outline-none select-none data-[highlighted]:bg-element data-[state=checked]:font-semibold pointer-coarse:h-11"
              >
                <span lang={lang.code} className="flex-1">
                  {lang.nativeLabel}
                </span>
                <Menu.ItemIndicator>
                  <Check aria-hidden className="h-4 w-4 text-primary-text" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
