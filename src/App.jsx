import React, { useEffect, useState } from "react";
import ChatPage from "./components/ChatPage.jsx";

export default function App() {
  const [theme, setTheme] = useState(
    localStorage.getItem("theme") || "dark"
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <div className="app-root">
      <h1 className="app-title">Random Audio Chat</h1>
      <ChatPage theme={theme} onToggleTheme={toggleTheme} />
      <footer className="footer">
         
        <span>Built by Rajiv 💬🎧</span>
      </footer>
    </div>
  );
}
