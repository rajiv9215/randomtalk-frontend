import React from "react";

export default function MessageList({ messages }) {
  return (
    <div className="messages">
      {messages.length === 0 && (
        <div className="message system">No messages yet. Say hi 👋</div>
      )}
      {messages.map((msg, idx) => (
        <div
          key={idx}
          className={`message ${
            msg.from === "You"
              ? "you"
              : msg.from === "System"
              ? "system"
              : "partner"
          }`}
        >
          <div className="meta">
            <span className="from">{msg.from}</span>
            <span className="time">
              {new Date(msg.timestamp).toLocaleTimeString()}
            </span>
          </div>
          <div className="text">{msg.text}</div>
        </div>
      ))}
    </div>
  );
}
