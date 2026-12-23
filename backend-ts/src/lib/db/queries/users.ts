/**
 * User Queries - Drizzle ORM
 * 
 * All user-related database operations.
 */

import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

// =============================================================================
// User CRUD
// =============================================================================

export async function updateUserRole(id: string, role: string) {
    await db.update(users)
        .set({ role, updatedAt: new Date().toISOString() })
        .where(eq(users.id, id));
}
