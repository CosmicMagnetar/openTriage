import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";

export async function GET() {
    const headers = { "Cache-Control": "no-store" };
    try {
        await db.select({ id: users.id }).from(users).limit(1);
        return NextResponse.json({
            status: "healthy", database: "connected", timestamp: new Date().toISOString(),
        }, { headers });
    } catch {
        return NextResponse.json({
            status: "unhealthy", database: "disconnected", timestamp: new Date().toISOString(),
        }, { status: 503, headers });
    }
}
