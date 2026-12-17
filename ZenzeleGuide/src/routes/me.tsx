import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, ChevronRight, CircleDollarSign, FileText, Landmark, Loader2, LogOut, Plus, ShieldCheck, UsersRound, WalletCards } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/site/logo";
import { signOut, useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/me")({
  head: () => ({ meta: [{ title: "Workspaces — Zenzele Guide" }, { name: "robots", content: "noindex" }] }),
  component: WorkspaceHub,
});

type WorkspaceKind = "personal" | "business" | "organisation";
type Workspace = { id: string; kind: WorkspaceKind; name: string; currency_code: string; created_at: string };
type Invoice = { id: string; invoice_number: string; status: "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void"; total_cents: number; due_date: string | null };
type WorkspaceQuery = { select: (columns: string) => { order: (column: string, options: { ascending: boolean }) => Promise<{ data: Workspace[] | null; error: Error | null }> } };
type InvoiceQuery = { select: (columns: string) => { eq: (column: string, value: string) => { order: (column: string, options: { ascending: boolean }) => Promise<{ data: Invoice[] | null; error: Error | null }> } } };
type FinanceClient = {
  from: ((table: "workspaces") => WorkspaceQuery) & ((table: "invoices") => InvoiceQuery);
  rpc: (name: "create_workspace", params: { _kind: WorkspaceKind; _name: string }) => Promise<{ data: Workspace | null; error: Error | null }>;
};
const finance = supabase as unknown as FinanceClient;

const workspaceOptions: Array<{ kind: WorkspaceKind; title: string; body: string; Icon: typeof Landmark }> = [
  { kind: "personal", title: "Personal", body: "Budgets, bills, commitments and savings goals.", Icon: Landmark },
  { kind: "business", title: "Business", body: "Invoices, customers, expenses and cash flow.", Icon: Building2 },
  { kind: "organisation", title: "Organisation", body: "Funding, projects, approvals and reporting.", Icon: UsersRound },
];

function WorkspaceHub() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState<WorkspaceKind | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Workspace | null>(null);
  const workspaces = useQuery({
    queryKey: ["workspaces", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await finance.from("workspaces").select("id, kind, name, currency_code, created_at").order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      if (!creating || !name.trim()) throw new Error("Enter a name for this workspace.");
      const { data, error } = await finance.rpc("create_workspace", { _kind: creating, _name: name.trim() });
      if (error) throw error;
      return data;
    },
    onSuccess: (workspace) => { setCreating(null); setName(""); setSelected(workspace); queryClient.invalidateQueries({ queryKey: ["workspaces"] }); },
  });

  if (loading) return <LoadingPage />;
  if (!user) { window.location.assign("/auth"); return <LoadingPage />; }
  if (selected) return <WorkspaceDashboard workspace={selected} onBack={() => setSelected(null)} />;

  return <div className="min-h-screen bg-muted">
    <header className="border-b border-border bg-white"><div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 lg:px-8"><a href="/"><Logo /></a><div className="flex items-center gap-3"><span className="hidden text-sm text-muted-foreground sm:block">{user.email}</span><button onClick={() => signOut().then(() => window.location.assign("/"))} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-secondary hover:bg-muted"><LogOut className="h-4 w-4"/> Sign out</button></div></div></header>
    <main className="mx-auto max-w-7xl px-5 py-10 lg:px-8"><div className="flex flex-col gap-5 border-b border-border pb-8 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-sm font-bold uppercase tracking-[.14em] text-primary">Your workspaces</p><h1 className="mt-2 text-3xl font-extrabold">Choose where you want to work.</h1><p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Each workspace keeps its data, people and permissions completely separate.</p></div><button onClick={() => setCreating("personal")} className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-white hover:bg-primary/90"><Plus className="h-4 w-4"/> New workspace</button></div>
      {workspaces.isLoading ? <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-primary"/></div> : workspaces.isError ? <p className="mt-8 rounded-lg bg-destructive/10 p-4 text-sm text-destructive">We could not load your workspaces. Please refresh and try again.</p> : workspaces.data?.length ? <WorkspaceList workspaces={workspaces.data} onAdd={() => setCreating("personal")} /> : <EmptyState onCreate={setCreating} />}
    </main>
    {creating && <CreateWorkspace kind={creating} name={name} setName={setName} onClose={() => { setCreating(null); setName(""); }} onSubmit={() => create.mutate()} pending={create.isPending} error={create.error instanceof Error ? create.error.message : null} />}
  </div>;
}

