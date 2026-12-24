import { useState } from "react";
import api from "../api.js";

export default function Auth({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isLogin = mode === "login";

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post(`/auth/${mode}`, form);
      onAuth(data);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (err.request ? "Can't reach the server. Check that it's running and try again." : "Something went wrong. Try again.")
      );
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    setMode(isLogin ? "register" : "login");
    setError("");
  };

  return (
    <div className="auth">
      <aside className="auth-art">
        <h1>Talk to anyone the moment they’re online.</h1>
        <div className="thread" aria-hidden="true">
          <div className="msg theirs first last"><div className="bubble">Are we still on for the demo at 4?</div></div>
          <div className="msg mine first"><div className="bubble">Yes, pushing the last fix now.</div></div>
          <div className="msg mine last"><div className="bubble">Give me five minutes.</div></div>
          <div className="msg theirs first last">
            <div className="bubble typing-bubble"><i /><i /><i /></div>
          </div>
        </div>
      </aside>

      <main className="auth-main">
        <form className="auth-form" onSubmit={submit}>
          <h2>{isLogin ? "Log in" : "Create your account"}</h2>
          <p className="sub">
            {isLogin ? "Pick up your conversations where you left them." : "It takes a few seconds."}
          </p>

          {!isLogin && (
            <label className="field">
              <span>Name</span>
              <input name="name" value={form.name} onChange={change} autoComplete="name" required />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" value={form.email} onChange={change} autoComplete="email" required />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              value={form.password}
              onChange={change}
              minLength={6}
              autoComplete={isLogin ? "current-password" : "new-password"}
              required
            />
            {!isLogin && <small>At least 6 characters.</small>}
          </label>

          {error && <p className="error" role="alert">{error}</p>}

          <button className="primary" disabled={loading}>
            {loading ? "Please wait…" : isLogin ? "Log in" : "Create account"}
          </button>

          <p className="switch">
            {isLogin ? "New here?" : "Already have an account?"}{" "}
            <button type="button" className="text-btn" onClick={switchMode}>
              {isLogin ? "Create an account" : "Log in"}
            </button>
          </p>
        </form>
      </main>
    </div>
  );
}