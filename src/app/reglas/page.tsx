import Link from "next/link";

export const metadata = { title: "Reglas · La Porra" };

export default function RulesPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-5 py-10">
      <Link
        href="/"
        className="eyebrow underline decoration-rule decoration-1 underline-offset-4 transition hover:text-ink"
      >
        ← Volver
      </Link>

      <h1 className="mt-5 font-display text-[40px] leading-[0.95] tracking-tight">
        Las reglas
      </h1>
      <p className="mt-3 max-w-sm text-[13.5px] leading-relaxed text-ink-soft">
        Pocas y claras, para que nadie tenga excusas el lunes.
      </p>

      <div className="mt-10">
        <section className="border-t border-ink/20 py-6">
          <h2 className="font-display text-[19px]">Puntuación</h2>
          <ul className="mt-3">
            {[
              ["Marcador exacto", "3 pts"],
              ["Ganador acertado (o empate), marcador no", "1 pt"],
              ["Fallo", "0 pts"],
            ].map(([label, value]) => (
              <li
                key={label}
                className="flex items-baseline justify-between gap-4 border-b border-rule/60 py-2 text-[13.5px]"
              >
                <span>{label}</span>
                <span className="font-mono text-[12px] font-bold">{value}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t border-rule py-6">
          <h2 className="font-display text-[19px]">Cierre de pronósticos</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            Cada partido se bloquea{" "}
            <strong className="font-semibold text-ink">al pitido inicial</strong>, no
            al empezar la jornada. Puedes cambiar tu marcador hasta el último
            segundo. Lo que no se guarde antes, no cuenta.
          </p>
        </section>

        <section className="border-t border-rule py-6">
          <h2 className="font-display text-[19px]">Desempates</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            A igualdad de puntos: más marcadores exactos, luego más aciertos, y si
            sigue el empate, orden alfabético (sí, arbitrario).
          </p>
        </section>

        <section className="border-t border-rule py-6">
          <h2 className="font-display text-[19px]">Tu identidad</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            No hay contraseñas: tu nombre dentro del grupo es tu cuenta. Si cambias
            de móvil o borras el navegador, vuelve a entrar con el mismo nombre y
            recuperas tus puntos. Si activas el login con Google, además podrás
            entrar desde cualquier dispositivo sin depender de la cookie.
          </p>
        </section>

        <section className="border-t border-rule py-6">
          <h2 className="font-display text-[19px]">Los datos</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
            Calendario, horarios y resultados se actualizan automáticamente desde
            ESPN. Si ves algo desfasado, dale a «Actualizar»: se consulta como mucho
            cada diez minutos.
          </p>
        </section>
      </div>
    </main>
  );
}
