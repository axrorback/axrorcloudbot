import { useState, type FormEvent } from "react";
import { Navigate, useLocation } from "react-router";
import { TextField } from "@/components/ui";
import { errorText } from "@/lib/format";
import { signIn, useSession } from "@/stores/session";

export function Login() {
  const user = useSession((state) => state.user);
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={from} replace />;

  function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    signIn(username.trim(), password)
      .catch((reason: unknown) => {
        setError(errorText(reason));
        setPassword("");
      })
      .finally(() => setBusy(false));
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-bold">Boshqaruv paneli</h1>
        <p className="mt-1 mb-7 text-muted">Axror Cloud jamoasi uchun</p>
        <form onSubmit={submit} className="space-y-4">
          <TextField label="Login" value={username} onChange={setUsername} required autoComplete="username" />
          <TextField label="Parol" type="password" value={password} onChange={setPassword} required autoComplete="current-password" />
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <button className="button-primary min-h-11 w-full" disabled={busy}>
            {busy ? "Kirilmoqda" : "Kirish"}
          </button>
        </form>
      </div>
    </main>
  );
}
