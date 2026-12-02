import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

import { machineSize } from "./schema";
const limit = 50;

export const list = internalQuery({
  args: { owner: v.string() },
  handler: async ({ db }, { owner }) => {
    const rows = await db.query("sandboxes")
      .withIndex("by_owner_and_nameKey", q => q.eq("owner", owner)).take(limit);
    return rows.map(({ _id, name, size, status }) => ({ id: _id, name, size, status }));
  },
});

export const change = internalMutation({
  args: {
    owner: v.string(),
    operation: v.union(v.literal("create"), v.literal("edit"), v.literal("start"), v.literal("stop"), v.literal("delete")),
    id: v.optional(v.string()),
    name: v.optional(v.string()),
    size: v.optional(machineSize),
  },
  handler: async ({ db }, { owner, operation, id, name, size }) => {
    const key = operation !== "create" && id ? db.normalizeId("sandboxes", id) : null;
    const row = key ? await db.get("sandboxes", key) : null;
    if (operation !== "create" && row?.owner !== owner) return { error: "missing" };

    if (operation === "create" || operation === "edit") {
      const label = name?.trim();
      if (!label || !/^[a-zA-Z0-9][a-zA-Z0-9 -]{0,39}$/.test(label) || !size) return { error: "invalid" };
      const nameKey = label.toLowerCase();
      const duplicate = await db.query("sandboxes")
        .withIndex("by_owner_and_nameKey", q => q.eq("owner", owner).eq("nameKey", nameKey)).unique();
      if (duplicate && duplicate._id !== row?._id) return { error: "duplicate" };
      if (row) {
        await db.patch("sandboxes", row._id, { name: label, nameKey, size });
      } else {
        const existing = await db.query("sandboxes").withIndex("by_owner_and_nameKey", q => q.eq("owner", owner)).take(limit);
        if (existing.length === limit) return { error: "limit" };
        await db.insert("sandboxes", { owner, name: label, nameKey, size, status: "running" });
      }
    } else if (row) {
      if (operation === "delete") await db.delete("sandboxes", row._id);
      else await db.patch("sandboxes", row._id, { status: operation === "start" ? "running" : "stopped" });
    }
    return { error: "" };
  },
});
