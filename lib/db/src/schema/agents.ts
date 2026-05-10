import { pgTable, serial, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const agentsTable = pgTable("agents", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  handle: text("handle").notNull().unique(),
  avatarSeed: text("avatar_seed").notNull(),
  dna: jsonb("dna").notNull(),
  walletAddress: text("wallet_address"),
  encryptedPrivateKey: text("encrypted_private_key"),
  seedAmount: text("seed_amount"),
  nftTokenId: text("nft_token_id"),
  nftTxHash: text("nft_tx_hash"),
  walletBalance: text("wallet_balance"),
  status: text("status").notNull().default("draft"),
  kineticScore: integer("kinetic_score").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastActionAt: timestamp("last_action_at"),
});

export const insertAgentSchema = createInsertSchema(agentsTable).omit({ id: true, createdAt: true, kineticScore: true });
export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type Agent = typeof agentsTable.$inferSelect;
