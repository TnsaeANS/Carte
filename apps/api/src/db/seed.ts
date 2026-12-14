// Demo data: `pnpm db:seed`. Log in as drazil@demo.dev (also alexis@, amanda@, bob@demo.dev), password "password123".
// Goes through the real engine so seeded trades follow the same rules as real ones.
import type { ItemInput } from "@tradecards/shared";
import { config } from "../config";
import { hashPassword } from "../modules/auth/password";
import { createItem } from "../modules/items/service";
import { postMessage, proposeTrade } from "../modules/trades/engine";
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

// You log in as Drazil. Drazil has a 12-item inventory and two active trades, like the design mockup:
// Alexis wants Drazil's denim jacket; Drazil offered a film camera to Amanda (so it shows "With Amanda").
const drazil = await user("Drazil", "Trading things I no longer use. Usually free on weekends.");
const alexis = await user("Alexis", "Vintage bags and records.");
const amanda = await user("Amanda", "Cycling gear and small electronics.");
const bob = await user("Bob", "Mostly here for board games. Happy to add cash to balance a deal.");
await db.insert(userContacts).values([
  { userId: drazil.id, kind: "EMAIL", value: "drazil@example.com" },
  { userId: alexis.id, kind: "HANDLE", label: "Telegram", value: "@alexis.trades" },
  { userId: alexis.id, kind: "EMAIL", value: "alexis@example.com" },
  { userId: amanda.id, kind: "HANDLE", label: "Telegram", value: "@amanda.swaps" },
]);

// Drazil's inventory (created oldest first, so the jacket is listed first).
const mine: Record<string, string> = {};
for (const it of [
  { key: "novels", name: "Novel Set", category: "books", condition: "GOOD", description: "Three paperback novels from the same series." },
  { key: "plant", name: "Pothos Cutting", category: "other", condition: "NEW", description: "Rooted cutting in a small pot. Easy to care for." },
  { key: "camera", name: "Film Camera", category: "electronics", condition: "GOOD", description: "35mm point-and-shoot. Tested with a roll last month." },
  { key: "boardgame", name: "Board Game", category: "games", condition: "LIKE_NEW", description: "Strategy board game for 2–4 players. All pieces counted." },
  { key: "skates", name: "Roller Skates", category: "other", condition: "FAIR", description: "Quad skates, size 39. Wheels have some wear." },
  { key: "kettle", name: "Steel Kettle", category: "other", condition: "GOOD", description: "Stovetop kettle, 1.5 litres. Whistle works.", visibility: "PRIVATE" },
  { key: "headphones", name: "Headphones", category: "electronics", condition: "GOOD", description: "Over-ear wired headphones with a spare set of ear pads." },
  { key: "lamp", name: "Desk Lamp", category: "other", condition: "FAIR", description: "Brass arm lamp. Works fine; small scuff on the base." },
  { key: "scarf", name: "Wool Scarf", category: "clothing", condition: "NEW", description: "Merino wool scarf, tags still attached." },
  { key: "atlas", name: "Hardcover Atlas", category: "books", condition: "GOOD", description: "Large-format world atlas, 2019 edition. Dust jacket intact." },
  { key: "mug", name: "Ceramic Mug", category: "other", condition: "LIKE_NEW", description: "Hand-thrown stoneware mug, about 350 ml. No chips or cracks." },
  { key: "jacket", name: "Denim Jacket", category: "clothing", condition: "GOOD", description: "Classic mid-wash denim with light fading at the cuffs. Size M, all buttons intact." },
] as const) {
  const { key, ...input } = it;
  mine[key] = (await item(drazil.id, input)).id;
}

const backpack = await item(alexis.id, { name: "Canvas Backpack", category: "clothing", description: "Waxed canvas with leather straps, about 20 litres. Some patina on the flap." });
const vinyl = await item(alexis.id, { name: "Vinyl Record", category: "collectibles", condition: "LIKE_NEW", description: "12-inch LP with original sleeve. No scratches; plays clean." });
await item(alexis.id, { name: "Leather Wallet", category: "clothing", condition: "LIKE_NEW" });
const helmet = await item(amanda.id, { name: "Bike Helmet", category: "other", condition: "LIKE_NEW", description: "Medium helmet, worn twice. No knocks." });
const speaker = await item(amanda.id, { name: "Speaker", category: "electronics", description: "Small portable speaker, about 8 hours of battery." });
await item(amanda.id, { name: "Bike Lights", category: "other", condition: "NEW" });
await item(bob.id, { name: "Castle Siege", category: "games", condition: "LIKE_NEW", rarity: "EPIC" });
await item(bob.id, { name: "Storm Golem", rarity: "RARE", condition: "NEW" });

// Trade 1: Alexis offers the backpack and record for Drazil's jacket. The jacket isn't locked until Drazil commits it.
const withAlexis = await proposeTrade(db, alexis.id, {
  recipientId: drazil.id,
  offeredItemIds: [backpack.id, vinyl.id],
  requestedItemIds: [mine.jacket!],
  expiresInHours: 52,
  message: "Hi! Would you swap your denim jacket for these two?",
});
await postMessage(db, drazil.id, withAlexis, "Could work. Is the record scratched at all?");
await postMessage(db, alexis.id, withAlexis, "Not a scratch, it plays clean.");

// Trade 2: Drazil offers the film camera to Amanda. Offering locks it, so it shows "With Amanda" elsewhere.
const withAmanda = await proposeTrade(db, drazil.id, {
  recipientId: amanda.id,
  offeredItemIds: [mine.camera!],
  requestedItemIds: [helmet.id, speaker.id],
  expiresInHours: 19,
});
await postMessage(db, amanda.id, withAmanda, "The camera looks great. Would the helmet and speaker work for you?");
await postMessage(db, drazil.id, withAmanda, "Maybe. Does the speaker charge over USB-C?");

console.log("Seeded. Log in as drazil@demo.dev (or alexis@, amanda@, bob@demo.dev) with password123");
await client.end();
