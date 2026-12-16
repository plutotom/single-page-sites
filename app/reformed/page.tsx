import Link from "next/link";

const prototypes = [
  {
    href: "/reformed/prototype1",
    number: "01",
    title: "Urge / craving check-in",
    blurb: "Tap-only log. Dense single screen. Target under 10 seconds.",
  },
] as const;

export default function ReformedPlaygroundPage() {
  return (
    <main>
      <div className="mx-auto flex min-h-screen w-full max-w-[430px] bg-black sm:items-center sm:justify-center sm:p-4">
        <section className="component-playground-phone relative flex w-full min-h-0 flex-col overflow-x-hidden sm:rounded-[2.2rem]">
          <div className="flex h-11 items-end justify-between px-6 pb-2 text-[0.78rem] font-extrabold text-(--cp-cream)">
            <span>Reformed</span>
            <div className="h-5 w-28 rounded-b-[1.1rem] bg-black" />
            <span className="text-(--cp-muted-soft)">Lab</span>
          </div>

          <header className="flex items-center justify-between border-b border-(--cp-line) bg-(--cp-bg-deep)/80 px-5 py-4 backdrop-blur-xl">
            <Link
              href="/"
              className="text-[0.72rem] font-extrabold uppercase tracking-[0.16em] text-(--cp-muted)"
            >
              Home
            </Link>
            <h1 className="text-lg font-extrabold tracking-[-0.02em] text-(--cp-cream)">
              Playground
            </h1>
            <span className="w-10" aria-hidden="true" />
          </header>

          <div className="flex flex-1 flex-col gap-5 px-5 pb-8 pt-6">
            <div>
              <p className="text-[0.72rem] font-extrabold uppercase tracking-[0.16em] text-(--cp-muted-soft)">
                Prototypes
              </p>
              <p className="mt-2 max-w-72 text-sm font-bold leading-5 text-(--cp-muted)">
                Drop new app experiments under{" "}
                <span className="text-(--cp-accent-strong)">/reformed</span>.
              </p>
            </div>

            <nav className="grid gap-3" aria-label="Reformed prototypes">
              {prototypes.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="reformed-hub-card block px-4 py-4"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.16em] text-(--cp-accent-strong)">
                      Prototype {item.number}
                    </p>
                    <span className="text-(--cp-muted-soft)" aria-hidden="true">
                      →
                    </span>
                  </div>
                  <h2 className="mt-2 text-xl font-extrabold tracking-[-0.04em] text-(--cp-cream)">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 text-sm font-bold leading-5 text-(--cp-muted)">
                    {item.blurb}
                  </p>
                </Link>
              ))}
            </nav>
          </div>
        </section>
      </div>
    </main>
  );
}
