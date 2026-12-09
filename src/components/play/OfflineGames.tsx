"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { GameKind } from "@/lib/games-rules";
import { GAMES, applyMove, emptyBoard, outcome } from "@/lib/games-rules";
import { FourBoard, SeatMark, XOBoard } from "./Boards";

type SoloKind = "xo-bot" | "four-bot" | "memory";

/* ------------------------------------------------------------------ */
/* Smart bot AI helpers                                                */
/* ------------------------------------------------------------------ */

function pickBotMove(kind: GameKind, board: number[], botMark: 1 | 2): number | null {
  const humanMark: 1 | 2 = botMark === 1 ? 2 : 1;
  const maxMove = kind === "xo" ? 9 : GAMES.four.cols;
  const valid: number[] = [];
  for (let m = 0; m < maxMove; m++) {
    if (applyMove(kind, board, botMark, m)) valid.push(m);
  }
  if (valid.length === 0) return null;

  // 1. Win immediately if possible
  for (const m of valid) {
    const next = applyMove(kind, board, botMark, m)!;
    if (outcome(kind, next).winner === botMark) return m;
  }
  // 2. Block human's immediate win
  for (const m of valid) {
    const next = applyMove(kind, board, humanMark, m)!;
    if (outcome(kind, next).winner === humanMark) return m;
  }
  // 3. Prefer center
  if (kind === "xo") {
    if (valid.includes(4)) return 4;
    const corners = [0, 2, 6, 8].filter((c) => valid.includes(c));
    if (corners.length) return corners[Math.floor(Math.random() * corners.length)];
  } else {
    const pref = [3, 2, 4, 1, 5, 0, 6].filter((c) => valid.includes(c));
    if (pref.length) return pref[Math.floor(Math.random() * Math.min(3, pref.length))];
  }
  return valid[Math.floor(Math.random() * valid.length)];
}

/* ------------------------------------------------------------------ */
/* Solo (Single Player)                                                */
/* ------------------------------------------------------------------ */

const SOLO_CARDS: { id: SoloKind; name: string; blurb: string; emoji: string }[] = [
  { id: "xo-bot", name: "XO vs Bot", blurb: "Beat the smart restaurant bot", emoji: "❌" },
  { id: "four-bot", name: "Four vs Bot", blurb: "Drop discs against the bot", emoji: "🟠" },
  { id: "memory", name: "Memory Flip", blurb: "Match all 8 food pairs", emoji: "🃏" },
];

export function SoloGames() {
  const [picked, setPicked] = useState<SoloKind>("xo-bot");

  return (
    <>
      <section>
        <h2 className="mb-3 text-[17px] font-bold">Single-player games</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {SOLO_CARDS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setPicked(g.id)}
              aria-pressed={picked === g.id}
              className={`rounded-[22px] border-2 p-2.5 text-left transition-colors ${picked === g.id ? "border-ink-text bg-white shadow-soft" : "border-transparent bg-surface"}`}
            >
              <div className="grid aspect-square w-full place-items-center rounded-2xl bg-white text-[28px]">{g.emoji}</div>
              <p className="mt-2 truncate text-[13px] font-extrabold">{g.name}</p>
              <p className="line-clamp-2 text-[10.5px] leading-snug text-muted">{g.blurb}</p>
            </button>
          ))}
        </div>
      </section>

      {picked === "memory" ? <MemoryGameCard /> : <BotGameCard key={picked} kind={picked === "xo-bot" ? "xo" : "four"} />}
    </>
  );
}

