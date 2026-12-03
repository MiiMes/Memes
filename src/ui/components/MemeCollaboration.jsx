import { useEffect, useRef, useState } from "react";
import { isNewerCollaborationStamp } from "../services/memeCollaboration.js";
import { normalizeMemeSettings } from "../services/memeShare.js";

const MAX_SIGNAL_LENGTH = 100_000;
const MAX_MESSAGE_BYTES = 256_000;
const MAX_TRANSFER_BYTES = 30 * 1024 * 1024;
const TRANSFER_CHUNK_BYTES = 16 * 1024;
const CURSOR_INTERVAL_MS = 50;
const REACTIONS = ["👍", "❤️", "😂", "🔥"];

function waitForIceGathering(peer) {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = globalThis.setTimeout(() => {
      cleanup();
      reject(new Error("ICE gathering timed out. Try again or use a STUN server."));
    }, 30_000);
    const onStateChange = () => {
      if (peer.iceGatheringState === "complete") {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      globalThis.clearTimeout(timeout);
      peer.removeEventListener("icegatheringstatechange", onStateChange);
    };
    peer.addEventListener("icegatheringstatechange", onStateChange);
  });
}

function readSignal(value, expectedType) {
  if (value.length > MAX_SIGNAL_LENGTH) {
    throw new Error("The signaling message is too large.");
  }
  let description;
  try {
    description = JSON.parse(value);
  } catch (cause) {
    throw new Error("Paste the complete signaling message as JSON.", { cause });
  }
  if (
    !description ||
    description.type !== expectedType ||
    typeof description.sdp !== "string"
  ) {
    throw new Error(`The signaling message must contain a ${expectedType}.`);
  }
  return description;
}

function safePeerName(value) {
  return typeof value === "string" ? value.trim().slice(0, 30) || "Collaborator" : "Collaborator";
}

