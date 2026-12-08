import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ w?: string; ended?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h1 className="text-xl font-semibold text-slate-900">Sign in</h1>
        <p className="mb-5 text-sm text-slate-500">Billing, stock and your business in one place.</p>
        {sp.ended && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Your session ended - please sign in again.</p>}
        <LoginForm workspace={sp.w ?? ""} />
      </div>
    </main>
  );
}
