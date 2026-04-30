"use client";

import { FormEvent, useState, useTransition } from "react";

export function LoginScreen() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    startTransition(async () => {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (!response.ok) {
        const body = (await response.json()) as { error?: string };
        setError(body.error ?? "Login failed");
        return;
      }

      window.location.reload();
    });
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(255,204,149,0.18),_transparent_35%),linear-gradient(135deg,_#0f1725_0%,_#13111f_45%,_#2b1f16_100%)] px-6 py-10 text-white">
      <div className="mx-auto flex min-h-[90vh] max-w-6xl items-center">
        <div className="grid w-full gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-[2rem] border border-white/10 bg-white/6 p-8 shadow-[0_40px_120px_rgba(0,0,0,0.35)] backdrop-blur">
            <p className="text-sm uppercase tracking-[0.34em] text-amber-200/80">Private Creator Console</p>
            <h1 className="mt-6 max-w-3xl font-serif text-5xl leading-tight sm:text-6xl">
              ComfyUI, storyboarding, and prompt extraction in one polished workspace.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-white/72">
              Import a workflow, turn shots into a guided storyboard, analyze reference images into usable prompt packs, and move through generations one selected winner at a time.
            </p>
            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {[
                "Workflow sections stay simple first and deep on demand.",
                "Image prompting turns references into editable creator-ready prompt packs.",
                "Mock mode lets the app run immediately while RunPod settings stay ready for live use.",
              ].map((item) => (
                <div key={item} className="rounded-3xl border border-white/10 bg-black/20 p-4 text-sm leading-6 text-white/75">
                  {item}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[2rem] border border-white/10 bg-[#f6eee4] p-8 text-slate-900 shadow-[0_40px_120px_rgba(0,0,0,0.28)]">
            <p className="text-sm uppercase tracking-[0.34em] text-amber-700">Sign in</p>
            <h2 className="mt-4 font-serif text-3xl">Open your studio</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              The default local password is <span className="font-semibold text-slate-900">studio</span> unless you set `APP_PASSWORD`.
            </p>
            <form className="mt-8 space-y-4" onSubmit={onSubmit}>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base outline-none ring-0 transition focus:border-amber-500"
                  placeholder="Enter studio password"
                />
              </label>
              {error ? (
                <p className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-2xl bg-slate-950 px-5 py-3 text-base font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? "Opening studio..." : "Enter private studio"}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