function BotGameCard({ kind }: { kind: GameKind }) {
  const [board, setBoard] = useState(() => emptyBoard(kind));
  const [turn, setTurn] = useState<0 | 1>(0); // 0 = You, 1 = Bot
  const [lastMove, setLastMove] = useState<number | null>(null);
  const [scores, setScores] = useState<[number, number, number]>([0, 0, 0]); // [you, draw, bot]

  const res = outcome(kind, board);
  const finished = res.winner !== null || res.draw;

  useEffect(() => {
    if (finished || turn !== 1) return;
    const t = setTimeout(() => {
      const m = pickBotMove(kind, board, 2);
      if (m === null) return;
      const next = applyMove(kind, board, 2, m);
      if (!next) return;
      setBoard(next);
      setLastMove(m);
      const nextRes = outcome(kind, next);
      if (nextRes.winner === 2) setScores(([y, d, b]) => [y, d, b + 1]);
      else if (nextRes.draw) setScores(([y, d, b]) => [y, d + 1, b]);
      else setTurn(0);
    }, 350);
    return () => clearTimeout(t);
  }, [turn, finished, kind, board]);

  const playMove = (move: number) => {
    if (finished || turn !== 0) return;
    const next = applyMove(kind, board, 1, move);
    if (!next) return;
    setBoard(next);
    setLastMove(move);
    const nextRes = outcome(kind, next);
    if (nextRes.winner === 1) setScores(([y, d, b]) => [y + 1, d, b]);
    else if (nextRes.draw) setScores(([y, d, b]) => [y, d + 1, b]);
    else setTurn(1);
  };

  const restart = () => {
    setBoard(emptyBoard(kind));
    setTurn(0);
    setLastMove(null);
  };

  return (
    <section className="rounded-[28px] bg-surface p-4">
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className={`flex min-w-0 items-center gap-2 rounded-2xl px-2.5 py-2 ${!finished && turn === 0 ? "bg-white shadow-soft" : ""}`}>
          <SeatMark kind={kind} seat={0} className="size-6 shrink-0" />
          <span className="truncate text-[13.5px] font-bold">You</span>
        </div>
        <span className="shrink-0 whitespace-nowrap text-[11px] font-extrabold text-muted">
          {scores[0]}–{scores[1]}–{scores[2]}
        </span>
        <div className={`flex min-w-0 flex-row-reverse items-center gap-2 rounded-2xl px-2.5 py-2 text-right ${!finished && turn === 1 ? "bg-white shadow-soft" : ""}`}>
          <SeatMark kind={kind} seat={1} className="size-6 shrink-0" />
          <span className="truncate text-[13.5px] font-bold">Chef Bot</span>
        </div>
      </div>

      {kind === "xo" ? (
        <XOBoard board={board} line={res.line} canPlay={!finished && turn === 0} onMove={playMove} />
      ) : (
        <FourBoard board={board} line={res.line} lastMove={lastMove} canPlay={!finished && turn === 0} onMove={playMove} />
      )}

      <div className="mt-4 text-center">
        <p className={`text-[17px] font-extrabold ${res.winner === 1 ? "text-leaf-600" : res.winner === 2 ? "text-nonveg" : ""}`}>
          {res.winner === 1 ? "You win! 🎉" : res.winner === 2 ? "Chef Bot wins!" : res.draw ? "It's a draw!" : turn === 0 ? "Your turn" : "Chef Bot is thinking…"}
        </p>
      </div>

      <div className="mt-4 flex gap-2.5">
        <button type="button" onClick={restart} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-white">
          <RotateCcw className="size-4" /> {finished ? "Play again" : "Restart"}
        </button>
      </div>
    </section>
  );
}

const FOOD_ICONS = ["🍛", "🥟", "🍲", "🍧", "☕", "🍋", "🥗", "🌶️"];

