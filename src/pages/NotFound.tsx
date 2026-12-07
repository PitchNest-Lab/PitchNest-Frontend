import { ArrowLeft, Home } from "lucide-react";
import { Link } from "react-router-dom";
import { LogoLink } from "../components/Logo";
import { ArcField } from "../components/brand/Arcs";

export default function NotFound() {
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-bg-main px-5 py-6 dark:bg-ink-950">
      <LogoLink showText size="sm" />
      <div className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center py-16 text-center">
        <p className="eyebrow mb-4">404</p>
        <h1 className="font-display text-4xl font-semibold tracking-[-0.03em] text-ink-950 dark:text-ink-50 sm:text-5xl">
          This room is empty
        </h1>
        <p className="mx-auto mt-4 max-w-sm leading-relaxed text-ink-600 dark:text-ink-400">
          We couldn&apos;t find that page. The link may be out of date, or the address may have been typed incorrectly.
        </p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <button type="button" onClick={() => window.history.back()} className="btn-secondary px-5 py-3">
            <ArrowLeft size={16} aria-hidden="true" /> Go back
          </button>
          <Link to="/" className="btn-primary px-5 py-3">
            <Home size={16} aria-hidden="true" /> Home page
          </Link>
        </div>
      </div>
      <ArcField rings={8} tone="ink" className="pointer-events-none absolute -bottom-px left-1/2 w-[900px] max-w-none -translate-x-1/2 opacity-70" />
    </main>
  );
}
