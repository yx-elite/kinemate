"use client";

import { SUPPLIES } from "@kinemate/make";
import { ANY_MAKER, type SupplyKind } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ChevronRight, Package } from "lucide-react";
import { BoxMenu, BoxMenuTitle } from "@/components/motion/agent-choice";
import { useSavedChoices } from "@/components/saved-choices";
import { DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuDetail, DropdownMenuRadioGroup, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, noteClass } from "@/components/ui/dropdown-menu";

/** Whose bought parts Kinora takes, one row for each kind there is real data of. What you choose stays for the next machine. */
export function SuppliersMenu({ disabled }: { disabled?: boolean }) {
  const { choices, choose } = useSavedChoices();
  const kinds = (Object.keys(SUPPLIES) as SupplyKind[]).filter((kind) => SUPPLIES[kind].length > 0);
  const word = (maker: string) => (maker === ANY_MAKER ? t("make.suppliers.auto") : maker);
  const now = (kind: SupplyKind) => choices.suppliers[kind] ?? ANY_MAKER;
  const makers = [...new Set(kinds.map(now).filter((maker) => maker !== ANY_MAKER))].join(", ") || word(ANY_MAKER);
  const shown = t("make.suppliers.chosen", { makers });
  return (
    <BoxMenu icon={Package} shown={shown} label={shown} disabled={disabled} className="min-w-0 shrink" menuClassName="w-64">
      <BoxMenuTitle>{t("make.suppliers.name")}</BoxMenuTitle>
      {kinds.map((kind) => (
        <DropdownMenuSub key={kind}>
          <DropdownMenuSubTrigger>
            {t(`make.suppliers.kinds.${kind}`)}
            <DropdownMenuDetail>{word(now(kind))}</DropdownMenuDetail>
            <ChevronRight className="text-muted-foreground" />
          </DropdownMenuSubTrigger>
          <DropdownMenuContent side="right" align="start" sideOffset={0} alignOffset={-4} className="w-auto min-w-36">
            <DropdownMenuRadioGroup aria-label={t(`make.suppliers.kinds.${kind}`)} value={now(kind)} onValueChange={(maker) => void choose({ suppliers: { [kind]: maker as string } })}>
              {[ANY_MAKER, ...SUPPLIES[kind]].map((maker) => (
                <DropdownMenuCheckItem key={maker} value={maker}>
                  <span className="flex-1">{word(maker)}</span>
                </DropdownMenuCheckItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenuSub>
      ))}
      <DropdownMenuSeparator />
      <p className={noteClass}>{t("make.suppliers.autoAbout")}</p>
    </BoxMenu>
  );
}
