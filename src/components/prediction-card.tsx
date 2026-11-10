"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePrediction } from "@/lib/actions";
import type { FixtureEvent } from "@/lib/types";

export type FixtureView = {
  id: string;
  competition: string;
  matchday: number;
  stage: "league-phase" | "knockout-round-playoffs" | "round-of-16" | "quarterfinals" | "semifinals" | "final";
  leg: 1 | 2 | null;
  home: string;
  away: string;
  homeAbbr: string | null;
  awayAbbr: string | null;
  homeLogo: string | null;
  awayLogo: string | null;
  kickoff: string;
  kickoffLabel: string;
  status: "scheduled" | "live" | "finished";
  homeScore: number | null;
  awayScore: number | null;
  /** Minuto de ESPN ("67'", "90'+1'") y fase ("1T", "Descanso"...). */
  liveClock: string | null;
  livePhase: "1T" | "Descanso" | "2T" | "Prórroga" | "Penaltis" | null;
  events: FixtureEvent[];
  prediction: { home: number; away: number } | null;
  points: number | null;
};

type SaveState = "idle" | "pending" | "saved" | "error";

function Crest({
  src,
  abbr,
  name,
}: {
  src: string | null;
  abbr: string | null;
  name: string;
}) {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={24}
          height={24}
          loading="lazy"
          className="size-6 object-contain"
        />
      ) : (
        <span className="font-mono text-[9px] uppercase tracking-tight text-ink-faint">
          {abbr ?? name.slice(0, 3)}
        </span>
      )}
    </span>
  );
}

function Stepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-stretch border border-rule bg-paper">
      <button
        type="button"
        aria-label={`Bajar goles de ${label}`}
        onClick={() => onChange(Math.max(0, value - 1))}
        className="px-2 text-sm text-ink-soft transition hover:bg-ink hover:text-paper active:bg-ink active:text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal focus-visible:outline-offset-2"
      >
        −
      </button>
      <span className="w-7 border-x border-rule py-1 text-center font-mono text-[15px] font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Subir goles de ${label}`}
        onClick={() => onChange(Math.min(20, value + 1))}
        className="px-2 text-sm text-ink-soft transition hover:bg-ink hover:text-paper active:bg-ink active:text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal focus-visible:outline-offset-2"
      >
        +
      </button>
    </div>
  );
}

function useStarted(kickoff: string) {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const tick = () => setStarted(Date.parse(kickoff) <= Date.now());
    tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, [kickoff]);
  return started;
}

function PointsStamp({ points }: { points: number | null }) {
  if (points === null) return null;
  if (points >= 3) {
    return (
      <span className="bg-ink px-2 py-1 font-mono text-[11px] font-bold text-paper">
        +3
      </span>
    );
  }
  if (points === 1) {
    return (
      <span className="border border-ink px-2 py-1 font-mono text-[11px] font-bold">
        +1
      </span>
    );
  }
  return (
    <span className="border border-rule px-2 py-1 font-mono text-[11px] text-ink-faint">
      0
    </span>
  );
}

