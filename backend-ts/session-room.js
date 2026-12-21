// Only server-verified account IDs participate in the room name.
function sessionRoom(userId, sessionId) {
  if (typeof userId !== "string" || !userId || typeof sessionId !== "string" ||
      !sessionId.trim() || sessionId.length > 160) return null;
  return "rag:" + JSON.stringify([userId, sessionId]);
}

function bindSessionRooms(socket, userId) {
  const joined = new Set();
  for (const name of ["rag", "agent"]) {
    socket.on("join_" + name + "_session", (id) => {
      const room = sessionRoom(userId, id);
      if (!room || joined.size >= 16 || joined.has(room)) return;
      joined.add(room);
      socket.join(room);
    });
    socket.on("leave_" + name + "_session", (id) => {
      const room = sessionRoom(userId, id);
      if (room && joined.delete(room)) socket.leave(room);
    });
  }
  socket.on("human_reply", (data) => {
    const room = sessionRoom(userId, data?.sessionId);
    if (!room || !joined.has(room) || typeof data.reply !== "string" ||
        !data.reply.trim() || data.reply.length > 8000) return;
    const pending = globalThis.__pendingGuidance?.get(room);
    if (!pending) return;
    globalThis.__pendingGuidance.delete(room);
    pending.resolve({
      sessionId: data.sessionId, thoughtId: pending.request.thoughtId,
      reply: data.reply, timestamp: new Date().toISOString(),
    });
  });
}

module.exports = { sessionRoom, bindSessionRooms };
