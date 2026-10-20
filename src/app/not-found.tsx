import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-20">
      <p className="font-mono text-[11px] tracking-[0.3em] text-ink-faint">404</p>
      <h1 className="mt-3 font-display text-[34px] leading-none">
        Esta porra no existe
      </h1>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink-soft">
        Revisa el código con tu grupo, puede que se haya copiado mal.
      </p>
      <Link href="/" className="btn mt-7 self-start">
        Volver al inicio
      </Link>
    </main>
  );
}
