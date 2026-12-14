import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { api } from "../api/client";
import { keys } from "../api/hooks";
import { ErrorText } from "../components/ErrorText";
import { usePopup } from "../components/popup";

function useAuthMutation(path: string) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const popup = usePopup();
  return useMutation({
    mutationFn: (body: Record<string, string>) => api(path, { method: "POST", body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.me });
      const next = params.get("next");
      if (next) navigate(next, { replace: true });
      else popup?.close(); // back to the page you were on
    },
  });
}

export function LoginPage() {
  const { search } = useLocation(); // keeps ?next= when switching forms
  const login = useAuthMutation("/auth/login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password });
  };
  return (
    <form className="panel narrow" onSubmit={submit}>
      <h1>Log in</h1>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <label>
        Password
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
      </label>
      <ErrorText error={login.error} />
      <button className="btn primary" disabled={login.isPending}>
        Log in
      </button>
      <p className="muted auth-switch">
        No account? <Link to={`/register${search}`} replace>Sign up</Link>
      </p>
    </form>
  );
}

export function RegisterPage() {
  const { search } = useLocation();
  const register = useAuthMutation("/auth/register");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    register.mutate({ displayName, email, password });
  };
  return (
    <form className="panel narrow" onSubmit={submit}>
      <h1>Create your account</h1>
      <label>
        Display name
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={40} />
      </label>
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <label>
        Password (8+ characters)
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
      </label>
      <ErrorText error={register.error} />
      <button className="btn primary" disabled={register.isPending}>
        Sign up
      </button>
      <p className="muted auth-switch">
        Have an account? <Link to={`/login${search}`} replace>Log in</Link>
      </p>
    </form>
  );
}
