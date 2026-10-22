"use client";

import { useState, useTransition } from "react";
import { saveRetroactivePrediction } from "@/lib/actions";

type Player = { id: string; name: string };
type Match = {
  id: string;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
};

export function RetroactivePanel({
  players,
  matches,
}: {
  players: Player[];
  matches: Match[];
}) {
  const [selectedPlayer, setSelectedPlayer] = useState(players[0]?.id ?? "");
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<string, { home: number; away: number }>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  function setValue(id: string, side: "home" | "away", val: number) {
    setValues((prev) => ({
      ...prev,
      [id]: { home: prev[id]?.home ?? 0, away: prev[id]?.away ?? 0, [side]: val },
    }));
  }

  function save(id: string) {
    const v = values[id];
    if (!v) return;
    startTransition(async () => {
      const result = await saveRetroactivePrediction(selectedPlayer, id, v.home, v.away);
      if (result.ok) {
        setSaved((prev) => ({ ...prev, [id]: true }));
        setErrors((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      } else {
        setErrors((prev) => ({ ...prev, [id]: result.error }));
      }
    });
  }

  if (matches.length === 0) return null;

  return (
    <section className="mt-9 border-t-2 border-ink pt-5">
      <h2 className="font-display text-[19px]">Cargar pronóstico retroactivo</h2>
      <p className="mt-1 text-[12px] text-ink-soft">
        Solo visible para el creador del grupo. Partidos terminados.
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
            {saved[m.id] ? (
              <span className="eyebrow text-signal">Guardado</span>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={values[m.id]?.home ?? 0}
                  onChange={(e) => setValue(m.id, "home", Number(e.target.value))}
                  className="w-12 border border-rule bg-paper px-1 py-0.5 text-center font-mono text-[13px]"
                />
                <span className="text-ink-faint">-</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={values[m.id]?.away ?? 0}
                  onChange={(e) => setValue(m.id, "away", Number(e.target.value))}
                  className="w-12 border border-rule bg-paper px-1 py-0.5 text-center font-mono text-[13px]"
                />
                <button
                  type="button"
                  onClick={() => save(m.id)}
                  disabled={pending}
                  className="btn-plain text-[10px]"
                >
                  {pending ? "…" : "Guardar"}
                </button>
              </div>
            )}
            {errors[m.id] ? (
              <p className="text-[11px] text-signal">{errors[m.id]}</p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}