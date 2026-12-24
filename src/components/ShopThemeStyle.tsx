import { TrialEndedError, state, withStore } from "@/server/db";
import { themeCss } from "@/lib/theme-color";

/**
 * The restaurant's own colours, written into the page on the server so the first paint is already
 * in that shop's colour (no flash of the default green). Each restaurant reads only its own store.
 */
export async function ShopThemeStyle() {
  let color: string | null = null;
  let dark: string | null = null;
  try {
    [color, dark] = await withStore({}, () => [state().settings.receipt?.themeColor ?? null, state().settings.receipt?.darkColor ?? null] as const);
  } catch (e) {
    if (e instanceof TrialEndedError) return null; // the shop-paused screen shows instead
    throw e; // includes Next's "render this at request time" signal

  }
  return <style precedence="default" href={`shop-theme-${color ?? "default"}-${dark ?? "default"}`}>
      {themeCss(color, dark)}
    </style>;
}
