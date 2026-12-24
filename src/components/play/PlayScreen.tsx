"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Crown, Gamepad2, Hourglass, Loader2, RotateCcw, Smartphone, Swords, User, Users, X } from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { CHEF, HERO_PATH, STAGE_ANGLES, VIEW_H, VIEW_W, arcPath, pctX, pctY, pointAt } from "@/components/orders/geometry";
import type { LobbyView, RoomView } from "@/lib/api-types";
import type { GameKind } from "@/lib/games-rules";
import { GAMES, applyMove, keepsTurn, outcome } from "@/lib/games-rules";
import { useLive } from "@/lib/use-live";
import { DotsBoard, FourBoard, SeatMark, XOBoard } from "./Boards";
import { PassAndPlayGames, SoloGames } from "./OfflineGames";
import { WifiCard } from "./WifiCard";

const ID_KEY = "abc-player-id";
const NAME_KEY = "abc-player-name";

/** This phone's player id + name (localStorage), read without a hydration mismatch. */
function usePlayer() {
  const subscribe = (cb: () => void) => {
    window.addEventListener("storage", cb);
    window.addEventListener("abc-player", cb);
    return () => {
      window.removeEventListener("storage", cb);
      window.removeEventListener("abc-player", cb);
    };
  };
  const id = useSyncExternalStore(subscribe, () => localStorage.getItem(ID_KEY) ?? "", () => "");
  const name = useSyncExternalStore(subscribe, () => localStorage.getItem(NAME_KEY) ?? "", () => "");
  const save = (n: string) => {
    if (!localStorage.getItem(ID_KEY)) localStorage.setItem(ID_KEY, crypto.randomUUID());
    localStorage.setItem(NAME_KEY, n);
    window.dispatchEvent(new Event("abc-player"));
  };
  return { id, name, save };
}

