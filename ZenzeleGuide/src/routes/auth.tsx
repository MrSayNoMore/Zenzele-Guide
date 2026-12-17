import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, LockKeyhole, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Logo } from "@/components/site/logo";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Sign in — Zenzele Guide" }] }),
  component: Auth,
});

function Auth() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const result = mode === "sign-in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/auth/confirm` } });
      if (result.error) throw result.error;
      if (mode === "sign-up" && !result.data.session) {
        setMessage("Check your email to confirm your account, then return here to sign in.");
        return;
      }
      window.location.assign("/me");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We could not sign you in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="grid min-h-screen bg-muted lg:grid-cols-2">
    <section className="hidden bg-secondary p-12 text-white lg:flex lg:flex-col">
      <Logo onDark />
      <div className="my-auto max-w-md"><p className="text-sm font-bold uppercase tracking-[.14em] text-[#C8EB66]">One secure account</p><h1 className="mt-4 text-5xl font-extrabold leading-tight">Your financial life, clearly connected.</h1><p className="mt-6 leading-7 text-slate-300">Sign in once, then move between your personal, business and organisation workspaces with the right people and permissions in each.</p></div>
      <p className="text-sm text-slate-400">Zenzele Guide never holds your funds.</p>
    </section>
    <section className="flex items-center justify-center bg-white px-5 py-12"><div className="w-full max-w-md">
      <div className="lg:hidden"><Logo /></div>
      <p className="mt-10 text-sm font-semibold text-primary">{mode === "sign-in" ? "WELCOME BACK" : "START WITH CLARITY"}</p>
      <h1 className="mt-2 text-3xl font-extrabold">{mode === "sign-in" ? "Sign in to Zenzele Guide" : "Create your account"}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{mode === "sign-in" ? "Use your email to continue to your workspaces." : "Start with one account; add personal, business or organisation workspaces when you are ready."}</p>
      <form className="mt-8 space-y-5" onSubmit={submit}>
        <label className="block text-sm font-semibold">Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="mt-2 w-full rounded-lg border border-border px-3 py-3 text-sm outline-none ring-primary focus:ring-2" /></label>
        <label className="block text-sm font-semibold">Password<input required minLength={8} type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" className="mt-2 w-full rounded-lg border border-border px-3 py-3 text-sm outline-none ring-primary focus:ring-2" /></label>
        {mode === "sign-in" && <div className="text-right text-sm"><a href="/auth/update-password" className="font-semibold text-primary">Forgot password?</a></div>}
        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm text-secondary">{message}</p>}
        <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3.5 text-sm font-bold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <>{mode === "sign-in" ? "Sign in" : "Create account"} <ArrowRight className="h-4 w-4" /></>}</button>
      </form>
      <div className="mt-7 flex gap-3 rounded-lg bg-muted p-4"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary"/><p className="text-xs leading-5 text-muted-foreground">Secure access with workspace-level permissions. Platform administrator access is separately protected and never available through public registration.</p></div>
      <p className="mt-7 text-center text-sm text-muted-foreground">{mode === "sign-in" ? "New to Zenzele Guide?" : "Already have an account?"} <button onClick={() => { setMode(mode === "sign-in" ? "sign-up" : "sign-in"); setError(null); setMessage(null); }} className="font-bold text-primary">{mode === "sign-in" ? "Create an account" : "Sign in"}</button></p>
    </div></section>
  </main>;
}
