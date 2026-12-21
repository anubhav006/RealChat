import { useState } from "react";
import Auth from "./pages/Auth.jsx";
import Chat from "./pages/Chat.jsx";

export default function App() {
  const [session, setSession] = useState(() => {
    try {
      const token = localStorage.getItem("token");
      const user = JSON.parse(localStorage.getItem("user"));
      return token && user ? { token, user } : null;
    } catch {
      return null;
    }
  });

  const handleAuth = (data) => {
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setSession({ token: data.token, user: data.user });
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setSession(null);
  };

  return session ? (
    <Chat session={session} onLogout={handleLogout} />
  ) : (
    <Auth onAuth={handleAuth} />
  );
}
