"use client";

import { useParams } from "next/navigation";
import { DemoSettings } from "@/components/DemoSettings";
import { DownloadRecipes } from "@/components/DownloadRecipes";
import { FixUpTools } from "@/components/FixUpTools";
import { FoodPreferences } from "@/components/FoodPreferences";
import { HouseholdSettings } from "@/components/HouseholdSettings";
import { ListLinkSettings } from "@/components/ListLinkSettings";
import { RecipeShortcutSettings } from "@/components/RecipeShortcutSettings";
import { ShareSettings } from "@/components/ShareSettings";
import { StoreSettings } from "@/components/StoreSettings";
import { UsageSettings } from "@/components/UsageSettings";
import PushAlertsButton from "../PushAlertsButton";

const SECTIONS: Record<string, React.ComponentType> = {
  household: HouseholdSettings,
  food: FoodPreferences,
  stores: StoreSettings,
  "list-link": ListLinkSettings,
  alerts: PushAlertsButton,
  sharing: ShareSettings,
  shortcut: RecipeShortcutSettings,
  download: DownloadRecipes,
  tidy: FixUpTools,
  demo: DemoSettings,
  usage: UsageSettings,
};

export default function SettingsSectionPage() {
  const { section } = useParams<{ section: string }>();
  const Section = SECTIONS[section];
  if (!Section) return <p className="text-ink-light">There&apos;s no settings page here.</p>;
  return <Section />;
}
