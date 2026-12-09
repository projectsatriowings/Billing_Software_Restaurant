import { Store } from "lucide-react";

/** Guests' screen when the restaurant's free trial has ended and it hasn't chosen a plan yet. */
export function ShopPaused() {
  return (
    <div className="grid min-h-dvh place-items-center bg-backdrop p-6 text-ink-text">
      <div className="w-full max-w-[380px] rounded-[32px] bg-white p-8 text-center shadow-lift">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-leaf-100 text-leaf-600">
          <Store className="size-7" />
        </span>
        <h1 className="mt-4 text-[22px] font-extrabold tracking-tight">Ordering is paused</h1>
        <p className="mt-1.5 text-[13.5px] font-semibold leading-normal text-muted">This restaurant isn&apos;t taking orders on the QR menu right now. Please order with the staff — thank you!</p>
      </div>
    </div>
  );
}
