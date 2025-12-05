import React from "react";

export default function StatusBar({
  status,
  socketId,
  partnerId,
  onlineUsers,
  theme,
  onToggleTheme
}) {
  return (
    <div className="status-bar">
      <div className="status-left">
        <div>
          <strong>Status:</strong> {status}
        </div>
        <div className="online-indicator">
          Online users: <strong>{onlineUsers}</strong>
        </div>
      </div>

      <div className="status-right">
        <div className="ids">
          <span>
            <strong>You:</strong> {socketId || "connecting..."}
          </span>
          <span>
            <strong>Partner:</strong> {partnerId || "none"}
          </span>
        </div>
        <button className="theme-toggle" onClick={onToggleTheme}>
          {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
        </button>
      </div>
    </div>
  );
}