function WorkspaceList({ workspaces, onAdd }: { workspaces: Workspace[]; onAdd: () => void }) { return <section className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{workspaces.map((space) => { const option = workspaceOptions.find((item) => item.kind === space.kind)!; return <a href="#overview" key={space.id} className="group rounded-xl border border-border bg-white p-6 transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-[#142537]/5"><div className="flex items-start justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-lg bg-muted text-primary"><option.Icon className="h-5 w-5"/></span><ChevronRight className="h-5 w-5 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary"/></div><p className="mt-8 text-xs font-bold uppercase tracking-[.14em] text-primary">{option.title}</p><h2 className="mt-2 text-xl font-bold">{space.name}</h2><p className="mt-2 text-sm text-muted-foreground">{space.currency_code} · Financial workspace</p></a>; })}<button onClick={onAdd} className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white p-6 text-center transition hover:border-primary hover:bg-primary/5"><Plus className="h-5 w-5 text-primary"/><span className="mt-3 text-sm font-bold text-secondary">Add another workspace</span><span className="mt-1 text-xs text-muted-foreground">Personal, business or organisation</span></button></section>; }
function WorkspaceDashboard({ workspace, onBack }: { workspace: Workspace; onBack: () => void }) { const invoices = useQuery({ queryKey: ["workspace-invoices", workspace.id], queryFn: async () => { const { data, error } = await finance.from("invoices").select("id, invoice_number, status, total_cents, due_date").eq("workspace_id", workspace.id).order("created_at", { ascending: false }); if (error) throw error; return data ?? []; } }); const outstanding = (invoices.data ?? []).filter((item) => ["sent", "partially_paid", "overdue"].includes(item.status)).reduce((total, item) => total + item.total_cents, 0); return <div className="min-h-screen bg-muted"><header className="border-b border-border bg-white"><div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 lg:px-8"><a href="/"><Logo /></a><button onClick={onBack} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-secondary hover:bg-muted"><ArrowLeft className="h-4 w-4"/> Workspaces</button></div></header><main className="mx-auto max-w-7xl px-5 py-10 lg:px-8"><p className="text-sm font-bold uppercase tracking-[.14em] text-primary">{workspace.kind} workspace</p><div className="mt-2 flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-3xl font-extrabold">{workspace.name}</h1><p className="mt-2 text-sm text-muted-foreground">Overview · {workspace.currency_code}</p></div><button className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-white"><Plus className="h-4 w-4"/> Create invoice</button></div><nav className="mt-8 flex gap-5 overflow-x-auto border-b border-border text-sm font-semibold"><span className="border-b-2 border-primary pb-3 text-primary">Overview</span><span className="pb-3 text-muted-foreground">Invoices</span><span className="pb-3 text-muted-foreground">Contacts</span><span className="pb-3 text-muted-foreground">Expenses</span><span className="pb-3 text-muted-foreground">Reports</span></nav><section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><Metric icon={WalletCards} label="Outstanding" value={formatMoney(outstanding, workspace.currency_code)} /><Metric icon={FileText} label="Invoices" value={invoices.isLoading ? "…" : String(invoices.data?.length ?? 0)} /><Metric icon={ShieldCheck} label="Workspace access" value="Protected" /></section><section className="mt-8 rounded-xl border border-border bg-white p-6"><div className="flex items-center justify-between"><div><h2 className="text-lg font-bold">Recent invoices</h2><p className="mt-1 text-sm text-muted-foreground">Money coming into this workspace.</p></div><CircleDollarSign className="h-5 w-5 text-primary"/></div>{invoices.isLoading ? <Loader2 className="mt-8 h-5 w-5 animate-spin text-primary"/> : invoices.data?.length ? <div className="mt-5 divide-y divide-border">{invoices.data.slice(0, 5).map((invoice) => <div key={invoice.id} className="flex items-center justify-between py-4"><div><p className="font-semibold">{invoice.invoice_number}</p><p className="mt-1 text-xs capitalize text-muted-foreground">{invoice.status.replace("_", " ")}</p></div><p className="font-bold">{formatMoney(invoice.total_cents, workspace.currency_code)}</p></div>)}</div> : <div className="mt-6 rounded-lg bg-muted p-5"><p className="font-semibold">No invoices yet</p><p className="mt-1 text-sm leading-6 text-muted-foreground">Create your first invoice when you are ready to request payment directly into your own bank account.</p></div>}</section></main></div>; }
function Metric({ icon: Icon, label, value }: { icon: typeof Landmark; label: string; value: string }) { return <div className="rounded-xl border border-border bg-white p-5"><Icon className="h-5 w-5 text-primary"/><p className="mt-5 text-sm text-muted-foreground">{label}</p><p className="mt-1 text-xl font-extrabold">{value}</p></div>; }
function formatMoney(cents: number, currency: string) { return new Intl.NumberFormat("en-ZA", { style: "currency", currency, minimumFractionDigits: 2 }).format(cents / 100); }
function EmptyState({ onCreate }: { onCreate: (kind: WorkspaceKind) => void }) { return <section className="mt-10"><div className="max-w-2xl"><h2 className="text-2xl font-extrabold">Start with the workspace that fits today.</h2><p className="mt-3 leading-7 text-muted-foreground">You can add more later without combining personal and business financial records.</p></div><div className="mt-7 grid gap-4 md:grid-cols-3">{workspaceOptions.map(({ kind, title, body, Icon }) => <button key={kind} onClick={() => onCreate(kind)} className="group rounded-xl border border-border bg-white p-6 text-left transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-[#142537]/5"><span className="flex h-11 w-11 items-center justify-center rounded-lg bg-muted text-primary"><Icon className="h-5 w-5"/></span><h3 className="mt-7 text-lg font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p><span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-primary">Create workspace <ChevronRight className="h-4 w-4"/></span></button>)}</div><div className="mt-8 flex gap-3 rounded-xl border border-border bg-white p-5"><ShieldCheck className="h-5 w-5 shrink-0 text-primary"/><p className="text-sm leading-6 text-muted-foreground">Workspaces are isolated by default. You choose who can access a business or organisation workspace and what they can do in it.</p></div></section>; }
function CreateWorkspace({ kind, name, setName, onClose, onSubmit, pending, error }: { kind: WorkspaceKind; name: string; setName: (value: string) => void; onClose: () => void; onSubmit: () => void; pending: boolean; error: string | null }) { const option = workspaceOptions.find((item) => item.kind === kind)!; return <div role="dialog" aria-modal="true" aria-labelledby="workspace-title" className="fixed inset-0 z-50 grid place-items-center bg-secondary/60 p-5"><form onSubmit={(event) => { event.preventDefault(); onSubmit(); }} className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl"><p className="text-sm font-bold uppercase tracking-[.14em] text-primary">New {option.title} workspace</p><h2 id="workspace-title" className="mt-2 text-2xl font-extrabold">Give it a clear name.</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{option.body}</p><label className="mt-6 block text-sm font-semibold">Workspace name<input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder={kind === "personal" ? "e.g. My personal finances" : kind === "business" ? "e.g. Mahlangu Studio" : "e.g. Siyakhula Trust"} className="mt-2 w-full rounded-lg border border-border px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-primary"/></label>{error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}<div className="mt-7 flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-lg px-4 py-2.5 text-sm font-bold text-secondary hover:bg-muted">Cancel</button><button disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{pending && <Loader2 className="h-4 w-4 animate-spin"/>} Create workspace</button></div></form></div>; }
function LoadingPage() { return <div className="grid min-h-screen place-items-center bg-muted"><Loader2 className="h-7 w-7 animate-spin text-primary"/></div>; }