export function PredictionCard({
  fixture,
  matchdayLabel,
  hideResult = false,
  readOnly = false,
}: {
  fixture: FixtureView;
  matchdayLabel?: string;
  hideResult?: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const started = useStarted(fixture.kickoff);
  const [home, setHome] = useState(fixture.prediction?.home ?? 0);
  const [away, setAway] = useState(fixture.prediction?.away ?? 0);
  const [saved, setSaved] = useState(fixture.prediction);
  const [touched, setTouched] = useState(false);
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const editable = !readOnly && fixture.status === "scheduled" && !started;
  const finished = fixture.status === "finished";
  const winner =
    !hideResult &&
    finished &&
    fixture.homeScore !== null &&
    fixture.awayScore !== null
      ? Math.sign(fixture.homeScore - fixture.awayScore)
      : 0;

  // Autoguardado: medio segundo después del último toque.
  useEffect(() => {
    if (!touched || !editable) return;
    const timer = setTimeout(() => {
      startTransition(async () => {
        const result = await savePrediction(fixture.id, home, away);
        if (result.ok) {
          setSaved({ home, away });
          setState("saved");
          router.refresh();
        } else {
          setState("error");
          setError(result.error);
        }
      });
    }, 600);

    return () => clearTimeout(timer);
  }, [home, away, touched, editable, fixture.id, router, startTransition]);

  useEffect(() => {
    if (state !== "saved") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  const rows = [
    {
      side: "home" as const,
      name: fixture.home,
      abbr: fixture.homeAbbr,
      logo: fixture.homeLogo,
      value: home,
      set: (next: number) => {
        setTouched(true);
        setState("pending");
        setHome(next);
      },
      leads: winner > 0,
    },
    {
      side: "away" as const,
      name: fixture.away,
      abbr: fixture.awayAbbr,
      logo: fixture.awayLogo,
      value: away,
      set: (next: number) => {
        setTouched(true);
        setState("pending");
        setAway(next);
      },
      leads: winner < 0,
    },
  ];

  const hint = finished
    ? fixture.prediction
      ? readOnly
        ? `Pronóstico: ${fixture.prediction.home}-${fixture.prediction.away}`
        : `Tu pronóstico ${fixture.prediction.home}-${fixture.prediction.away}`
      : "Sin pronóstico"
    : editable
      ? isPending || state === "pending"
        ? "Guardando…"
        : state === "saved"
          ? "Guardado"
          : state === "error"
            ? (error ?? "No se pudo guardar")
            : saved
              ? `Tu pronóstico ${saved.home}-${saved.away}`
              : ""
      : fixture.prediction
        ? readOnly
          ? `Pronóstico: ${fixture.prediction.home}-${fixture.prediction.away}`
          : `Tu pronóstico ${fixture.prediction.home}-${fixture.prediction.away}`
        : "Sin pronóstico";

  const liveLabel =
    fixture.livePhase === "Descanso"
      ? "Descanso"
      : ["En juego", fixture.livePhase, fixture.liveClock]
          .filter(Boolean)
          .join(" · ");

  return (
    <article className="py-3">
      <header className="flex items-center justify-between gap-2">
        <span className="eyebrow">
          {matchdayLabel ? `${matchdayLabel} · ` : ""}{fixture.kickoffLabel}
        </span>
        {fixture.status === "live" || (started && !finished) ? (
          <span className="eyebrow flex items-center gap-1.5 text-signal">
            <span className="size-1.5 animate-pulse bg-signal" />
            {liveLabel}
          </span>
        ) : finished ? (
          <span className="eyebrow">Final</span>
        ) : null}
      </header>

      <div className="mt-1.5">
        {rows.map((row) => {
          const real =
            row.side === "home" ? fixture.homeScore : fixture.awayScore;
          const rowEvents = hideResult
            ? []
            : fixture.events.filter((event) => event.team === row.name);
          const lockedValue = saved
            ? row.side === "home"
              ? saved.home
              : saved.away
            : null;

          return (
            <div
              key={row.side}
              className="flex items-center gap-2 border-b border-rule/50 py-1 last:border-b-0"
            >
              <Crest src={row.logo} abbr={row.abbr} name={row.name} />
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-[13.5px] ${
                    row.leads ? "font-bold" : "font-medium"
                  }`}
                >
                  {row.name}
                </p>
                {rowEvents.length > 0 ? (
                  <ul className="mt-0.5 space-y-0.5">
                    {rowEvents.map((event, index) => (
                      <li key={`${event.kind}-${event.minute}-${index}`} className="flex min-w-0 items-center gap-1.5 text-[10px] leading-tight text-ink-soft">
                        <span className="w-7 shrink-0 font-mono tabular-nums text-ink-faint">
                          {event.minute ?? "–"}
                        </span>
                        {event.kind === "goal" ? (
                          <span aria-label="Gol" title="Gol">⚽</span>
                        ) : (
                          <span
                            aria-label={event.kind === "red-card" ? "Tarjeta roja" : "Tarjeta amarilla"}
                            title={event.kind === "red-card" ? "Tarjeta roja" : "Tarjeta amarilla"}
                            className={`h-3 w-2 shrink-0 rounded-[1px] ${event.kind === "red-card" ? "bg-signal" : "bg-[#e1b844]"}`}
                          />
                        )}
                        <span className="min-w-0 truncate">{event.player ?? (event.kind === "goal" ? "Gol" : "Tarjeta")}</span>
                        {event.ownGoal ? <span className="shrink-0 text-ink-faint">p.p.</span> : null}
                        {event.penalty ? <span className="shrink-0 text-ink-faint">pen.</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              {editable ? (
                <Stepper value={row.value} onChange={row.set} label={row.name} />
              ) : hideResult ? (
                <span
                  aria-label="Resultado oculto"
                  title="Resultado oculto"
                  className="w-9 text-right font-mono text-lg font-bold tabular-nums text-ink-faint"
                >
                  –
                </span>
              ) : (
                <span
                  className={`w-9 text-right font-mono text-lg font-bold tabular-nums ${
                    fixture.status === "live" ? "text-signal" : ""
                  }`}
                >
                  {real ?? lockedValue ?? "–"}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <footer className="mt-1.5 flex min-h-5 items-center justify-between gap-3">
        <span
          className={`truncate text-[11px] ${
            state === "error" ? "text-signal" : "text-ink-faint"
          }`}
        >
          {hint}
        </span>
        {finished && !hideResult ? (
          <PointsStamp points={fixture.points} />
        ) : null}
      </footer>

    </article>
  );
}
