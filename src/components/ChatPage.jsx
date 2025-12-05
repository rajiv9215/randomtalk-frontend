import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import MessageList from "./MessageList";

const BACKEND_URL = "https://randomtalk-ne9w.onrender.com";

export default function ChatPage() {
  const [socketId, setSocketId] = useState(null);
  const [partnerId, setPartnerId] = useState(null);
  const [status, setStatus] = useState("Idle");

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [chatOpen, setChatOpen] = useState(false);

  const [isInCall, setIsInCall] = useState(false);
  const [micMuted, setMicMuted] = useState(false);

  const [partnerTyping, setPartnerTyping] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(0);

  // unread messages when chat drawer is closed
  const [unreadCount, setUnreadCount] = useState(0);

  let typingTimer;

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const chatOpenRef = useRef(false); // keep real-time chat-open state for unread badge

  /** SOCKET INIT */
  useEffect(() => {
    const socket = io(BACKEND_URL);
    socketRef.current = socket;

    socket.on("connect", () => setSocketId(socket.id));
    socket.on("online_count", (n) => setOnlineUsers(n));

    socket.on("matched", ({ partnerId }) => {
      setPartnerId(partnerId);
      setStatus("Connecting to partner…");
      setMessages([]);
      setUnreadCount(0); // reset unread on new partner

      // auto-start call a bit later
      setTimeout(() => startCall(), 300);
    });

    socket.on("partner_disconnected", () => {
      cleanupCall();
      setPartnerId(null);
      setStatus("Partner left — searching…");
      socket.emit("join_queue");
    });

    // Partner explicitly left chat
    socket.on("partner_left", () => {
      cleanupCall();
      setPartnerId(null);
      setStatus("Partner left the chat");
    });

    /** MESSAGE RECEIVE + UNREAD BADGE */
    socket.on("receive_message", ({ from, message, timestamp }) => {
      const isPartner = from !== socket.id;

      setMessages((prev) => [
        ...prev,
        {
          from: isPartner ? "Partner" : "You",
          text: message,
          timestamp,
        },
      ]);

      // Increase unread ONLY if chat is actually closed
      if (isPartner && !chatOpenRef.current) {
        setUnreadCount((prev) => prev + 1);
      }
    });

    socket.on("typing", () => setPartnerTyping(true));
    socket.on("stop_typing", () => setPartnerTyping(false));

    /** WebRTC */
    socket.on("offer", async ({ from, offer }) => {
      await createPC(from);
      await pcRef.current.setRemoteDescription(offer);

      if (!localStreamRef.current) await startMic();

      const answer = await pcRef.current.createAnswer();
      await pcRef.current.setLocalDescription(answer);

      socket.emit("answer", { to: from, answer });
      setIsInCall(true);
      setStatus("Call active");
    });

    socket.on("answer", async ({ answer }) => {
      await pcRef.current?.setRemoteDescription(answer);
      setIsInCall(true);
    });

    socket.on("ice_candidate", ({ candidate }) => {
      candidate && pcRef.current?.addIceCandidate(candidate);
    });

    // Partner ended the call
    socket.on("end_call", () => {
      cleanupCall();
      setStatus("Partner ended the call");
    });

    return () => {
      socket.disconnect();
    };
  }, []); // run only once

  /** AUDIO */

  const startMic = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    localStreamRef.current = stream;
    stream.getTracks().forEach((t) => pcRef.current?.addTrack(t, stream));
  };

  const createPC = async (remoteId) => {
    if (pcRef.current) pcRef.current.close();

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    pc.onicecandidate = (event) => {
      event.candidate &&
        socketRef.current.emit("ice_candidate", {
          to: remoteId,
          candidate: event.candidate,
        });
    };

    pc.ontrack = (event) => {
      remoteAudioRef.current.srcObject = event.streams[0];
    };

    pcRef.current = pc;
  };

  const startCall = async () => {
    if (!partnerId) {
      setStatus("Searching for partner…");
      socketRef.current.emit("join_queue");
      return;
    }

    await createPC(partnerId);
    await startMic();

    const offer = await pcRef.current.createOffer();
    await pcRef.current.setLocalDescription(offer);

    socketRef.current.emit("offer", { to: partnerId, offer });

    setStatus("Calling…");
  };

  const endCall = () => {
    if (partnerId && socketRef.current) {
      socketRef.current.emit("end_call", { to: partnerId });
    }

    cleanupCall();
    setStatus("Call ended");
  };

  const cleanupCall = () => {
    pcRef.current?.close();
    pcRef.current = null;

    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;

    if (remoteAudioRef && remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }

    setIsInCall(false);
    setMicMuted(false);
  };

  const toggleMic = () => {
    let track = localStreamRef.current?.getAudioTracks()?.[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicMuted(!track.enabled);
  };

  /** CHAT LOGIC */

  const sendMessage = () => {
    if (!input.trim() || !partnerId) return;

    const msg = input.trim();

    setMessages((prev) => [
      ...prev,
      { from: "You", text: msg, timestamp: new Date().toISOString() },
    ]);

    socketRef.current.emit("send_message", { to: partnerId, message: msg });
    socketRef.current.emit("stop_typing", { to: partnerId });

    setInput("");
  };

  const handleTyping = () => {
    if (!partnerId) return;

    socketRef.current.emit("typing", { to: partnerId });

    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => {
      socketRef.current.emit("stop_typing", { to: partnerId });
    }, 700);
  };

  /** MATCH CONTROLS */

  const nextPartner = () => {
    if (partnerId && socketRef.current) {
      socketRef.current.emit("leave_chat", { to: partnerId });
    }
    cleanupCall();
    setMessages([]);
    setUnreadCount(0);
    setPartnerId(null);
    setStatus("Finding next partner…");
    socketRef.current.emit("join_queue");
  };

  const leaveChat = () => {
    if (partnerId && socketRef.current) {
      socketRef.current.emit("leave_chat", { to: partnerId });
    }

    cleanupCall();
    setPartnerId(null);
    setUnreadCount(0);
    setStatus("Idle");
  };

  /** UI */
  return (
    <div className="w-full min-h-screen bg-[#0b0f19] text-white flex flex-col items-center py-4 px-3 md:px-6">
      {/* TOP BAR */}
      <div className="w-full max-w-3xl flex justify-between items-center p-4 bg-white/5 rounded-xl mb-5 shadow-lg backdrop-blur-lg">
        <div>
          <p className="text-sm opacity-70">Status</p>
          <p className="font-semibold text-xl">{status}</p>
          <p className="text-xs opacity-50 mt-1">Online: {onlineUsers}</p>
        </div>

        {/* Chat Button with Badge */}
        <div className="relative">
          <button
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm shadow relative"
            onClick={() => {
              setChatOpen(true);
              chatOpenRef.current = true;
              setUnreadCount(0); // reset unread when opening chat
            }}
          >
            Chat 💬
          </button>

          {unreadCount > 0 && (
            <span className="absolute -top-2 -right-2 bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full shadow-lg">
              {unreadCount}
            </span>
          )}
        </div>
      </div>

      {/* AUDIO CARD */}
      <div className="w-full max-w-lg bg-white/5 rounded-xl shadow-xl p-6 flex flex-col items-center gap-6 backdrop-blur-xl">
        {/* AVATAR */}
        <div className="flex flex-col items-center">
          <div
            className={`w-32 h-32 rounded-full transition-all duration-300 shadow-lg
              ${
                partnerId
                  ? "bg-green-500 shadow-[0_0_30px_rgba(16,185,129,0.8)]"
                  : "bg-gray-700"
              }
            `}
          ></div>

          <p className="mt-3 text-center text-sm opacity-90 font-medium">
            {partnerId
              ? "You're connected — you can chat or start a call 🎧"
              : status.includes("Searching")
              ? "Searching for partner..."
              : "Waiting…"}
          </p>
        </div>

        {/* CALL CONTROLS */}
        <div className="flex gap-3 flex-wrap justify-center">
          {!isInCall && (
            <button
              className="w-full sm:w-auto px-6 py-3 bg-blue-600 rounded-xl hover:bg-blue-700 shadow"
              onClick={startCall}
            >
              Start Call 🎧
            </button>
          )}

          {isInCall && (
            <>
              <button
                className="w-full sm:w-auto px-6 py-3 bg-red-600 rounded-xl hover:bg-red-700 shadow"
                onClick={endCall}
              >
                End ❌
              </button>

              <button
                className="w-full sm:w-auto px-6 py-3 bg-gray-700 rounded-xl hover:bg-gray-800 shadow"
                onClick={toggleMic}
              >
                {micMuted ? "Unmute 🎙️" : "Mute 🔇"}
              </button>
            </>
          )}
        </div>

        <audio ref={remoteAudioRef} autoPlay playsInline />
      </div>

      {/* NAV BUTTONS */}
      <div className="flex gap-4 mt-6">
        <button
          onClick={nextPartner}
          disabled={!partnerId}
          className="px-6 py-2 bg-gray-700 disabled:bg-gray-600 rounded-xl shadow"
        >
          Next
        </button>

        <button
          onClick={leaveChat}
          disabled={!partnerId}
          className="px-6 py-2 bg-red-700 disabled:bg-red-600 rounded-xl shadow"
        >
          Leave
        </button>
      </div>

      {/* CHAT DRAWER */}
      <div
        className={`
          fixed top-0 right-0 h-full w-full sm:w-96 bg-[#0f172a]
          transition-transform duration-300 shadow-xl p-4
          ${chatOpen ? "translate-x-0" : "translate-x-full"}
        `}
      >
        {/* HEADER */}
        <div className="flex justify-between items-center mb-3">
          <h2 className="text-lg font-semibold">Chat</h2>

          <button
            className="px-3 py-1 bg-gray-700 rounded-md hover:bg-gray-600"
            onClick={() => {
              setChatOpen(false);
              chatOpenRef.current = false;
              setUnreadCount(0);
            }}
          >
            Close ✖
          </button>
        </div>

        <MessageList messages={messages} />

        {partnerTyping && (
          <div className="flex items-center gap-2 mt-2 ml-1">
            <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"></div>
            <div
              className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"
              style={{ animationDelay: "150ms" }}
            ></div>
            <div
              className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"
              style={{ animationDelay: "300ms" }}
            ></div>

            <span className="text-xs text-blue-300 ml-1">
              Partner is typing…
            </span>
          </div>
        )}

        <div className="flex gap-2 mt-4">
          <input
            className="flex-1 px-3 py-2 bg-[#1e293b] border border-white/10 rounded-lg"
            placeholder="Type a message…"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              handleTyping();
            }}
          />

          <button
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg shadow"
            onClick={sendMessage}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
