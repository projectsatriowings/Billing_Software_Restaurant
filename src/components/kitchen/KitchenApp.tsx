"use client";

import { ChefHat } from "lucide-react";
import { StaffGate } from "@/components/staff/StaffGate";
import { KitchenScreen } from "./KitchenScreen";

/** Kitchen screen behind the staff PIN. */
export function KitchenApp() {
  return (
    <StaffGate area="kitchen" title="Kitchen sign-in" icon={<ChefHat className="size-8" />}>
      {(onSignedOut) => <KitchenScreen onSignedOut={onSignedOut} />}
    </StaffGate>
  );
}
