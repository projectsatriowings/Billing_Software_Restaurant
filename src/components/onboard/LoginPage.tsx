"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchStaff, type StaffInfo } from "./kit";
import { LoginScreen } from "./LoginScreen";

/** /login: shows this device's restaurant (if any); once signed in, opens its counter or kitchen. */
export function LoginPage() {
  const router = useRouter();
  const [info, setInfo] = useState<StaffInfo | null>(null);

  useEffect(() => {
    let alive = true;
    fetchStaff()
      .then((d) => {
        if (!alive) return;
        // already signed in on this device: straight to the counter
        if (d.staff && d.tenant) router.replace(`/r/${d.tenant.slug}/counter`);
        else setInfo(d);
      })
      .catch(() => alive && setInfo({ staff: false, mode: "password", tenant: null }));
    return () => {
      alive = false;
    };
  }, [router]);

  if (!info) return <div className="min-h-dvh bg-backdrop" />;
  return (
    <LoginScreen
      tenant={info.mode === "password" ? info.tenant : null}
      notice={info.error ?? null}
      onSignedIn={({ slug, view }) => router.replace(`/r/${slug}/${view}`)}
    />
  );
}
