import type { Evolution } from "@/lib/scoring";

/** Colores de imprenta, mates y distinguibles sobre el papel. */
const PALETTE = [
  "#2f5d50",
  "#2b4c7e",
  "#8a5a2b",
  "#6b4a7a",
  "#7a7f2f",
  "#a33d63",
  "#4a6b6b",
];

const INK = "#17130f";
const FAINT = "#93887a";
const RULE = "#d6cbb8";

const WIDTH = 360;
const HEIGHT = 138;
const LEFT = 22;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 22;

/** Etiquetas del eje X sin amontonarse cuando hay muchas jornadas. */
function visibleTicks(total: number): Set<number> {
  if (total <= 10) return new Set(Array.from({ length: total }, (_, i) => i));

  const ticks = new Set<number>();
  for (let i = 0; i < total; i += 2) ticks.add(i);
  ticks.add(total - 1);
  if (total > 2) ticks.delete(total - 2);
  return ticks;
}

export function EvolutionChart({
  evolution,
  labels,
  meId,
}: {
  evolution: Evolution;
  /** Una etiqueta por jornada ("J1", "Octavos ida"...). */
  labels: string[];
  meId: string;
}) {
  const { matchdays, lines, max } = evolution;
  const plotWidth = WIDTH - LEFT - RIGHT;
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const scale = Math.max(3, max);
  const ticks = visibleTicks(matchdays.length);

  const x = (index: number) =>
    matchdays.length === 1
      ? LEFT + plotWidth / 2
      : LEFT + (index * plotWidth) / (matchdays.length - 1);
  const y = (value: number) => TOP + plotHeight - (value / scale) * plotHeight;

  const gridValues = [...new Set([0, Math.round(scale / 2), scale])];
  const ordered = [
    ...lines.filter((line) => line.playerId !== meId),
    ...lines.filter((line) => line.playerId === meId),
  ];

  return (
    <div className="mt-1">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full"
        role="img"
        aria-label="Puntos acumulados jornada a jornada"
      >
        <title>Puntos acumulados jornada a jornada</title>

        {gridValues.map((value) => (
          <g key={value}>
            <line
              x1={LEFT}
              x2={WIDTH - RIGHT}
              y1={y(value)}
              y2={y(value)}
              stroke={RULE}
              strokeWidth={0.7}
              strokeDasharray={value === 0 ? undefined : "2 3"}
            />
            <text
              x={LEFT - 4}
              y={y(value)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={8}
              fill={FAINT}
            >
              {value}
            </text>
          </g>
        ))}

        {ordered.map((line) => {
          const me = line.playerId === meId;
          const color = me ? INK : PALETTE[line.slot % PALETTE.length];
          const points = line.values.map((value, index) => [x(index), y(value)] as const);
          const last = points[points.length - 1];

          return (
            <g key={line.playerId}>
              {points.length > 1 ? (
                <polyline
                  points={points.map(([px, py]) => `${px},${py}`).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeWidth={me ? 2 : 1.4}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}

              {points.map(([px, py], index) => (
                <circle
                  key={index}
                  cx={px}
                  cy={py}
                  r={me ? 2.4 : 1.9}
                  fill={color}
                />
              ))}

              {/* El último punto, el de la jornada en curso, va enmarcado. */}
              <circle
                cx={last[0]}
                cy={last[1]}
                r={me ? 4.6 : 3.9}
                fill="none"
                stroke={color}
                strokeWidth={0.9}
                opacity={0.55}
              />
            </g>
          );
        })}

        {matchdays.map((matchday, index) =>
          ticks.has(index) ? (
            <text
              key={matchday}
              x={x(index)}
              y={HEIGHT - 8}
              textAnchor="middle"
              fontSize={8.5}
              fill={FAINT}
            >
              {labels[index] ?? `J${matchday}`}
            </text>
          ) : null,
        )}
      </svg>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
        {lines.map((line) => {
          const me = line.playerId === meId;
          return (
            <li key={line.playerId} className="flex items-baseline gap-1.5">
              <span
                aria-hidden
                className="inline-block h-[2px] w-3.5 translate-y-[-2px]"
                style={{
                  backgroundColor: me ? INK : PALETTE[line.slot % PALETTE.length],
                }}
              />
              <span className={`text-[11px] ${me ? "font-semibold" : ""}`}>
                {line.name}
              </span>
              {me ? <span className="eyebrow">tú</span> : null}
              <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                {line.total}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
