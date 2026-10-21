"use client";

import { useRouter, useSearchParams } from "next/navigation";

export function PlayerSelector({
  players,
  currentId,
  viewedId,
}: {
  players: { id: string; name: string }[];
  currentId: string;
  viewedId: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const value = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    if (value === currentId) {
      params.delete("ver");
    } else {
      params.set("ver", value);
    }
    router.push(`?${params.toString()}`);
  }

  const effective = viewedId ?? currentId;

  return (
    <label className="flex items-baseline gap-2 text-[12px] text-ink-soft">
      <span className="eyebrow">Ver pronósticos de</span>
      <select
        value={effective}
        onChange={onChange}
        className="border border-rule bg-paper px-2 py-1 text-[12px] text-ink focus:outline-none focus:border-ink"
      >
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.id === currentId ? " (tú)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}