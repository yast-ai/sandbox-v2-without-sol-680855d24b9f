import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const machineSize = v.union(v.literal(2), v.literal(4), v.literal(8));
const machineStatus = v.union(v.literal("running"), v.literal("stopped"));

export default defineSchema({
  sandboxes: defineTable({
    owner: v.string(),
    name: v.string(),
    nameKey: v.string(),
    size: machineSize,
    status: machineStatus,
  }).index("by_owner_and_nameKey", ["owner", "nameKey"]),
  users: defineTable({ name: v.optional(v.string()) }),
});
