import type { IconName } from "@/components/Icon";

export interface SettingsSection {
  id: string;
  title: string;
  hint: string;
  icon: IconName;
}

// The Settings menu, in order. Each one opens at /settings/<id>.
export const SETTINGS_GROUPS: { label: string; sections: SettingsSection[] }[] = [
  {
    label: "Home",
    sections: [
      { id: "household", title: "Household", hint: "Name and invite code", icon: "today" },
      { id: "food", title: "Food preferences", hint: "Used for recipe ideas", icon: "pot" },
    ],
  },
  {
    label: "Groceries",
    sections: [
      { id: "stores", title: "Grocery stores", hint: "The tabs on your list", icon: "list" },
      { id: "list-link", title: "Family list link", hint: "Add items without signing in, or with Siri", icon: "message" },
      { id: "alerts", title: "Grocery alerts", hint: "Notifications on this device", icon: "timer" },
    ],
  },
  {
    label: "Recipes",
    sections: [
      { id: "sharing", title: "Public sharing", hint: "A read-only link to your recipes", icon: "recipes" },
      { id: "shortcut", title: "Save from Instagram and TikTok", hint: "An iPhone shortcut for Safari", icon: "camera" },
      { id: "download", title: "Download my recipes", hint: "A backup you can print", icon: "jar" },
      { id: "tidy", title: "Tidy old recipes", hint: "Missing times, messy categories", icon: "pencil" },
      { id: "demo", title: "Public demo", hint: "Update what visitors see", icon: "image" },
      { id: "usage", title: "Usage", hint: "Who comes back, and AI use", icon: "history" },
    ],
  },
];
