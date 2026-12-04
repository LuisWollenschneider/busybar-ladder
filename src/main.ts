/**
 * Ladder: an Elo ranking for anything played one against one: board games, table tennis, darts, chess, video games.
 *
 * The players' names come from the settings, as one comma-separated list. Pick two players, say who won (or that it was a draw), and the ratings
 * move by the Elo system: beating a stronger player gains more than beating a weaker one.
 *
 *   Ranking   Wheel: scroll       OK / Start: new match, starting with the player shown
 *             OK held: undo the last match      Start held: reset the ladder      Back: quit
 *   Players   Wheel: change the player          OK / Start: next                  Back: previous step
 *   Result    Wheel: left wins / draw / right wins                OK / Start: save   Back: change the players
 */

import { device } from "@shared/device";
import { loadValues, type SettingsValues } from "@shared/settings";
import manifest from "./appmeta/manifest.json";
import {
  deltas, emptyLadder, expected, type Entry, type Ladder, type Options, parseLadder, player, prune, rankOf, ranking,
  record, type Score, undo,
} from "./elo.ts";
import { createScreen } from "./screen.ts";
import {
  backLines, backStakes, backTable, type Element, EVEN, frontConfirm, frontEmpty, frontRanking, frontSplash,
  frontVersus, LEADER, type Side, signed, type Splash, UP,
} from "./view.ts";

const APP = manifest.id;
const STORE_KEY = "ladder";
const SPLASH_MS = 4000;
const LEADER_MS = 6000;

const SOUNDS = { win: "sounds/win.snd", draw: "sounds/draw.snd", leader: "sounds/leader.snd" } as const;

type Mode =
  | { k: "empty" }
  | { k: "ranking" }
  | { k: "pick"; step: "a" | "b"; a: string; b: string }
  | { k: "result"; a: string; b: string; pick: -1 | 0 | 1 | null }
  | { k: "splash"; s: Splash; until: number }
  | { k: "confirm"; what: "undo" | "reset" };

type Settings = { names: string[]; o: Options; sound: boolean };

const report = (err: unknown) => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

/** A settings name as the bar's fonts draw it: printable ASCII, capitals, single spaces, 10 characters at most. */
function cleanName(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  return raw.toUpperCase().replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim().slice(0, 10).trim();
}

function readSettings(values: SettingsValues): Settings {
  // One comma-separated list: each name trimmed, empty ones and repeats dropped.
  const names: string[] = [];
  const list = typeof values.players === "string" ? values.players : "";
  for (const part of list.split(",")) {
    const name = cleanName(part);
    if (name && !names.includes(name)) names.push(name);
  }
  const k = Number(values.k_factor);
  const start = Number(values.start_rating);
  return {
    names,
    o: {
      k: [16, 24, 32, 48].includes(k) ? k : 32,
      start: [1000, 1200, 1500].includes(start) ? start : 1000,
      boost: values.boost !== false,
    },
    sound: values.sound !== false,
  };
}