function makeDeck() {
  const deck = [...FOOD_ICONS, ...FOOD_ICONS];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function MemoryGameCard() {
  const [deck, setDeck] = useState<string[]>(() => makeDeck());
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<number>>(() => new Set());
  const [moves, setMoves] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);

  const won = matched.size === deck.length;

  const flip = (idx: number) => {
    if (locked || won || flipped.includes(idx) || matched.has(idx)) return;
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [a, b] = next;
      if (deck[a] === deck[b]) {
        const nextMatched = new Set(matched);
        nextMatched.add(a);
        nextMatched.add(b);
        setMatched(nextMatched);
        setFlipped([]);
        if (nextMatched.size === deck.length) {
          setBest((prev) => (prev === null ? nextMoves : Math.min(prev, nextMoves)));
        }
      } else {
        setLocked(true);
        setTimeout(() => {
          setFlipped([]);
          setLocked(false);
        }, 650);
      }
    }
  };

  const restart = () => {
    setDeck(makeDeck());
    setFlipped([]);
    setMatched(new Set());
    setMoves(0);
    setLocked(false);
  };

  return (
    <section className="rounded-[28px] bg-surface p-4">
      <div className="mb-3 flex items-center justify-between text-[13px] font-bold">
        <span>Moves: <b className="text-ink-text">{moves}</b></span>
        <span>Pairs: <b className="text-leaf-600">{matched.size / 2} / 8</b></span>
        <span>Best: <b className="text-ink-text">{best ?? "–"}</b></span>
      </div>

      <div className="mx-auto grid max-w-[320px] grid-cols-4 gap-2.5">
        {deck.map((icon, i) => {
          const open = flipped.includes(i) || matched.has(i);
          const done = matched.has(i);
          return (
            <button
              key={i}
              type="button"
              onClick={() => flip(i)}
              aria-label={open ? icon : `Hidden card ${i + 1}`}
              className={`grid aspect-square place-items-center rounded-2xl text-[26px] transition-all active:scale-95 ${
                done ? "bg-leaf-100 shadow-none" : open ? "bg-white shadow-soft" : "bg-ink text-white shadow-soft"
              }`}
            >
              {open ? icon : "?"}
            </button>
          );
        })}
      </div>

      <div className="mt-4 text-center">
        <p className={`text-[17px] font-extrabold ${won ? "text-leaf-600" : ""}`}>
          {won ? `Matched all in ${moves} moves! 🎉` : "Tap two cards to match"}
        </p>
      </div>

      <button type="button" onClick={restart} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-white">
        <RotateCcw className="size-4" /> {won ? "Play again" : "New game"}
      </button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Same Mobile (Pass & Play: XO, Four in a Row, Dots & Boxes)          */
/* ------------------------------------------------------------------ */

export function PassAndPlayGames({ GamePreview }: { GamePreview: React.ComponentType<{ kind: GameKind }> }) {
  const [kind, setKind] = useState<GameKind>("xo");

  return (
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

      {kind === "dots" ? <DotsAndBoxesCard /> : <LocalBoardCard key={kind} kind={kind} />}
    </>
  );
}

function LocalBoardCard({ kind }: { kind: GameKind }) {
  const [p1, setP1] = useState("Player 1");
  const [p2, setP2] = useState("Player 2");
  const [starter, setStarter] = useState<0 | 1>(0);
  const [turn, setTurn] = useState<0 | 1>(0);
  const [board, setBoard] = useState(() => emptyBoard(kind));
  const [lastMove, setLastMove] = useState<number | null>(null);
  const [scores, setScores] = useState<[number, number, number]>([0, 0, 0]);

  const res = outcome(kind, board);
  const finished = res.winner !== null || res.draw;

  const playMove = (move: number) => {
    if (finished) return;
    const next = applyMove(kind, board, (turn + 1) as 1 | 2, move);
    if (!next) return;
    setBoard(next);
    setLastMove(move);
    const nextRes = outcome(kind, next);
    if (nextRes.winner === 1) setScores(([a, d, b]) => [a + 1, d, b]);
    else if (nextRes.winner === 2) setScores(([a, d, b]) => [a, d, b + 1]);
    else if (nextRes.draw) setScores(([a, d, b]) => [a, d + 1, b]);
    else setTurn((1 - turn) as 0 | 1);
  };

  const playAgain = () => {
    const nextStarter = (1 - starter) as 0 | 1;
    setStarter(nextStarter);
    setTurn(nextStarter);
    setBoard(emptyBoard(kind));
    setLastMove(null);
  };

  const resetAll = () => {
    setStarter(0);
    setTurn(0);
    setBoard(emptyBoard(kind));
    setLastMove(null);
    setScores([0, 0, 0]);
  };

  const name1 = p1.trim() || "Player 1";
  const name2 = p2.trim() || "Player 2";

  return (
    <section className="rounded-[28px] bg-surface p-4">
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className={`flex min-w-0 items-center gap-2 rounded-2xl px-2.5 py-2 transition-colors ${!finished && turn === 0 ? "bg-white shadow-soft" : ""}`}>
          <SeatMark kind={kind} seat={0} className="size-6 shrink-0" />
          <input value={p1} onChange={(e) => setP1(e.target.value)} maxLength={14} aria-label="Player 1 name" className="w-full min-w-0 flex-1 bg-transparent text-[13.5px] font-bold outline-none" />
        </div>
        <span className="shrink-0 whitespace-nowrap text-[11px] font-extrabold text-muted">
          {scores[0]}–{scores[1]}–{scores[2]}
        </span>
        <div className={`flex min-w-0 flex-row-reverse items-center gap-2 rounded-2xl px-2.5 py-2 text-right transition-colors ${!finished && turn === 1 ? "bg-white shadow-soft" : ""}`}>
          <SeatMark kind={kind} seat={1} className="size-6 shrink-0" />
          <input value={p2} onChange={(e) => setP2(e.target.value)} maxLength={14} aria-label="Player 2 name" className="w-full min-w-0 flex-1 bg-transparent text-right text-[13.5px] font-bold outline-none" />
        </div>
      </div>

      {kind === "xo" ? (
        <XOBoard board={board} line={res.line} canPlay={!finished} onMove={playMove} />
      ) : (
        <FourBoard board={board} line={res.line} lastMove={lastMove} canPlay={!finished} onMove={playMove} />
      )}

      <div className="mt-4 text-center">
        <p className={`text-[17px] font-extrabold ${res.winner ? "text-leaf-600" : ""}`}>
          {res.winner === 1 ? `${name1} wins! 🎉` : res.winner === 2 ? `${name2} wins! 🎉` : res.draw ? "It's a draw!" : `${turn === 0 ? name1 : name2}'s turn`}
        </p>
        {!finished && <p className="mt-0.5 text-[12px] text-muted">Pass &amp; play on this phone · {kind === "four" ? "tap a column" : "tap a square"}</p>}
      </div>

      <div className="mt-4 flex gap-2.5">
        <button type="button" onClick={playAgain} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-white">
          <RotateCcw className="size-4" /> {finished ? "Play again" : "Restart"}
        </button>
        <button type="button" onClick={resetAll} className="flex h-12 items-center justify-center rounded-full bg-white px-5 text-[13.5px] font-semibold shadow-soft">
          Reset score
        </button>
      </div>
    </section>
  );
}

/* ---------- Dots & Boxes (4x4 dots = 3x3 boxes) ---------- */

const N = 3; // 3x3 boxes

function DotsAndBoxesCard() {
  const [p1, setP1] = useState("Player 1");
  const [p2, setP2] = useState("Player 2");
  const [hEdges, setHEdges] = useState<(0 | 1 | 2)[]>(() => Array((N + 1) * N).fill(0));
  const [vEdges, setVEdges] = useState<(0 | 1 | 2)[]>(() => Array(N * (N + 1)).fill(0));
  const [boxes, setBoxes] = useState<(0 | 1 | 2)[]>(() => Array(N * N).fill(0));
  const [turn, setTurn] = useState<0 | 1>(0);

  const p1Score = boxes.filter((b) => b === 1).length;
  const p2Score = boxes.filter((b) => b === 2).length;
  const finished = p1Score + p2Score === N * N;

  const claim = (isH: boolean, idx: number) => {
    if (finished) return;
    const mark = (turn + 1) as 1 | 2;
    const nextH = isH ? hEdges.map((v, i) => (i === idx ? mark : v)) : hEdges;
    const nextV = !isH ? vEdges.map((v, i) => (i === idx ? mark : v)) : vEdges;
    if (isH && hEdges[idx] !== 0) return;
    if (!isH && vEdges[idx] !== 0) return;

    let gained = 0;
    const nextBoxes = [...boxes];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const bi = r * N + c;
        if (nextBoxes[bi] !== 0) continue;
        const top = nextH[r * N + c];
        const bottom = nextH[(r + 1) * N + c];
        const left = nextV[r * (N + 1) + c];
        const right = nextV[r * (N + 1) + (c + 1)];
        if (top && bottom && left && right) {
          nextBoxes[bi] = mark;
          gained += 1;
        }
      }
    }
    setHEdges(nextH);
    setVEdges(nextV);
    setBoxes(nextBoxes);
    if (gained === 0) setTurn((1 - turn) as 0 | 1);
  };

  const restart = () => {
    setHEdges(Array((N + 1) * N).fill(0));
    setVEdges(Array(N * (N + 1)).fill(0));
    setBoxes(Array(N * N).fill(0));
    setTurn(0);
  };

  const name1 = p1.trim() || "Player 1";
  const name2 = p2.trim() || "Player 2";

  return (
    <section className="rounded-[28px] bg-surface p-4">
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className={`flex min-w-0 items-center gap-2 rounded-2xl px-2.5 py-2 ${!finished && turn === 0 ? "bg-white shadow-soft" : ""}`}>
          <span className="size-4 shrink-0 rounded-full bg-spice" />
          <input value={p1} onChange={(e) => setP1(e.target.value)} maxLength={14} aria-label="Player 1 name" className="w-full min-w-0 flex-1 bg-transparent text-[13.5px] font-bold outline-none" />
          <b className="shrink-0 text-[14px] font-extrabold">{p1Score}</b>
        </div>
        <span className="shrink-0 whitespace-nowrap text-[11px] font-extrabold text-muted">VS</span>
        <div className={`flex min-w-0 flex-row-reverse items-center gap-2 rounded-2xl px-2.5 py-2 text-right ${!finished && turn === 1 ? "bg-white shadow-soft" : ""}`}>
          <span className="size-4 shrink-0 rounded-full bg-leaf-500" />
          <input value={p2} onChange={(e) => setP2(e.target.value)} maxLength={14} aria-label="Player 2 name" className="w-full min-w-0 flex-1 bg-transparent text-right text-[13.5px] font-bold outline-none" />
          <b className="shrink-0 text-[14px] font-extrabold">{p2Score}</b>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[280px] rounded-3xl bg-white p-4 shadow-soft">
        {Array.from({ length: N * 2 + 1 }, (_, row) => {
          const isDotRow = row % 2 === 0;
          const r = Math.floor(row / 2);
          return (
            <div key={row} className="flex items-center justify-between">
              {Array.from({ length: N * 2 + 1 }, (_, col) => {
                const isDotCol = col % 2 === 0;
                const c = Math.floor(col / 2);
                if (isDotRow && isDotCol) {
                  return <span key={col} className="size-3.5 shrink-0 rounded-full bg-ink" />;
                }
                if (isDotRow && !isDotCol) {
                  const idx = r * N + c;
                  const owner = hEdges[idx];
                  return (
                    <button
                      key={col}
                      type="button"
                      disabled={owner !== 0 || finished}
                      onClick={() => claim(true, idx)}
                      aria-label={`Horizontal line ${r}-${c}`}
                      className="grid h-6 flex-1 place-items-center"
                    >
                      <span className={`h-2 w-full rounded-full transition-colors ${owner === 1 ? "bg-spice" : owner === 2 ? "bg-leaf-500" : "bg-surface hover:bg-scrim/20"}`} />
                    </button>
                  );
                }
                if (!isDotRow && isDotCol) {
                  const idx = r * (N + 1) + c;
                  const owner = vEdges[idx];
                  return (
                    <button
                      key={col}
                      type="button"
                      disabled={owner !== 0 || finished}
                      onClick={() => claim(false, idx)}
                      aria-label={`Vertical line ${r}-${c}`}
                      className="grid h-14 w-3.5 shrink-0 place-items-center"
                    >
                      <span className={`h-full w-2 rounded-full transition-colors ${owner === 1 ? "bg-spice" : owner === 2 ? "bg-leaf-500" : "bg-surface hover:bg-scrim/20"}`} />
                    </button>
                  );
                }
                const boxOwner = boxes[r * N + c];
                return (
                  <div
                    key={col}
                    className={`grid h-14 flex-1 place-items-center rounded-xl text-[13px] font-extrabold transition-colors ${
                      boxOwner === 1 ? "bg-[#fff0e8] text-spice" : boxOwner === 2 ? "bg-leaf-100 text-leaf-600" : ""
                    }`}
                  >
                    {boxOwner === 1 ? name1.slice(0, 2).toUpperCase() : boxOwner === 2 ? name2.slice(0, 2).toUpperCase() : ""}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="mt-4 text-center">
        <p className={`text-[17px] font-extrabold ${finished ? "text-leaf-600" : ""}`}>
          {finished
            ? p1Score === p2Score
              ? "It's a tie!"
              : `${p1Score > p2Score ? name1 : name2} wins! 🎉`
            : `${turn === 0 ? name1 : name2}'s turn`}
        </p>
        {!finished && <p className="mt-0.5 text-[12px] text-muted">Tap a line between dots · complete a box for an extra turn</p>}
      </div>

      <button type="button" onClick={restart} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-white">
        <RotateCcw className="size-4" /> {finished ? "Play again" : "Restart"}
      </button>
    </section>
  );
}
