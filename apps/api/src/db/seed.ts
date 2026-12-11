// Demo data: `pnpm db:seed`. Users alice@demo.dev / bob@demo.dev / carol@demo.dev, password "password123".
// Goes through the real engine so seeded trades follow the same rules as real ones.
import type { ItemInput } from "@tradecards/shared";
import { config } from "../config";
import { hashPassword } from "../modules/auth/password";
import { createItem } from "../modules/items/service";
import { addEntry, askForMore, postMessage, proposeTrade } from "../modules/trades/engine";
import { createDb } from "./client";
import { userContacts, users } from "./schema";

const { db, client } = createDb(config.databaseUrl);

async function user(name: string, bio: string) {
  const [u] = await db
    .insert(users)
    .values({ email: `${name.toLowerCase()}@demo.dev`, displayName: name, bio, passwordHash: await hashPassword("password123") })
    .onConflictDoNothing()
    .returning();
  if (!u) throw new Error(`${name} already exists — seed only runs on an empty database`);
  return u;
}

const item = (ownerId: string, input: Partial<ItemInput> & { name: string }) =>
  createItem(db, ownerId, {
    description: "",
    category: "cards",
    condition: "GOOD",
    visibility: "PUBLIC",
    imageUrls: [],
    ...input,
  });

const alice = await user("Alice", "Collector of rare dragons and retro handhelds.");
const bob = await user("Bob", "Mostly here for board games. Happy to add cash to balance a deal.");
const carol = await user("Carol", "Art prints and digital game keys.");
await db.insert(userContacts).values([
  { userId: alice.id, kind: "EMAIL", value: "alice@example.com" },
  { userId: bob.id, kind: "HANDLE", label: "Telegram", value: "@bob_trades" },
]);

const a1 = await item(alice.id, { name: "Crimson Dragon (holo)", rarity: "LEGENDARY", condition: "LIKE_NEW", description: "First print, kept in a sleeve." });
await item(alice.id, { name: "Forest Sprite", rarity: "UNCOMMON" });
const a3 = await item(alice.id, { name: "Pocket Console (1998)", category: "electronics", condition: "FAIR", rarity: "RARE" });
await item(alice.id, { name: "Spare dice set", category: "games", visibility: "PRIVATE" });
const b1 = await item(bob.id, { name: "Castle Siege (board game)", category: "games", condition: "LIKE_NEW", rarity: "EPIC" });
await item(bob.id, { name: "Storm Golem", rarity: "RARE", condition: "NEW" });
await item(bob.id, { name: "Tide Caller", rarity: "COMMON", condition: "POOR" });
await item(carol.id, { name: "Night Market print (A3)", category: "art", condition: "NEW", rarity: "EPIC" });
await item(carol.id, { name: "Indie game key: Lanterns", category: "digital", condition: "NEW", rarity: "UNCOMMON" });
await item(carol.id, { name: "Moonlit Owl", rarity: "RARE" });

// A trade mid-negotiation: Alice offers her console for Bob's board game; Bob asks for more; Alice adds money.
const tradeId = await proposeTrade(db, alice.id, {
  recipientId: bob.id,
  offeredItemIds: [a3.id],
  requestedItemIds: [b1.id],
  expiresInHours: 72,
  message: "Hi Bob! Would you swap Castle Siege for my old Pocket Console?",
});
await askForMore(db, bob.id, tradeId, "The console is a bit worn — could you add something?");
await postMessage(db, bob.id, tradeId, "Maybe a few dollars?");
await addEntry(db, alice.id, tradeId, { money: { amountMinor: 1500, currency: "USD" } });
void a1;

console.log("Seeded. Log in as alice@demo.dev / bob@demo.dev / carol@demo.dev with password123");
await client.end();