function main(): void {
  const screen = createScreen(APP, report);
  let settings: Settings = readSettings({});
  let ladder: Ladder = emptyLadder();
  try {
    ladder = parseLadder(localStorage.getItem(STORE_KEY));
  } catch (err) {
    report(err);
  }

  let mode: Mode = { k: "empty" };
  /** The ranking's player on screen, by name, so it stays put when the order changes. */
  let focus = "";
  let stopped = false;
  let refresh: ReturnType<typeof setTimeout> | null = null;

  const entries = (): Entry[] => ranking(ladder, settings.names, settings.o);
  const indexOf = (list: Entry[], name: string) => Math.max(0, list.findIndex((e) => e.name === name));

  function sideOf(name: string, delta: number | null): Side {
    return { name, rating: player(ladder, name, settings.o).r, delta };
  }

  /** Both players' rating changes for each result: [label, change for a, change for b]. */
  function stakes(a: string, b: string): Array<[string, number, number]> {
    const out: Array<[string, number, number]> = [];
    for (const [label, s] of [[`${a} WINS`, 1], ["DRAW", 0.5], [`${b} WINS`, 0]] as const) {
      const [da, db] = deltas(ladder, a, b, s as Score, settings.o);
      out.push([label, da, db]);
    }
    return out;
  }

  function matchesNote(): string {
    return ladder.n === 1 ? "1 MATCH" : `${ladder.n} MATCHES`;
  }

  function build(): Element[] {
    const list = entries();
    switch (mode.k) {
      case "empty":
        return [
          ...frontEmpty(),
          ...backLines("LADDER", [
            "Add 2 or more players, separated",
            "by commas: APPS > Ladder > Setup",
            "on the bar, or the bar's web page.",
            "BACK  quit",
          ]),
        ];
      case "ranking": {
        const i = indexOf(list, focus);
        return [...frontRanking(list[i], i, list.length), ...backTable(list, i, "LADDER", matchesNote())];
      }
      case "pick": {
        const { step, a, b } = mode;
        if (step === "a") {
          return [
            ...frontVersus({ a: sideOf(a, null), b: null, active: "a", pick: null }),
            ...backTable(list, indexOf(list, a), "PLAYER 1", "WHEEL  OK"),
          ];
        }
        const rest = list.filter((e) => e.name !== a);
        return [
          ...frontVersus({ a: sideOf(a, null), b: sideOf(b, null), active: "b", pick: null }),
          ...backTable(rest, indexOf(rest, b), `VS ${a}`, "WHEEL  OK"),
        ];
      }
      case "result": {
        const { a, b, pick } = mode;
        const s = stakes(a, b);
        const chosen = pick === null ? null : s[pick + 1];
        const front = frontVersus({
          a: sideOf(a, chosen ? chosen[1] : null),
          b: sideOf(b, chosen ? chosen[2] : null),
          active: null,
          pick,
        });
        const pa = player(ladder, a, settings.o);
        const pb = player(ladder, b, settings.o);
        return [...front, ...backStakes(sideOf(a, null), sideOf(b, null), expected(pa.r, pb.r), s)];
      }
      case "splash": {
        const i = indexOf(list, mode.s.winner);
        return [...frontSplash(mode.s), ...backTable(list, i, "LADDER", matchesNote())];
      }
      case "confirm": {
        const last = ladder.m[ladder.m.length - 1];
        if (mode.what === "undo" && last) {
          const [a, b, s, da, db] = last;
          const what = s === 0.5 ? `${a} DREW ${b}` : s === 1 ? `${a} BEAT ${b}` : `${b} BEAT ${a}`;
          return [
            ...frontConfirm("undo", what),
            ...backLines("UNDO LAST MATCH?", [what, `${a} ${signed(-da)}   ${b} ${signed(-db)}`, "OK  undo", "BACK  keep it"]),
          ];
        }
        return [
          ...frontConfirm("reset", "HOLD START"),
          ...backLines("RESET THE LADDER?", [
            "Every rating and record goes back",
            "to the start. This cannot be undone.",
            "Hold START  reset",
            "BACK  keep it",
          ]),
        ];
      }
    }
  }

  function draw(led?: string): void {
    if (stopped) return;
    screen.draw(build, led);
  }

  function save(): void {
    try {
      prune(ladder, settings.names);
      localStorage.setItem(STORE_KEY, JSON.stringify(ladder));
    } catch (err) {
      report(err);
    }
  }

  function play(kind: keyof typeof SOUNDS): void {
    if (!settings.sound) return;
    void device.AudioPlay({ application_name: APP, path: SOUNDS[kind] }).catch(report);
  }

  function clearRefresh(): void {
    if (refresh) clearTimeout(refresh);
    refresh = null;
  }

  function toRanking(name?: string): void {
    clearRefresh();
    if (name) focus = name;
    mode = settings.names.length >= 2 ? { k: "ranking" } : { k: "empty" };
    draw();
  }

  function saveResult(a: string, b: string, pick: -1 | 0 | 1): void {
    const s: Score = pick === -1 ? 1 : pick === 1 ? 0 : 0.5;
    const before = entries();
    const [da, db] = record(ladder, a, b, s, settings.o);
    save();
    const after = entries();
    const [winner, loser, wd, ld] = s === 0 ? [b, a, db, da] : [a, b, da, db];
    const rank = rankOf(after, winner);
    const newLeader = s !== 0.5 && rank === 1 && rankOf(before, winner) !== 1;
    const kind: Splash["kind"] = s === 0.5 ? "draw" : newLeader ? "leader" : "win";
    const ms = kind === "leader" ? LEADER_MS : SPLASH_MS;
    mode = {
      k: "splash",
      until: Date.now() + ms,
      s: {
        kind, winner, loser, winnerDelta: wd, loserDelta: ld,
        winnerRating: player(ladder, winner, settings.o).r, winnerRank: rank,
      },
    };
    focus = winner;
    draw(kind === "draw" ? EVEN : kind === "leader" ? LEADER : UP);
    play(kind);
    clearRefresh();
    refresh = setTimeout(() => {
      refresh = null;
      if (mode.k === "splash") toRanking();
    }, ms);
  }

  /** The next name in `names` after `current`, `delta` steps round. */
  function cycle(names: string[], current: string, delta: number): string {
    const i = Math.max(0, names.indexOf(current));
    return names[(i + delta + names.length * 4) % names.length];
  }

  function onInput(event: BusyInputEvent): void {
    const short = event.key !== "encoder" && event.action === "short";
    const go = short && (event.key === "ok" || event.key === "start");
    const back = short && event.key === "back";
    const turn = event.key === "encoder" ? event.delta : 0;

    switch (mode.k) {
      case "empty":
        if (back) quit();
        return;
      case "ranking": {
        const list = entries();
        if (turn) {
          const i = Math.max(0, Math.min(list.length - 1, indexOf(list, focus) + turn));
          if (list[i].name !== focus) {
            focus = list[i].name;
            draw();
          }
        } else if (go) {
          const a = list[indexOf(list, focus)].name;
          // The opponent offered first: the player right below (or above, for the last one).
          const i = indexOf(list, a);
          const b = (list[i + 1] ?? list[i - 1]).name;
          mode = { k: "pick", step: "a", a, b };
          draw();
        } else if (event.key === "ok" && event.action === "long") {
          if (ladder.m.length > 0) {
            mode = { k: "confirm", what: "undo" };
            draw();
          }
        } else if (event.key === "start" && event.action === "long") {
          if (ladder.n > 0 || Object.keys(ladder.p).length > 0) {
            mode = { k: "confirm", what: "reset" };
            draw();
          }
        } else if (back) {
          quit();
        }
        return;
      }
      case "pick": {
        const order = entries().map((e) => e.name);
        if (mode.step === "a") {
          if (turn) {
            mode.a = cycle(order, mode.a, turn);
            if (mode.b === mode.a) mode.b = cycle(order, mode.a, 1);
            draw();
          } else if (go) {
            mode.step = "b";
            if (mode.b === mode.a) mode.b = cycle(order, mode.a, 1);
            draw();
          } else if (back) {
            toRanking();
          }
        } else {
          const a = mode.a;
          const rest = order.filter((n) => n !== a);
          if (turn) {
            mode.b = cycle(rest, mode.b, turn);
            draw();
          } else if (go) {
            mode = { k: "result", a, b: mode.b, pick: null };
            draw();
          } else if (back) {
            mode.step = "a";
            draw();
          }
        }
        return;
      }
      case "result":
        if (turn) {
          // The wheel points at the winner: clockwise towards the right player, counterclockwise towards the left.
          const next = mode.pick === null ? (turn > 0 ? 1 : -1) : Math.max(-1, Math.min(1, mode.pick + turn));
          if (next !== mode.pick) {
            mode.pick = next as -1 | 0 | 1;
            draw();
          }
        } else if (go && mode.pick !== null) {
          saveResult(mode.a, mode.b, mode.pick);
        } else if (back) {
          mode = { k: "pick", step: "b", a: mode.a, b: mode.b };
          draw();
        }
        return;
      case "splash":
        if (turn || short) toRanking();
        return;
      case "confirm":
        if (mode.what === "undo") {
          if (event.key === "ok" && event.action === "short") {
            const m = undo(ladder);
            save();
            toRanking(m ? m[0] : undefined);
          } else if (back) {
            toRanking();
          }
        } else if (event.key === "start" && event.action === "long") {
          ladder = emptyLadder();
          save();
          toRanking(entries()[0]?.name);
        } else if (back || (event.key === "ok" && event.action === "short")) {
          toRanking();
        }
        return;
    }
  }

  // Quitting clears the timer and detaches this handler: then nothing keeps the app alive.
  const unbind = listen("input", (event) => {
    if (stopped) return;
    try {
      onInput(event);
    } catch (err) {
      report(err);
    }
  });

  function quit(): void {
    if (stopped) return;
    stopped = true;
    clearRefresh();
    // Detached after the handler returns: from inside it, the app would end while it still runs.
    setTimeout(unbind, 0);
  }

  void loadValues()
    .then((values) => {
      settings = readSettings(values ?? {});
    })
    .catch(report)
    .then(() => {
      const list = entries();
      toRanking(list[0]?.name ?? "");
    });
}

main();
