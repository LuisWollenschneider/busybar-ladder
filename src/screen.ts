import { device } from "@shared/device";
import type { Element } from "./view.ts";

/**
 * Whether two elements are the same, field by field (arrays one level deep). The bitmaps' strings are cached, so this
 * mostly compares references: hashing each frame's JSON instead took about 200 ms on the bar.
 */
function same(a: Element, b: Element): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return false;
  }
  return true;
}

/**
 * Sends frames to the displays: only the elements that changed, and clears ids a frame no longer has. One request is
 * in flight at a time; a newer frame replaces the waiting one, so a slow bar drops frames instead of queueing them.
 * Frames are built only when about to be sent, so a fast wheel spin costs one build per request, not per click.
 */
export function createScreen(app: string, report: (err: unknown) => void) {
  /** Element id → the element as last sent; null while unknown (at the start, or after a failed request). */
  let shown: Map<string, Element> | null = null;
  let busy = false;
  let pending: { build: () => Element[]; led?: string } | null = null;

  async function send(elements: Element[], led: string | undefined): Promise<void> {
    const before = shown;
    shown = null;
    const next = new Map(elements.map((e): [string, Element] => [e.id, e]));
    let changed = elements;
    if (before) {
      changed = elements.filter((e) => {
        const old = before.get(e.id);
        return old === undefined || !same(old, e);
      });
    } else {
      // Clears what a failed request may have left; refused when nothing of the app is shown.
      await device.DisplayClear({ application_name: app }).catch(() => undefined);
    }
    // The LED blink rides on a draw request: with nothing changed, one element carries it.
    if (changed.length === 0 && led && elements.length > 0) changed = [elements[0]];
    if (changed.length > 0) {
      // busy-lib's element types are stricter than the firmware; these follow the firmware.
      await device.DisplayDraw({ application_name: app, priority: 50, led_notification_color: led, elements: changed } as never);
    }
    // Cleared after the draw, so the new frame shows one request sooner.
    const gone = before ? [...before.keys()].filter((id) => !next.has(id)) : [];
    if (gone.length > 0) await device.DisplayClear({ application_name: app, element_ids: gone });
    shown = next;
  }

  return {
    /** Shows exactly what `build` returns, built once the screen is free; `led` ("#RRGGBBAA") blinks the light once. */
    draw(build: () => Element[], led?: string): void {
      pending = { build, led: led ?? pending?.led };
      if (busy) return;
      busy = true;
      void (async () => {
        while (pending) {
          const frame = pending;
          pending = null;
          try {
            await send(frame.build(), frame.led);
          } catch (err) {
            report(err);
          }
        }
        busy = false;
      })();
    },
  };
}
