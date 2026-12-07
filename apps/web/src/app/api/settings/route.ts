import { SettingsChange } from "@kinemate/schema";
import { loadSettings, saveSettings } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

export const GET = defineRoute({ handler: loadSettings });

export const POST = defineRoute({ input: SettingsChange, handler: saveSettings });
