"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchStaff, type StaffInfo } from "./kit";
import { LoginScreen } from "./LoginScreen";
import { ShopLoading } from "@/components/ShopLogo";

/** /login: shows this device's restaurant (if any); once signed in, opens its counter or kitchen. */
export function LoginPage() {
  const router = useRouter();
  const [info, setInfo] = useState<StaffInfo | null>(null);
  // /login?tab=kitchen opens the Kitchen tab (and doesn't jump to a screen this device is already signed in to)
  const [tab] = useState<"counter" | "kitchen">(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "kitchen" ? "kitchen" : "counter"));

  useEffect(() => {
    let alive = true;
    // a slow server never leaves a blank page: after 10 s show the sign-in form
    const slow = setTimeout(() => alive && setInfo((i) => i ?? { staff: false, mode: "password", tenant: null }), 10_000);
    fetchStaff()
      .then((d) => {
        if (!alive) return;
        // already signed in on this device: straight to that screen
        if (tab === "counter" && d.staff && d.tenant) router.replace(`/r/${d.tenant.slug}/counter`);
        else if (d.kitchen && d.tenant && (tab === "kitchen" || !d.staff)) router.replace(`/r/${d.tenant.slug}/kitchen`);
        else setInfo(d);
      })
      .catch(() => alive && setInfo({ staff: false, mode: "password", tenant: null }));
    return () => {
      alive = false;
      clearTimeout(slow);
    };
  }, [router, tab]);

  // checking this device — or already signed in and opening the counter
  if (!info) return <ShopLoading />;
  return (
    <LoginScreen
      area={tab}
      tenant={info.mode === "password" ? info.tenant : null}
      notice={info.error ?? null}
      onSignedIn={({ slug, view }) => router.replace(`/r/${slug}/${view}`)}
    />
  );
}
