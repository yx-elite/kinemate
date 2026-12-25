import { SettingsChange } from "@kinemate/schema";
import { saveSettings } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

export const POST = defineRoute({ input: SettingsChange, handler: saveSettings });
