import {
  Archive,
  CircleHelp,
  Coins,
  House,
  PartyPopper,
  Languages,
  Mail,
  Palette,
  Refrigerator,
  Scale,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

export type SettingsSectionId =
  | "account"
  | "credits"
  | "recipe"
  | "household"
  | "pantry"
  | "events"
  | "recipes"
  | "appearance"
  | "language"
  | "emails"
  | "support"
  | "legal";

export type SettingsSection = {
  id: SettingsSectionId;
  href: string;
  /** Translation key for its name, in the menu and as the page's heading. */
  labelKey: string;
  /** A line under the heading, and under the name in the phone menu. */
  hintKey?: string;
  icon: LucideIcon;
};

/**
 * The settings pages, in menu order. The paths are the mobile app's (`/settings/recipe`, `/settings/appearance`…), so
 * old links keep working. Account is new on the web: on a wide screen it is also what `/settings` shows.
 * "Your recipes" (`/settings/recipes`) is mobile's group of the same name: the PDF cookbook and the recipe backup.
 */
export const SETTINGS_GROUPS: { titleKey: string; sections: SettingsSection[] }[] = [
  {
    titleKey: "web.account",
    sections: [
      { id: "account", href: "/settings/account", labelKey: "web.account", hintKey: "web.settings.accountHint", icon: UserRound },
      // The credits page itself is PIN-141.
      { id: "credits", href: "/settings/credits", labelKey: "settings.plan", icon: Coins },
    ],
  },
  {
    titleKey: "settings.yourSettings",
    sections: [
      { id: "recipe", href: "/settings/recipe", labelKey: "settings.recipePreferences", hintKey: "settings.recipePreferencesHint", icon: UtensilsCrossed },
      // The people you live with share the list, the pantry and "Always have" (ADR 034). Same path on mobile.
      { id: "household", href: "/settings/household", labelKey: "household.title", hintKey: "household.settingsHint", icon: House },
      // What's at home, from photos of the fridge and cupboards (PIN-181). The mobile app's page has the same path.
      { id: "pantry", href: "/settings/pantry", labelKey: "pantry.title", hintKey: "pantry.settingsHint", icon: Refrigerator },
      // Events and their menus (PIN-223). Not a settings page: the row leads to a page of its own.
      { id: "events", href: "/events", labelKey: "events.title", hintKey: "events.subtitle", icon: PartyPopper },
      { id: "recipes", href: "/settings/recipes", labelKey: "settings.yourRecipes", hintKey: "settings.yourRecipesHint", icon: Archive },
      { id: "appearance", href: "/settings/appearance", labelKey: "settings.appearance", hintKey: "settings.appearanceHint", icon: Palette },
      { id: "language", href: "/settings/language", labelKey: "settings.languageAndRegion", hintKey: "web.settings.languageHint", icon: Languages },
      // Tips and reminders by email (PIN-189). The mobile app's page of the same path also has reminder pushes.
      { id: "emails", href: "/settings/emails", labelKey: "messages.titleWeb", hintKey: "messages.hint", icon: Mail },
    ],
  },
  {
    titleKey: "web.settings.helpGroup",
    sections: [
      { id: "support", href: "/settings/support", labelKey: "settings.helpSupport", hintKey: "settings.helpSupportHint", icon: CircleHelp },
      { id: "legal", href: "/settings/legal", labelKey: "settings.legal", hintKey: "settings.legalHint", icon: Scale },
    ],
  },
];

export const SETTINGS_SECTIONS = SETTINGS_GROUPS.flatMap((group) => group.sections);

/**
 * The way into the admin pages (PIN-144), shown to admins only. One row: the admin pages list each other along
 * their top, so Settings doesn't repeat them.
 */
export const ADMIN_LINK = { href: "/admin/dashboard", labelKey: "settings.adminTitle", hintKey: "settings.adminBody" } as const;

/** The settings page at `path` (without the /app base), or null for the settings home (`/settings`). */
export function settingsSectionFor(path: string): SettingsSection | null {
  const clean = path.replace(/\/+$/, "");
  return SETTINGS_SECTIONS.find((section) => clean === section.href || clean.startsWith(`${section.href}/`)) ?? null;
}
