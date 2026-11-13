"use client";

import { useState } from "react";
import { saveRetroactivePrediction } from "@/lib/actions";

type Player = { id: string; name: string };
type Match = {
  id: string;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
};
type Entry = {
  home: number;
  away: number;
  pending?: boolean;
  saved?: boolean;
  error?: string;
};

export function RetroactivePanel({
  players,
  matches,
}: {
  players: Player[];
  matches: Match[];
}) {
  const [selectedPlayer, setSelectedPlayer] = useState(players[0]?.id ?? "");
  const [entries, setEntries] = useState<Record<string, Record<string, Entry>>>({});

  function setValue(id: string, side: "home" | "away", val: number) {
    setEntries((prev) => ({
      ...prev,
      [selectedPlayer]: {
        ...prev[selectedPlayer],
        [id]: { ...(prev[selectedPlayer]?.[id] ?? { home: 0, away: 0 }), [side]: val },
      },
    }));
  }

  async function save(id: string) {
    const playerId = selectedPlayer;
    const entry = entries[playerId]?.[id] ?? { home: 0, away: 0 };
    if (!playerId || entry.pending) return;
    setEntries((prev) => ({
      ...prev,
      [playerId]: { ...prev[playerId], [id]: { ...entry, pending: true, error: undefined } },
    }));
    try {
      const result = await saveRetroactivePrediction(playerId, id, entry.home, entry.away);
      setEntries((prev) => ({
        ...prev,
        [playerId]: {
          ...prev[playerId],
          [id]: { ...prev[playerId][id], pending: false, saved: result.ok, error: result.ok ? undefined : result.error },
        },
      }));
    } catch {
      setEntries((prev) => ({
        ...prev,
        [playerId]: {
          ...prev[playerId],
          [id]: { ...prev[playerId][id], pending: false, error: "No se pudo guardar el pronóstico." },
        },
      }));
    }
  }

  if (matches.length === 0) return null;

  return (
    <section className="mt-9 border-t-2 border-ink pt-5">
      <h2 className="font-display text-[19px]">Cargar pronóstico retroactivo</h2>
      <p className="mt-1 text-[12px] text-ink-soft">
        Introduce pronósticos de partidos ya terminados.
      </p>
      <div className="mt-3">
        <label className="flex items-baseline gap-2 text-[12px] text-ink-soft">
          <span className="eyebrow">Jugador</span>
          <select
            value={selectedPlayer}
            onChange={(e) => setSelectedPlayer(e.target.value)}
            className="border border-rule bg-paper px-2 py-1 text-[12px] text-ink focus:outline-none focus:border-ink"
          >
            {players.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 space-y-3">
        {matches.map((m) => (
          <div key={m.id} className="flex items-center gap-3 border-b border-rule/50 pb-3">
            <div className="min-w-0 flex-1">
              <span className="text-[13px] font-medium">{m.home}</span>
              <span className="mx-1 text-ink-faint">vs</span>
              <span className="text-[13px] font-medium">{m.away}</span>
              {m.homeScore !== null && m.awayScore !== null ? (
                <span className="ml-2 font-mono text-[11px] text-ink-faint">
                  (real: {m.homeScore}-{m.awayScore})
                </span>
              ) : null}
            </div>
            {entries[selectedPlayer]?.[m.id]?.saved ? (
              <span className="eyebrow text-signal" role="status">Guardado</span>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  aria-label={`Goles de ${m.home} contra ${m.away}`}
                  min={0}
                  max={20}
                  value={entries[selectedPlayer]?.[m.id]?.home ?? 0}
                  disabled={entries[selectedPlayer]?.[m.id]?.pending}
                  onChange={(e) => setValue(m.id, "home", Number(e.target.value))}
                  className="w-12 border border-rule bg-paper px-1 py-0.5 text-center font-mono text-[13px]"
                />
                <span className="text-ink-faint">-</span>
                <input
                  type="number"
                  aria-label={`Goles de ${m.away} contra ${m.home}`}
                  min={0}
                  max={20}
                  value={entries[selectedPlayer]?.[m.id]?.away ?? 0}
                  disabled={entries[selectedPlayer]?.[m.id]?.pending}
                  onChange={(e) => setValue(m.id, "away", Number(e.target.value))}
                  className="w-12 border border-rule bg-paper px-1 py-0.5 text-center font-mono text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => save(m.id)}
                  disabled={!selectedPlayer || entries[selectedPlayer]?.[m.id]?.pending}
                  aria-label={`Guardar pronóstico de ${m.home} contra ${m.away}`}
                  className="btn-plain text-[10px]"
                >
                  {entries[selectedPlayer]?.[m.id]?.pending ? "…" : "Guardar"}
                </button>
              </div>
            )}
            {entries[selectedPlayer]?.[m.id]?.error ? (
              <p role="alert" className="text-[11px] text-signal">{entries[selectedPlayer][m.id].error}</p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
