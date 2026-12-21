import { EventEmitter } from "node:events";
import { bindSessionRooms, sessionRoom } from "../../../session-room";
import { emitStageUpdate } from "@/lib/socket";

function client(id: string) {
    const socket = Object.assign(new EventEmitter(), { join: jest.fn(), leave: jest.fn() });
    bindSessionRooms(socket, id);
    return socket;
}

afterEach(() => {
    globalThis.__socketIO = undefined;
    Reflect.deleteProperty(globalThis, "__pendingGuidance");
});

test("identical session names stay separate across accounts for updates and replies", () => {
    const a = client("alice");
    const b = client("bob");
    a.emit("join_agent_session", "work");
    b.emit("join_rag_session", "work");
    const room = sessionRoom("alice", "work");
    expect(a.join).toHaveBeenCalledWith(room);
    expect(b.join).not.toHaveBeenCalledWith(room);
    const to = jest.fn(() => ({ emit: jest.fn() }));
    globalThis.__socketIO = { to } as never;
    emitStageUpdate("alice", "work", { stage: 1, label: "Reading" });
    expect(to).toHaveBeenCalledWith(room);
    const resolve = jest.fn();
    const pending = new Map([[room, { request: { thoughtId: 3 }, resolve }]]);
    Reflect.set(globalThis, "__pendingGuidance", pending);
    b.emit("human_reply", { sessionId: "work", reply: "other" });
    expect(resolve).not.toHaveBeenCalled();
    a.emit("human_reply", { sessionId: "work", reply: "owner" });
    expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ reply: "owner", thoughtId: 3 }));
    expect(pending.size).toBe(0);
});

test("missing identities, malformed rooms and oversized subscriptions are ignored", () => {
    const guest = client("");
    guest.emit("join_agent_session", "work");
    expect(guest.join).not.toHaveBeenCalled();
    const socket = client("alice");
    socket.emit("join_rag_session", {});
    socket.emit("join_agent_session", "x".repeat(161));
    expect(socket.join).not.toHaveBeenCalled();
    for (let i = 0; i < 20; i++) socket.emit("join_rag_session", String(i));
    expect(socket.join).toHaveBeenCalledTimes(16);
    socket.emit("leave_rag_session", "1");
    socket.emit("join_agent_session", "new");
    expect(socket.join).toHaveBeenCalledTimes(17);
});