export function PlayScreen({ table }: { table: number }) {
  const player = usePlayer();
  const joined = Boolean(player.id && player.name);
  const live = useLive<LobbyView>(
    `/api/games?table=${table}&player=${encodeURIComponent(player.id)}&name=${encodeURIComponent(player.name)}`,
    joined ? 500 : 1500,
  );
  const lobby = live.data;
  const room = lobby?.room ?? null;
  const [mode, setMode] = useState<"solo" | "local" | "online">("local");
  const [kind, setKind] = useState<GameKind>("xo");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const act = async (payload: Record<string, unknown>) => {
    const prevLobby = lobby;
    if (payload.action === "move" && room && room.status === "playing" && room.youAre !== null && typeof payload.move === "number") {
      const mark = (room.youAre + 1) as 1 | 2;
      const nextBoard = applyMove(room.kind, room.board, mark, payload.move);
      if (nextBoard) {
        const res = outcome(room.kind, nextBoard);
        const finished = res.winner !== null || res.draw;
        const keep = !finished && keepsTurn(room.kind, room.board, nextBoard);
        live.mutate((cur) =>
          cur?.room
            ? {
                ...cur,
                room: {
                  ...cur.room,
                  board: nextBoard,
                  lastMove: payload.move as number,
                  turn: finished || keep ? cur.room.turn : ((1 - cur.room.turn) as 0 | 1),
                  status: finished ? "finished" : "playing",
                  winner: res.winner ? ((res.winner - 1) as 0 | 1) : null,
                  draw: res.draw,
                  line: res.line,
                },
              }
            : cur,
        );
      }
    }
    setBusy(true);
    try {
      await live.post("/api/games", { table, player: player.id, name: player.name, ...payload });
    } catch (e) {
      if (payload.action === "move" && prevLobby) live.mutate(() => prevLobby);
      setToast(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-backdrop">
      <main className="relative mx-auto min-h-dvh w-full max-w-[440px] overflow-hidden bg-page pb-32 sm:shadow-[0_0_80px_rgba(20,20,20,0.08)]">
        <PlayHero table={table} lobby={lobby} joined={joined} name={player.name} />

        <div className="space-y-6 px-4 pt-2">
          {!room && (
            <div className="grid grid-cols-3 gap-1 rounded-full bg-surface p-1.5" role="tablist" aria-label="Play mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "solo"}
                onClick={() => setMode("solo")}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-extrabold transition-colors ${
                  mode === "solo" ? "bg-ink text-white shadow-soft" : "text-ink-text/70 hover:text-ink-text"
                }`}
              >
                <User className="size-3.5" /> Solo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "local"}
                onClick={() => setMode("local")}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-extrabold transition-colors ${
                  mode === "local" ? "bg-ink text-white shadow-soft" : "text-ink-text/70 hover:text-ink-text"
                }`}
              >
                <Smartphone className="size-3.5" /> Same Mobile
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "online"}
                onClick={() => setMode("online")}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-extrabold transition-colors ${
                  mode === "online" ? "bg-ink text-white shadow-soft" : "text-ink-text/70 hover:text-ink-text"
                }`}
              >
                <Users className="size-3.5" /> Other Tables
              </button>
            </div>
          )}

          {mode === "solo" && !room ? (
            <SoloGames />
          ) : mode === "local" && !room ? (
            <PassAndPlayGames GamePreview={GamePreview} />
          ) : !joined ? (
            <JoinCard onJoin={async (n) => player.save(n)} />
          ) : (
            <>
              <AnimatePresence initial={false}>
                {(lobby?.invites ?? []).map((inv) => (
                  <InviteCard key={inv.id} room={inv} busy={busy} onAccept={() => act({ action: "join", roomId: inv.id })} onDecline={() => act({ action: "decline", roomId: inv.id })} />
                ))}
              </AnimatePresence>

              {room ? (
                <GameCard room={room} busy={busy} act={act} />
              ) : (
                <>
                  <section>
                    <h2 className="mb-3 text-[17px] font-bold">Pick a game</h2>
                    <div className="grid grid-cols-3 gap-2.5">
                      {(Object.keys(GAMES) as GameKind[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setKind(k)}
                          aria-pressed={kind === k}
                          className={`rounded-[22px] border-2 p-2.5 text-left transition-colors ${kind === k ? "border-ink-text bg-white shadow-soft" : "border-transparent bg-surface"}`}
                        >
                          <GamePreview kind={k} />
                          <p className="mt-2 truncate text-[13px] font-extrabold">{GAMES[k].name}</p>
                          <p className="line-clamp-2 text-[10.5px] leading-snug text-muted">{GAMES[k].blurb}</p>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[28px] bg-surface p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h2 className="text-[17px] font-bold">Players online</h2>
                      <span className="flex items-center gap-1 text-[12px] font-semibold text-muted">
                        <span className="size-2 animate-pulse-dot rounded-full bg-leaf-500" /> {lobby?.online.length ?? 0} now
                      </span>
                    </div>
                    {(lobby?.online.length ?? 0) === 0 ? (
                      <p className="py-3 text-center text-[13px] text-muted">
                        Nobody else is on the Play screen yet. Start an open game â€” anyone who opens Play will see it.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {lobby!.online.map((p) => (
                          <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2">
                            <span className="grid size-9 place-items-center rounded-full bg-peach text-[13px] font-extrabold">{p.name.slice(0, 1).toUpperCase()}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-bold">{p.name}</span>
                              <span className="block text-[11.5px] text-muted">Table {p.table}{p.table === table ? " Â· your table" : ""}</span>
                            </span>
                            <button
                              type="button"
                              disabled={busy || p.busy}
                              onClick={() => act({ action: "create", kind, invite: p.id })}
                              className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-white disabled:bg-scrim/20"
                            >
                              {p.busy ? "In a game" : <><Swords className="size-3.5" /> Challenge</>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {(lobby?.open.length ?? 0) > 0 && (
                    <section className="rounded-[28px] bg-butter p-4">
                      <h2 className="mb-2 text-[17px] font-bold">Open games â€” jump in</h2>
                      <ul className="space-y-1.5">
                        {lobby!.open.map((r) => (
                          <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2">
                            <SeatMark kind={r.kind} seat={0} className="size-6" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-bold">{r.players[0]?.name} Â· Table {r.players[0]?.table}</span>
                              <span className="block text-[11.5px] text-muted">{GAMES[r.kind].name}</span>
                            </span>
                            <button type="button" disabled={busy} onClick={() => act({ action: "join", roomId: r.id })} className="h-9 rounded-full bg-leaf-500 px-4 text-[12.5px] font-semibold text-white">
                              Join
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act({ action: "create", kind })}
                    className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white disabled:opacity-60"
                  >
                    <Gamepad2 className="size-5" /> Start an open {GAMES[kind].name} game
                  </button>
                </>
              )}
            </>
          )}

          {(lobby?.wins.length ?? 0) > 0 && (
            <section className="rounded-[28px] bg-surface p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[17px] font-bold">Table wins today</h2>
              </div>
              <ol className="space-y-1.5">
                {lobby!.wins.map((w, i) => (
                  <li key={w.table} className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${w.table === table ? "bg-ink text-white" : "bg-white"}`}>
                    <span className={`grid size-8 place-items-center rounded-full text-[13px] font-extrabold ${i === 0 ? "bg-amber-300 text-ink-text" : w.table === table ? "bg-white/15" : "bg-surface"}`}>
                      {i === 0 ? <Crown className="size-4" /> : i + 1}
                    </span>
                    <span className="flex-1 text-[14px] font-bold">Table {w.table}{w.table === table ? " (you)" : ""}</span>
                    <span className="text-[15px] font-extrabold">{w.wins} {w.wins === 1 ? "win" : "wins"}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {lobby?.wifi && <WifiCard wifi={lobby.wifi} />}
          <p className="px-2 text-center text-[11.5px] leading-relaxed text-muted">
            Anyone in the restaurant who opens Play shows up as online. Challenge a player at another table, or start an open game
            for anyone to join. Moves appear on both phones within a second.
          </p>
        </div>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-28 z-40 mx-auto flex max-w-[440px] justify-center px-6" aria-live="polite">
        <AnimatePresence>
          {toast && (
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} className="rounded-full bg-ink px-5 py-3 text-[13px] font-semibold text-white shadow-nav">
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <BottomNav table={table} active="play" />
    </div>
  );
}

/* ---------------------------------------------------------------- */

function opponentOf(room: RoomView) {
  const me = room.youAre ?? 0;
  return room.players[1 - me];
}

function GameCard({ room, busy, act }: { room: RoomView; busy: boolean; act: (p: Record<string, unknown>) => Promise<void> }) {
  const me = room.youAre ?? 0;
  const opp = opponentOf(room);
  const myTurn = room.status === "playing" && room.turn === me;
  const won = room.status === "finished" && room.winner === me;
  const lost = room.status === "finished" && room.winner !== null && room.winner !== me;
  const iAskedRematch = room.rematch[me];
  const theyAskedRematch = room.rematch[1 - me];

  if (room.status === "waiting") {
    return (
      <section className="rounded-[28px] bg-surface p-5 text-center">
        <Hourglass className="mx-auto size-9 animate-pulse text-ink-text/60" />
        <p className="mt-2 text-[18px] font-extrabold">
          {room.invited ? `Waiting for ${room.invited.name}â€¦` : "Waiting for someone to joinâ€¦"}
        </p>
        <p className="mt-1 text-[13px] text-muted">
          {room.invited
            ? `They'll see your ${GAMES[room.kind].name} challenge on their Play screen at Table ${room.invited.table}.`
            : `Your ${GAMES[room.kind].name} game is listed as open for every table.`}
        </p>
        <button type="button" disabled={busy} onClick={() => act({ action: "leave", roomId: room.id })} className="mt-4 h-11 rounded-full bg-white px-6 text-[13.5px] font-semibold shadow-soft">
          Cancel
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-[28px] bg-surface p-4">
      {/* players */}
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <PlayerTag name="You" table={room.players[me]?.table} kind={room.kind} seat={me as 0 | 1} active={room.status === "playing" && room.turn === me} />
        <span className="text-[12px] font-extrabold text-muted">VS</span>
        <PlayerTag name={opp?.name ?? "â€”"} table={opp?.table} kind={room.kind} seat={(1 - me) as 0 | 1} active={room.status === "playing" && room.turn !== me} alignRight />
      </div>

      {room.kind === "xo" ? (
        <XOBoard board={room.board} line={room.line} canPlay={myTurn && !busy} onMove={(i) => void act({ action: "move", roomId: room.id, move: i })} />
      ) : room.kind === "four" ? (
        <FourBoard board={room.board} line={room.line} lastMove={room.lastMove} canPlay={myTurn && !busy} onMove={(c) => void act({ action: "move", roomId: room.id, move: c })} />
      ) : (
        <DotsBoard board={room.board} lastMove={room.lastMove} canPlay={myTurn && !busy} onMove={(e) => void act({ action: "move", roomId: room.id, move: e })} />
      )}

      <div className="mt-4 text-center">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={`${room.status}-${room.turn}-${room.winner}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className={`text-[17px] font-extrabold ${won ? "text-leaf-600" : lost ? "text-nonveg" : ""}`}
          >
            {room.status === "playing"
              ? myTurn ? "Your turn" : `${opp?.name ?? "They"} is thinkingâ€¦`
              : room.draw ? "It's a draw!"
              : won ? (room.forfeit ? `${opp?.name} left â€” you win!` : "You win! ðŸŽ‰")
              : `${opp?.name} wins this one`}
          </motion.p>
        </AnimatePresence>
        {myTurn && (
          <p className="mt-0.5 text-[12px] text-muted">
            {room.kind === "four" ? "Tap a column to drop your disc" : room.kind === "dots" ? "Tap a line between dots" : "Tap a square"}
          </p>
        )}
      </div>

      <div className="mt-4 flex gap-2.5">
        {room.status === "finished" && !room.forfeit && (
          <button
            type="button"
            disabled={busy || iAskedRematch}
            onClick={() => void act({ action: "rematch", roomId: room.id })}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-white disabled:opacity-60"
          >
            {iAskedRematch ? <><Loader2 className="size-4 animate-spin" /> Waiting for {opp?.name}</> : <><RotateCcw className="size-4" /> {theyAskedRematch ? "Accept rematch" : "Rematch"}</>}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void act({ action: "leave", roomId: room.id })}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold shadow-soft"
        >
          <X className="size-4" /> {room.status === "playing" ? "Give up" : "Back to lobby"}
        </button>
      </div>
    </section>
  );
}

function PlayerTag({ name, table, kind, seat, active, alignRight }: { name: string; table?: number; kind: GameKind; seat: 0 | 1; active: boolean; alignRight?: boolean }) {
  return (
    <div className={`flex items-center gap-2 rounded-2xl px-2.5 py-2 transition-colors ${active ? "bg-white shadow-soft" : ""} ${alignRight ? "flex-row-reverse text-right" : ""}`}>
      <SeatMark kind={kind} seat={seat} className="size-6 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-bold">{name}</span>
        <span className="block text-[11px] text-muted">{table ? `Table ${table}` : ""}</span>
      </span>
    </div>
  );
}

function InviteCard({ room, busy, onAccept, onDecline }: { room: RoomView; busy: boolean; onAccept: () => void; onDecline: () => void }) {
  const from = room.players[0];
  return (
    <motion.section
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="rounded-[28px] bg-ink p-4 text-white shadow-lift"
    >
      <p className="flex items-center gap-2 text-[12px] font-semibold text-white/60"><Swords className="size-4" /> Challenge!</p>
      <p className="mt-1 text-[17px] font-extrabold">
        {from?.name} (Table {from?.table}) wants to play {GAMES[room.kind].name}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy} onClick={onAccept} className="h-11 flex-1 rounded-full bg-leaf-500 text-[14px] font-semibold">Accept</button>
        <button type="button" disabled={busy} onClick={onDecline} className="h-11 flex-1 rounded-full bg-white/10 text-[14px] font-semibold">Not now</button>
      </div>
    </motion.section>
  );
}

function GamePreview({ kind }: { kind: GameKind }) {
  if (kind === "xo") {
    const cells = [1, 0, 2, 0, 1, 0, 2, 0, 1];
    return (
      <div className="grid aspect-square w-full grid-cols-3 gap-1 rounded-2xl bg-white p-2">
        {cells.map((v, i) => (
          <span key={i} className="grid place-items-center rounded-lg bg-surface">
            {v !== 0 && <SeatMark kind="xo" seat={(v - 1) as 0 | 1} className="size-5" />}
          </span>
        ))}
      </div>
    );
  }
  if (kind === "dots") {
    return (
      <div className="grid aspect-square w-full place-items-center rounded-2xl bg-white text-[26px] font-extrabold text-ink-text">
        ⊞
      </div>
    );
  }
  const cells = Array.from({ length: 20 }, (_, i) => [12, 13, 14, 15].includes(i) ? 1 : [7, 8, 17].includes(i) ? 2 : 0);
  return (
    <div className="grid aspect-square w-full grid-cols-5 content-center gap-1 rounded-2xl bg-sky p-2">
      {cells.map((v, i) => (
        <span key={i} className={`aspect-square rounded-full ${v === 1 ? "bg-spice" : v === 2 ? "bg-leaf-500" : "bg-white/90"}`} />
      ))}
    </div>
  );
}

function PlayHero({ table, lobby, joined, name }: { table: number; lobby: LobbyView | null; joined: boolean; name: string }) {
  const room = lobby?.room;
  const me = room?.youAre ?? 0;
  const top = (lobby?.wins ?? []).slice(0, 4);
  const center = !joined || !room ? (
    <Gamepad2 className="size-14 text-leaf-600" />
  ) : room.status === "waiting" ? (
    <Hourglass className="size-12 animate-pulse text-ink-text/60" />
  ) : room.status === "playing" ? (
    <span className="flex flex-col items-center gap-1">
      <SeatMark kind={room.kind} seat={room.turn} className="size-14" />
      <b className="text-[12px]">{room.turn === me ? "Your turn" : "Their turn"}</b>
    </span>
  ) : (
    <span className="text-[44px] leading-none">{room.draw ? "ðŸ¤" : room.winner === me ? "ðŸ†" : "ðŸ™‚"}</span>
  );
  const pill = !joined
    ? "Enter your name to play"
    : room
      ? `${GAMES[room.kind].name} Â· ${room.status === "waiting" ? "waiting" : room.status === "playing" ? "live" : "finished"}`
      : `${lobby?.online.length ?? 0} players online`;

  return (
    <header className="relative isolate w-full select-none" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true">
        <defs>
          <linearGradient id="playHeroG" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#E3EEFA" />
            <stop offset="1" stopColor="#C7DDF3" />
          </linearGradient>
          <clipPath id="playHeroClip">
            <path d={HERO_PATH} />
          </clipPath>
        </defs>
        <g clipPath="url(#playHeroClip)">
          <path d={HERO_PATH} fill="url(#playHeroG)" />
          <g fill="none" stroke="#fff" strokeWidth="1.6" opacity=".55">
            <path d="M-30 150 C 40 90, 110 210, 190 150 S 330 70, 420 130" />
          </g>
          <circle cx="352" cy="36" r="120" fill="#fff" opacity=".22" />
        </g>
        <path d={arcPath(-42, 42)} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
      </svg>

      <div className="absolute inset-x-4 top-4 text-center min-[380px]:inset-x-5">
        <h1 className="text-[17px] leading-tight font-extrabold tracking-tight">Table Games</h1>
        <p className="text-[11.5px] font-medium text-ink-text/55">Table {table}{name ? ` Â· ${name}` : ""}</p>
      </div>

      <div className="absolute left-1/2 -translate-x-1/2" style={{ top: pctY(CHEF.top), width: pctX(CHEF.size), aspectRatio: "1" }}>
        <span className="absolute inset-0 rounded-full bg-white shadow-lift" />
        <div className="absolute inset-0 grid place-items-center">{center}</div>
      </div>

      <div className="absolute left-1/2 z-10 -translate-x-1/2" style={{ top: pctY(CHEF.top + CHEF.size - 8) }}>
        <div className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-[7px] text-xs font-semibold whitespace-nowrap text-white shadow-lift">
          <Users className="size-3.5" /> {pill}
        </div>
      </div>

      {/* tables with the most wins, along the curve */}
      <ol aria-label="Top tables today">
        {top.map((row, i) => {
          const [x, y] = pointAt(STAGE_ANGLES[[1, 2, 0, 3][i]]);
          const mine = row.table === table;
          return (
            <li key={row.table} className="absolute" style={{ left: pctX(x), top: pctY(y) }}>
              <span className={`absolute grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[12px] font-extrabold shadow-soft ${mine ? "bg-ink text-white" : "bg-white text-ink-text"}`}>
                T{row.table}
                {i === 0 && <Crown className="absolute -top-3 size-4 fill-amber-300 text-amber-500" />}
              </span>
              <span className="absolute top-6 left-0 -translate-x-1/2 text-[11px] font-bold whitespace-nowrap text-ink-text/70">{row.wins} {row.wins === 1 ? "win" : "wins"}</span>
            </li>
          );
        })}
      </ol>
    </header>
  );
}

function JoinCard({ onJoin }: { onJoin: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  return (
    <section className="rounded-[28px] bg-surface p-5">
      <h2 className="text-[20px] font-extrabold tracking-tight">Play while you wait ðŸŽ®</h2>
      <p className="mt-1 text-[13px] text-muted">XO and Four in a Row against people at other tables. Pick a name so they know who you are.</p>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void onJoin(name.trim());
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={20}
          placeholder="Your name"
          aria-label="Your name"
          className="h-12 min-w-0 flex-1 rounded-full bg-white px-5 text-[14px] outline-none placeholder:text-muted"
        />
        <button type="submit" disabled={!name.trim()} className="h-12 rounded-full bg-ink px-6 text-[14px] font-semibold text-white disabled:opacity-40">
          Join
        </button>
      </form>
    </section>
  );
}