export function MemeCollaboration({
  settings,
  onReceiveSettings,
  onRemoteCursor = () => {},
  registerCursorSender = () => {},
  createDraftFile = null,
  onReceiveFile = () => {},
}) {
  const peerRef = useRef(null);
  const channelRef = useRef(null);
  const settingsRef = useRef(settings);
  const lastSentSettingsRef = useRef("");
  const signalOutputRef = useRef(null);
  const transferInputRef = useRef(null);
  const clockRef = useRef(0);
  const acceptedStampRef = useRef(null);
  const lastCursorSentAtRef = useRef(0);
  const incomingFileRef = useRef(null);
  const transferBusyRef = useRef(false);
  const pendingTransferRef = useRef(null);
  const [mode, setMode] = useState("host");
  const [stunServer, setStunServer] = useState("");
  const [signalInput, setSignalInput] = useState("");
  const [signalOutput, setSignalOutput] = useState("");
  const [connectionState, setConnectionState] = useState("not connected");
  const [feedback, setFeedback] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [displayName, setDisplayName] = useState("Collaborator");
  const [chatText, setChatText] = useState("");
  const [messages, setMessages] = useState([]);
  const [reactionCounts, setReactionCounts] = useState({});
  const [transferStatus, setTransferStatus] = useState("");

  useEffect(() => {
    registerCursorSender(sendCursor);
    return () => registerCursorSender(null);
  }, [registerCursorSender]);

  useEffect(() => {
    settingsRef.current = settings;
    const channel = channelRef.current;
    if (!channel || channel.readyState !== "open") return;
    try {
      broadcastSettings();
    } catch (cause) {
      setFeedback(`Editor settings could not be sent. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }, [settings]);

  useEffect(() => () => {
    channelRef.current?.close();
    peerRef.current?.close();
  }, []);

  function sendMessage(message) {
    const channel = channelRef.current;
    if (!channel || channel.readyState !== "open") {
      throw new Error("Connect to a collaborator before sending.");
    }
    const serialized = JSON.stringify(message);
    if (new TextEncoder().encode(serialized).byteLength > MAX_MESSAGE_BYTES) {
      throw new Error("This collaboration message is too large.");
    }
    channel.send(serialized);
  }

  function broadcastSettings() {
    const serializedSettings = JSON.stringify(settingsRef.current);
    if (serializedSettings === lastSentSettingsRef.current) return;
    const stamp = {
      clock: Math.max(clockRef.current, acceptedStampRef.current?.clock ?? 0) + 1,
      actor: peerIdRef.current,
    };
    sendMessage({ type: "settings", stamp, settings: settingsRef.current });
    clockRef.current = stamp.clock;
    acceptedStampRef.current = stamp;
    lastSentSettingsRef.current = serializedSettings;
  }

  const peerIdRef = useRef(
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const displayNameRef = useRef(displayName);
  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);

  function addChatMessage(message) {
    setMessages((current) => [...current, message].slice(-50));
  }

  function handleBinaryChunk(data) {
    const file = incomingFileRef.current;
    if (!file || !(data instanceof ArrayBuffer)) {
      setFeedback("Ignored unexpected binary data from the peer.");
      return;
    }
    if (data.byteLength < 1 || data.byteLength > TRANSFER_CHUNK_BYTES) {
      incomingFileRef.current = null;
      setTransferStatus("");
      setFeedback("An incoming file chunk had an invalid size and was discarded.");
      return;
    }
    if (file.received + data.byteLength > file.size) {
      incomingFileRef.current = null;
      setTransferStatus("");
      setFeedback("The incoming file exceeded its declared size and was discarded.");
      return;
    }
    file.chunks.push(data);
    file.received += data.byteLength;
    setTransferStatus(`Receiving ${file.name} · ${Math.round((file.received / file.size) * 100)}%`);
  }

  function attachChannel(peer, channel) {
    channelRef.current = channel;
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = 64 * 1024;
    channel.addEventListener("open", () => {
      setConnectionState("connected");
      setFeedback("Connected. Settings sync directly; chat and file transfers use WebRTC-encrypted data channels.");
      lastSentSettingsRef.current = "";
      try {
        broadcastSettings();
      } catch (cause) {
        setFeedback(`Initial editor settings could not be sent. ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    });
    channel.addEventListener("close", () => {
      setConnectionState(peer.connectionState);
      incomingFileRef.current = null;
      setTransferStatus("");
      onRemoteCursor(null);
      if (pendingTransferRef.current) {
        globalThis.clearTimeout(pendingTransferRef.current.timeout);
        pendingTransferRef.current.reject(new Error("The collaboration connection closed before file transfer."));
        pendingTransferRef.current = null;
      }
    });
    channel.addEventListener("error", () => {
      setFeedback("The peer data channel reported an error.");
    });
    channel.addEventListener("message", (event) => {
      if (event.data instanceof ArrayBuffer) {
        handleBinaryChunk(event.data);
        return;
      }
      if (typeof event.data !== "string" || event.data.length > MAX_MESSAGE_BYTES) {
        setFeedback("Ignored an invalid or oversized collaboration message.");
        return;
      }
      try {
        const message = JSON.parse(event.data);
        if (message?.type === "settings") {
          const stamp = message.stamp ?? {
            clock: (acceptedStampRef.current?.clock ?? 0) + 1,
            actor: "legacy-peer",
          };
          if (!isNewerCollaborationStamp(stamp, acceptedStampRef.current)) return;
          const normalized = normalizeMemeSettings(message.settings);
          acceptedStampRef.current = stamp;
          clockRef.current = Math.max(clockRef.current, stamp.clock);
          settingsRef.current = normalized;
          lastSentSettingsRef.current = JSON.stringify(normalized);
          onReceiveSettings(normalized);
          setFeedback("Received a synchronized canvas update.");
          return;
        }
        if (message?.type === "cursor") {
          if (
            !Number.isFinite(message.x) ||
            !Number.isFinite(message.y) ||
            message.x < 0 ||
            message.x > 1 ||
            message.y < 0 ||
            message.y > 1
          ) throw new Error("The peer cursor position is invalid.");
          onRemoteCursor({ x: message.x, y: message.y, name: safePeerName(message.name) });
          return;
        }
        if (message?.type === "cursor-leave") {
          onRemoteCursor(null);
          return;
        }
        if (message?.type === "chat") {
          if (typeof message.text !== "string" || !message.text.trim() || message.text.length > 500) {
            throw new Error("The peer chat message is invalid.");
          }
          addChatMessage({
            id: `${Date.now()}-${Math.random()}`,
            name: safePeerName(message.name),
            text: message.text.trim(),
            mine: false,
          });
          return;
        }
        if (message?.type === "reaction") {
          if (!REACTIONS.includes(message.emoji)) throw new Error("The peer reaction is unsupported.");
          setReactionCounts((current) => ({
            ...current,
            [message.emoji]: Math.min(999, (current[message.emoji] ?? 0) + 1),
          }));
          return;
        }
        if (message?.type === "file-response") {
          const pending = pendingTransferRef.current;
          if (pending && message.id === pending.id) {
            globalThis.clearTimeout(pending.timeout);
            pendingTransferRef.current = null;
            if (message.accepted === true) pending.resolve();
            else pending.reject(new Error("The collaborator cannot receive a file right now."));
          }
          return;
        }
        if (message?.type === "file-start") {
          if (
            typeof message.id !== "string" ||
            typeof message.name !== "string" ||
            typeof message.mimeType !== "string" ||
            !Number.isSafeInteger(message.size) ||
            message.size < 1 ||
            message.size > MAX_TRANSFER_BYTES
          ) throw new Error("The incoming file is invalid or larger than 30 MB.");
          if (incomingFileRef.current || transferBusyRef.current) {
            sendMessage({ type: "file-response", id: message.id, accepted: false });
            return;
          }
          incomingFileRef.current = {
            id: message.id,
            name: message.name.slice(0, 160),
            mimeType: message.mimeType.slice(0, 120),
            size: message.size,
            chunks: [],
            received: 0,
          };
          sendMessage({ type: "file-response", id: message.id, accepted: true });
          setTransferStatus(`Receiving ${message.name} · 0%`);
          return;
        }
        if (message?.type === "file-end") {
          const file = incomingFileRef.current;
          if (!file || message.id !== file.id || file.received !== file.size) {
            incomingFileRef.current = null;
            throw new Error("The received file is incomplete and was discarded.");
          }
          const received = new File(file.chunks, file.name, { type: file.mimeType });
          incomingFileRef.current = null;
          setTransferStatus(`Received ${file.name}.`);
          onReceiveFile(received);
          return;
        }
        throw new Error("Unknown collaboration message.");
      } catch (cause) {
        setFeedback(`Incoming collaboration data was rejected. ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    });
  }

  function makePeer() {
    if (typeof globalThis.RTCPeerConnection !== "function") {
      throw new Error("WebRTC data channels are not supported in this browser.");
    }
    const urls = stunServer.trim();
    const peer = new globalThis.RTCPeerConnection({
      iceServers: urls ? [{ urls }] : [],
    });
    peer.addEventListener("connectionstatechange", () => {
      setConnectionState(peer.connectionState);
    });
    peer.addEventListener("datachannel", (event) => attachChannel(peer, event.channel));
    peerRef.current = peer;
    return peer;
  }

  async function createInvitation() {
    setIsWorking(true);
    setFeedback("Creating a direct connection offer…");
    try {
      channelRef.current?.close();
      peerRef.current?.close();
      const peer = makePeer();
      attachChannel(peer, peer.createDataChannel("miimes-editor"));
      await peer.setLocalDescription(await peer.createOffer());
      await waitForIceGathering(peer);
      setSignalOutput(JSON.stringify(peer.localDescription));
      setConnectionState("waiting for answer");
      setFeedback("Copy this offer to your collaborator. Paste their answer below to connect.");
    } catch (cause) {
      setFeedback(`Room offer could not be created. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsWorking(false);
    }
  }

  async function joinInvitation() {
    setIsWorking(true);
    setFeedback("Connecting to the invitation…");
    try {
      channelRef.current?.close();
      peerRef.current?.close();
      const peer = makePeer();
      await peer.setRemoteDescription(readSignal(signalInput, "offer"));
      await peer.setLocalDescription(await peer.createAnswer());
      await waitForIceGathering(peer);
      setSignalOutput(JSON.stringify(peer.localDescription));
      setConnectionState("answer ready");
      setFeedback("Copy this answer back to the room creator. The connection starts when they apply it.");
    } catch (cause) {
      setFeedback(`Invitation could not be joined. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsWorking(false);
    }
  }

  async function applyAnswer() {
    setIsWorking(true);
    setFeedback("Applying the room answer…");
    try {
      if (!peerRef.current || peerRef.current.signalingState !== "have-local-offer") {
        throw new Error("Create a room offer before applying its answer.");
      }
      await peerRef.current.setRemoteDescription(readSignal(signalInput, "answer"));
      setFeedback("Answer applied. Waiting for the direct data channel to connect…");
    } catch (cause) {
      setFeedback(`Room answer could not be applied. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsWorking(false);
    }
  }

  async function copySignal() {
    if (!signalOutput) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard text access is unavailable.");
      await navigator.clipboard.writeText(signalOutput);
      setFeedback("Signaling message copied.");
    } catch (cause) {
      signalOutputRef.current?.select();
      setFeedback(`Copy failed; select and copy the message manually. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function sendChat(event) {
    event.preventDefault();
    const text = chatText.trim();
    if (!text) return;
    try {
      sendMessage({ type: "chat", name: safePeerName(displayName), text: text.slice(0, 500) });
      addChatMessage({
        id: `${Date.now()}-${Math.random()}`,
        name: safePeerName(displayName),
        text: text.slice(0, 500),
        mine: true,
      });
      setChatText("");
    } catch (cause) {
      setFeedback(`Chat message could not be sent. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function sendReaction(emoji) {
    try {
      sendMessage({ type: "reaction", emoji });
      setReactionCounts((current) => ({
        ...current,
        [emoji]: Math.min(999, (current[emoji] ?? 0) + 1),
      }));
    } catch (cause) {
      setFeedback(`Reaction could not be sent. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function waitForBuffer(channel) {
    if (channel.bufferedAmount <= 128 * 1024) return;
    await new Promise((resolve, reject) => {
      const cleanup = () => {
        globalThis.clearTimeout(timeout);
        channel.removeEventListener("bufferedamountlow", onLow);
        channel.removeEventListener("close", onClose);
      };
      const timeout = globalThis.setTimeout(() => {
        cleanup();
        reject(new Error("File transfer stalled while waiting for the peer."));
      }, 30_000);
      const onLow = () => {
        cleanup();
        resolve();
      };
      const onClose = () => {
        cleanup();
        reject(new Error("The collaboration connection closed during file transfer."));
      };
      channel.addEventListener("bufferedamountlow", onLow, { once: true });
      channel.addEventListener("close", onClose, { once: true });
      if (channel.bufferedAmount <= channel.bufferedAmountLowThreshold) onLow();
    });
  }

  async function sendFile(file) {
    if (transferBusyRef.current || incomingFileRef.current) {
      setTransferStatus("A file transfer is already in progress.");
      return;
    }
    if (!(file instanceof Blob) || file.size < 1 || file.size > MAX_TRANSFER_BYTES) {
      setTransferStatus("Choose a non-empty draft or media file under 30 MB.");
      return;
    }
    const channel = channelRef.current;
    if (!channel || channel.readyState !== "open") {
      setTransferStatus("Connect to a collaborator before sending a file.");
      return;
    }
    transferBusyRef.current = true;
    setTransferStatus(`Preparing ${file.name || "file"}…`);
    try {
      const transferId = globalThis.crypto?.randomUUID?.() ??
        `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      await new Promise((resolve, reject) => {
        const timeout = globalThis.setTimeout(() => {
        pendingTransferRef.current = null;
        reject(new Error("Timed out waiting for the collaborator to accept the file."));
        }, 15_000);
        pendingTransferRef.current = { id: transferId, resolve, reject, timeout };
        sendMessage({
        type: "file-start",
        id: transferId,
        name: (file.name || "meme-file").slice(0, 160),
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        });
      });
      const bytes = new Uint8Array(await file.arrayBuffer());
      for (let offset = 0; offset < bytes.length; offset += TRANSFER_CHUNK_BYTES) {
        await waitForBuffer(channel);
        if (channel.readyState !== "open") throw new Error("The collaboration connection closed during transfer.");
        channel.send(bytes.slice(offset, offset + TRANSFER_CHUNK_BYTES));
        setTransferStatus(`Sending ${file.name || "file"} · ${Math.round(((offset + TRANSFER_CHUNK_BYTES) / file.size) * 100)}%`);
      }
      sendMessage({ type: "file-end", id: transferId });
      setTransferStatus(`Sent ${file.name || "file"}.`);
    } catch (cause) {
      setTransferStatus(`File transfer failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      if (pendingTransferRef.current) {
        globalThis.clearTimeout(pendingTransferRef.current.timeout);
        pendingTransferRef.current = null;
      }
      transferBusyRef.current = false;
    }
  }

  async function sendCurrentDraft() {
    try {
      if (!createDraftFile) throw new Error("Current draft export is unavailable.");
      await sendFile(await createDraftFile());
    } catch (cause) {
      setTransferStatus(`Draft could not be prepared. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function sendCursor(position) {
    const channel = channelRef.current;
    if (!channel || channel.readyState !== "open") return;
    const now = Date.now();
    if (position && now - lastCursorSentAtRef.current < CURSOR_INTERVAL_MS) return;
    lastCursorSentAtRef.current = now;
    try {
      if (position) {
        sendMessage({
          type: "cursor",
          x: Math.max(0, Math.min(1, position.x)),
          y: Math.max(0, Math.min(1, position.y)),
          name: safePeerName(displayNameRef.current),
        });
      } else {
        sendMessage({ type: "cursor-leave" });
      }
    } catch (cause) {
      setFeedback(`Cursor update could not be sent. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function closeRoom() {
    channelRef.current?.close();
    peerRef.current?.close();
    channelRef.current = null;
    peerRef.current = null;
    lastSentSettingsRef.current = "";
    acceptedStampRef.current = null;
    clockRef.current = 0;
    incomingFileRef.current = null;
    if (pendingTransferRef.current) {
      globalThis.clearTimeout(pendingTransferRef.current.timeout);
      pendingTransferRef.current.reject(new Error("The collaboration room was closed."));
      pendingTransferRef.current = null;
    }
    setSignalOutput("");
    setConnectionState("not connected");
    setMessages([]);
    setReactionCounts({});
    setTransferStatus("");
    onRemoteCursor(null);
    setFeedback("Collaboration room closed.");
  }

  function changeMode(nextMode) {
    if (nextMode === mode) return;
    closeRoom();
    setSignalInput("");
    setSignalOutput("");
    setConnectionState("not connected");
    setFeedback("");
    setMode(nextMode);
  }

  return (
    <details className="meme-collaboration">
      <summary>Collaborate live</summary>
      <p>
        Exchange an offer and answer manually; editor settings, cursor, chat,
        reactions, and files then sync peer-to-peer. Data channels are encrypted
        by WebRTC. Both people must open the same media first.
      </p>
      <label className="meme-editor-field">
        <span>Display name</span>
        <input value={displayName} maxLength={30} onChange={(event) => setDisplayName(event.target.value)} />
      </label>
      <label className="meme-editor-field">
        <span>Optional STUN server for connecting across networks</span>
        <input
          value={stunServer}
          maxLength={300}
          onChange={(event) => setStunServer(event.target.value)}
          placeholder="stun:stun.l.google.com:19302"
          inputMode="url"
        />
      </label>
      <p className="meme-collaboration-note">
        Without STUN, direct connections may only work on compatible networks. A STUN
        server can see network addresses in the connection handshake; it does not receive
        meme media or editor settings.
      </p>
      <div className="meme-collaboration-mode" role="group" aria-label="Collaboration role">
        <button type="button" aria-pressed={mode === "host"} onClick={() => changeMode("host")}>
          Create room
        </button>
        <button type="button" aria-pressed={mode === "guest"} onClick={() => changeMode("guest")}>
          Join room
        </button>
      </div>
      {mode === "host" ? (
        <button type="button" onClick={createInvitation} disabled={isWorking}>
          {isWorking ? "Preparing…" : "Create offer"}
        </button>
      ) : (
        <button type="button" onClick={joinInvitation} disabled={isWorking || !signalInput.trim()}>
          {isWorking ? "Preparing…" : "Create answer"}
        </button>
      )}
      {signalOutput && (
        <label className="meme-editor-field">
          <span>{mode === "host" ? "Room offer" : "Room answer"} · copy to your collaborator</span>
          <textarea
            ref={signalOutputRef}
            readOnly
            value={signalOutput}
            rows={4}
            onFocus={(event) => event.target.select()}
          />
          <button type="button" onClick={copySignal}>Copy signaling message</button>
        </label>
      )}
      <label className="meme-editor-field">
        <span>
          {mode === "host" ? "Paste your collaborator’s answer" : "Paste the room creator’s offer"}
        </span>
        <textarea
          value={signalInput}
          maxLength={MAX_SIGNAL_LENGTH}
          rows={4}
          onChange={(event) => setSignalInput(event.target.value)}
          placeholder="Paste the complete JSON signaling message"
        />
      </label>
      {mode === "host" ? (
        <button
          type="button"
          onClick={applyAnswer}
          disabled={isWorking || !signalInput.trim()}
        >
          Apply answer
        </button>
      ) : (
        <p className="meme-collaboration-note">After creating an answer, send it back to the room creator.</p>
      )}
      {connectionState === "connected" && (
        <section className="meme-collaboration-live" aria-label="Live collaboration tools">
          <form onSubmit={sendChat}>
            <label className="meme-editor-field">
              <span>Encrypted room chat</span>
              <div className="meme-collaboration-chat">
                {messages.map((message) => (
                  <p key={message.id} className={message.mine ? "mine" : ""}>
                    <strong>{message.name}:</strong> {message.text}
                  </p>
                ))}
              </div>
              <input
                value={chatText}
                maxLength={500}
                onChange={(event) => setChatText(event.target.value)}
                placeholder="Message your collaborator"
              />
            </label>
            <button type="submit" disabled={!chatText.trim()}>Send message</button>
          </form>
          <div className="meme-collaboration-reactions" aria-label="Live reactions">
            {REACTIONS.map((emoji) => (
              <button key={emoji} type="button" onClick={() => sendReaction(emoji)}>
                {emoji} {reactionCounts[emoji] ?? 0}
              </button>
            ))}
          </div>
          <div className="meme-collaboration-transfer">
            {createDraftFile && (
              <button type="button" onClick={sendCurrentDraft} disabled={Boolean(transferStatus.startsWith("Sending"))}>
                Send current draft
              </button>
            )}
            <button type="button" onClick={() => transferInputRef.current?.click()}>
              Send draft or media file
            </button>
            <input
              ref={transferInputRef}
              type="file"
              accept=".meme,image/*,video/*"
              hidden
              onChange={(event) => {
                if (event.target.files?.[0]) void sendFile(event.target.files[0]);
                event.target.value = "";
              }}
            />
            {transferStatus && <p role="status">{transferStatus}</p>}
          </div>
        </section>
      )}
      <p className="meme-collaboration-status" role="status">
        Connection: {connectionState}
        {feedback && ` · ${feedback}`}
      </p>
      {connectionState !== "not connected" && (
        <button type="button" className="meme-editor-secondary" onClick={closeRoom}>
          Close room
        </button>
      )}
    </details>
  );
}
