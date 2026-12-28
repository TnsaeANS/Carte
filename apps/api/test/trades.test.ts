// Tests for the trade rules in docs/TRADE_RULES.md. Each test ends by checking the global invariants.
import { afterEach, describe, expect, it } from "vitest";
import { setupTestApp, TEST_CRON_SECRET } from "./helpers";

const { app, user, raw, checkInvariants } = await setupTestApp();

const NO_VIOLATIONS = { lockedByEndedTrade: 0, lockedByOtherOwner: 0, lockedWithoutEntry: 0, tradesWithoutEvents: 0 };
afterEach(async () => {
  expect(await checkInvariants()).toEqual(NO_VIOLATIONS);
});

async function itemState(id: string) {
  const [row] = await raw`SELECT owner_id, reserved_by_trade_id, visibility FROM items WHERE id = ${id}`;
  return row!;
}

/** Alice offers `a1` for Bob's `b1`. */
async function basicTrade() {
  const alice = await user("alice");
  const bob = await user("bob");
  const a1 = await alice.item({ name: "Alice's card" });
  const b1 = await bob.item({ name: "Bob's card" });
  const res = await alice.call("POST", "/trades", { recipientId: bob.id, offeredItemIds: [a1], requestedItemIds: [b1] });
  expect(res.status).toBe(201);
  return { alice, bob, a1, b1, tradeId: res.body.id as string };
}

/** Same, but Bob has passed, so it's Alice's turn. */
async function tradeOnAlicesTurn() {
  const t = await basicTrade();
  expect((await t.bob.call("POST", `/trades/${t.tradeId}/end-turn`)).status).toBe(200);
  return t;
}

describe("propose", () => {
  it("reserves the proposer's items but NOT the requested items", async () => {
    const { a1, b1, tradeId } = await basicTrade();
    expect((await itemState(a1)).reserved_by_trade_id).toBe(tradeId);
    expect((await itemState(b1)).reserved_by_trade_id).toBeNull();
  });

  it("refuses to offer an item already locked in another trade", async () => {
    const { alice, a1 } = await basicTrade();
    const carol = await user("carol");
    const c1 = await carol.item();
    const res = await alice.call("POST", "/trades", { recipientId: carol.id, offeredItemIds: [a1], requestedItemIds: [c1] });
    expect(res.status).toBe(409);
    expect(res.body.failures[0]).toMatchObject({ itemId: a1, reason: "RESERVED_BY_OTHER_TRADE" });
  });

  it("refuses to request a private item", async () => {
    const alice = await user();
    const bob = await user();
    const a1 = await alice.item();
    const hidden = await bob.item({ visibility: "PRIVATE" });
    const res = await alice.call("POST", "/trades", { recipientId: bob.id, offeredItemIds: [a1], requestedItemIds: [hidden] });
    expect(res.status).toBe(409);
    expect(res.body.failures[0].reason).toBe("NOT_PUBLIC");
  });

  it("refuses to offer someone else's item", async () => {
    const alice = await user();
    const bob = await user();
    const b1 = await bob.item();
    const b2 = await bob.item();
    const res = await alice.call("POST", "/trades", { recipientId: bob.id, offeredItemIds: [b1], requestedItemIds: [b2] });
    expect(res.status).toBe(409);
    expect(res.body.failures[0].reason).toBe("NOT_OWNED");
  });

  it("requires something on both sides", async () => {
    const alice = await user();
    const bob = await user();
    const b1 = await bob.item();
    const res = await alice.call("POST", "/trades", { recipientId: bob.id, requestedItemIds: [b1] });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("EMPTY_SIDE");
  });

  it("allows money for an item", async () => {
    const alice = await user();
    const bob = await user();
    const b1 = await bob.item();
    const res = await alice.call("POST", "/trades", {
      recipientId: bob.id,
      requestedItemIds: [b1],
      money: { side: "PROPOSER", amountMinor: 2500, currency: "etb" },
    });
    expect(res.status).toBe(201);
    expect(res.body.entries.find((e: { kind: string }) => e.kind === "MONEY").money).toEqual({ amountMinor: 2500, currency: "ETB" });
  });

  it("refuses any currency but ETB", async () => {
    const alice = await user();
    const bob = await user();
    const b1 = await bob.item();
    const res = await alice.call("POST", "/trades", {
      recipientId: bob.id,
      requestedItemIds: [b1],
      money: { side: "PROPOSER", amountMinor: 2500, currency: "USD" },
    });
    expect(res.status).toBe(400);
  });

  it("hides the trade from non-participants", async () => {
    const { tradeId } = await basicTrade();
    const eve = await user("eve");
    expect((await eve.call("GET", `/trades/${tradeId}`)).status).toBe(404);
    expect((await eve.call("GET", `/trades/${tradeId}/timeline`)).status).toBe(404);
    expect((await eve.call("POST", `/trades/${tradeId}/decline`)).status).toBe(404);
  });
});

describe("full trade", () => {
  it("negotiates, freezes, completes, transfers ownership and reveals contacts", async () => {
    const { alice, bob, a1, b1, tradeId } = await basicTrade();
    await bob.call("POST", "/me/contacts", { kind: "EMAIL", value: "bob@example.com" });

    // Bob asks for more; Alice adds an item.
    expect((await bob.call("POST", `/trades/${tradeId}/ask-more`, { message: "Add something?" })).status).toBe(200);
    const a2 = await alice.item();
    const added = await alice.call("POST", `/trades/${tradeId}/entries`, { itemId: a2 });
    expect(added.status).toBe(200);
    expect((await itemState(a2)).reserved_by_trade_id).toBe(tradeId);

    expect((await alice.call("POST", `/trades/${tradeId}/end-turn`)).status).toBe(200);

    // Bob accepts first → LOCKED, Bob's item now reserved.
    const locked = await bob.call("POST", `/trades/${tradeId}/accept`);
    expect(locked.body.status).toBe("LOCKED");
    expect((await itemState(b1)).reserved_by_trade_id).toBe(tradeId);
    expect(locked.body.allowedActions).not.toContain("ACCEPT"); // Bob already accepted

    // Frozen: no more adds.
    const a3 = await alice.item();
    expect((await alice.call("POST", `/trades/${tradeId}/entries`, { itemId: a3 })).status).toBe(409);
    expect(alice.call("GET", `/trades/${tradeId}`).then((r) => r.body.allowedActions)).resolves.toContain("ACCEPT");

    // Alice accepts → COMPLETED.
    const done = await alice.call("POST", `/trades/${tradeId}/accept`);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe("COMPLETED");
    expect(await itemState(a1)).toMatchObject({ owner_id: bob.id, reserved_by_trade_id: null, visibility: "PRIVATE" });
    expect(await itemState(a2)).toMatchObject({ owner_id: bob.id, reserved_by_trade_id: null });
    expect(await itemState(b1)).toMatchObject({ owner_id: alice.id, reserved_by_trade_id: null });
    expect(done.body.theirContacts).toEqual([expect.objectContaining({ kind: "EMAIL", value: "bob@example.com" })]);

    // Timeline has the whole story, in order.
    const timeline = await alice.call("GET", `/trades/${tradeId}/timeline`);
    const types = timeline.body.filter((t: { kind: string }) => t.kind === "event").map((t: { type: string }) => t.type);
    expect(types).toEqual([
      "TRADE_PROPOSED",
      "ASKED_FOR_MORE",
      "ITEM_ADDED",
      "TURN_ENDED",
      "ACCEPTED",
      "OFFER_FROZEN",
      "ACCEPTED",
      "COMPLETED",
      "CONTACT_REVEALED",
    ]);

    // Receipt confirmation feeds reputation.
    await alice.call("POST", `/trades/${tradeId}/confirm-receipt`);
    expect((await bob.call("GET", `/users/${bob.id}`)).body.stats).toEqual({ completedTrades: 1, confirmedPartners: 0 });
    await bob.call("POST", `/trades/${tradeId}/confirm-receipt`);
    expect((await bob.call("GET", `/users/${bob.id}`)).body.stats).toEqual({ completedTrades: 1, confirmedPartners: 1 });
    expect((await bob.call("POST", `/trades/${tradeId}/confirm-receipt`)).status).toBe(409);
  });

  it("new owner can trade a received item again", async () => {
    const { alice, bob, a1, tradeId } = await basicTrade();
    await bob.call("POST", `/trades/${tradeId}/accept`);
    await alice.call("POST", `/trades/${tradeId}/accept`);
    const carol = await user("carol");
    const c1 = await carol.item();
    const res = await bob.call("POST", "/trades", { recipientId: carol.id, offeredItemIds: [a1], requestedItemIds: [c1] });
    expect(res.status).toBe(201);
  });
});

describe("griefing protection", () => {
  it("proposer accepting first does NOT lock the recipient's items", async () => {
    const { alice, b1, tradeId } = await tradeOnAlicesTurn();
    const res = await alice.call("POST", `/trades/${tradeId}/accept`);
    expect(res.body.status).toBe("LOCKED");
    expect((await itemState(b1)).reserved_by_trade_id).toBeNull();
  });

  it("recipient accepting second reserves and transfers atomically", async () => {
    const { alice, bob, b1, tradeId } = await tradeOnAlicesTurn();
    await alice.call("POST", `/trades/${tradeId}/accept`);
    const res = await bob.call("POST", `/trades/${tradeId}/accept`);
    expect(res.body.status).toBe("COMPLETED");
    expect((await itemState(b1)).owner_id).toBe(alice.id);
  });
});

describe("failed accept", () => {
  it("leaves the trade unchanged when a requested item was traded elsewhere", async () => {
    const { alice, bob, b1, tradeId } = await tradeOnAlicesTurn();
    // Carol also wants b1; Bob completes that trade first.
    const carol = await user("carol");
    const c1 = await carol.item();
    const other = await carol.call("POST", "/trades", { recipientId: bob.id, offeredItemIds: [c1], requestedItemIds: [b1] });
    await bob.call("POST", `/trades/${other.body.id}/accept`);
    await carol.call("POST", `/trades/${other.body.id}/accept`);

    const view = await alice.call("GET", `/trades/${tradeId}`);
    expect(view.body.hasUnavailableItems).toBe(true);
    expect(view.body.allowedActions).not.toContain("ACCEPT");

    const res = await alice.call("POST", `/trades/${tradeId}/accept`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("ITEMS_UNAVAILABLE");
    expect(res.body.failures).toEqual([expect.objectContaining({ itemId: b1, reason: "NOT_OWNED" })]);
    const after = await alice.call("GET", `/trades/${tradeId}`);
    expect(after.body.status).toBe("NEGOTIATING");
    expect(after.body.acceptedByProposerAt).toBeNull();
  });

  it("rolls back the acceptor's reservations when the other side is unavailable", async () => {
    const { bob, a1, b1, tradeId } = await basicTrade();
    // Simulate Alice's offered item vanishing (e.g. a bug or admin action) while its entry stays.
    await raw`UPDATE items SET deleted_at = now(), reserved_by_trade_id = NULL WHERE id = ${a1}`;
    const res = await bob.call("POST", `/trades/${tradeId}/accept`);
    expect(res.status).toBe(409);
    expect(res.body.failures).toEqual([expect.objectContaining({ itemId: a1, reason: "DELETED" })]);
    expect((await itemState(b1)).reserved_by_trade_id).toBeNull(); // Bob's reservation was rolled back
  });
});

describe("negotiation rules", () => {
  it("only the owner can remove things from their side", async () => {
    const { bob, tradeId } = await basicTrade();
    const trade = await bob.call("GET", `/trades/${tradeId}`);
    const aliceEntry = trade.body.entries.find((e: { side: string }) => e.side === "PROPOSER");
    expect((await bob.call("DELETE", `/trades/${tradeId}/entries/${aliceEntry.id}`)).status).toBe(403);
  });

  it("removing your own item unlocks it", async () => {
    const { alice, a1, tradeId } = await tradeOnAlicesTurn();
    const trade = await alice.call("GET", `/trades/${tradeId}`);
    const entry = trade.body.entries.find((e: { item?: { id: string } }) => e.item?.id === a1);
    expect((await alice.call("DELETE", `/trades/${tradeId}/entries/${entry.id}`)).status).toBe(200);
    expect((await itemState(a1)).reserved_by_trade_id).toBeNull();
  });

  it("you can't add someone else's item", async () => {
    const { bob, tradeId } = await basicTrade();
    const alicesOther = await (await user()).item();
    expect((await bob.call("POST", `/trades/${tradeId}/entries`, { itemId: alicesOther })).status).toBe(403);
  });

  it("only one money card per trade", async () => {
    const { alice, bob, tradeId } = await tradeOnAlicesTurn();
    expect((await alice.call("POST", `/trades/${tradeId}/entries`, { money: { amountMinor: 500, currency: "ETB" } })).status).toBe(200);
    await alice.call("POST", `/trades/${tradeId}/end-turn`);
    const second = await bob.call("POST", `/trades/${tradeId}/entries`, { money: { amountMinor: 100, currency: "ETB" } });
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("MONEY_EXISTS");
  });

  it("delisting a requested item auto-removes it with a system event", async () => {
    const { bob, b1, tradeId } = await basicTrade();
    expect((await bob.call("PATCH", `/items/${b1}`, { visibility: "PRIVATE" })).status).toBe(200);
    const trade = await bob.call("GET", `/trades/${tradeId}`);
    expect(trade.body.entries.some((e: { item?: { id: string } }) => e.item?.id === b1)).toBe(false);
    const timeline = await bob.call("GET", `/trades/${tradeId}/timeline`);
    expect(timeline.body.at(-1)).toMatchObject({ type: "ITEM_REMOVED", actor: null, payload: { reason: "MADE_PRIVATE" } });
  });

  it("can't delete or edit an item locked in a trade", async () => {
    const { alice, a1 } = await basicTrade();
    expect((await alice.call("DELETE", `/items/${a1}`)).status).toBe(409);
    expect((await alice.call("PATCH", `/items/${a1}`, { name: "Switched!" })).status).toBe(409);
  });

  it("can't delist a requested item once the trade is LOCKED", async () => {
    const { alice, bob, b1, tradeId } = await tradeOnAlicesTurn();
    await alice.call("POST", `/trades/${tradeId}/accept`);
    expect((await bob.call("PATCH", `/items/${b1}`, { visibility: "PRIVATE" })).status).toBe(409);
  });
});

describe("turns", () => {
  it("starts with the recipient; the proposer waits but is never trapped", async () => {
    const { alice, bob, a1, tradeId } = await basicTrade();
    const waiting = (await alice.call("GET", `/trades/${tradeId}`)).body;
    expect(waiting.turn).toBe("RECIPIENT");
    for (const a of ["ADD", "REMOVE", "ACCEPT", "END_TURN"]) expect(waiting.allowedActions).not.toContain(a);
    for (const a of ["DECLINE", "CANCEL", "MESSAGE", "ASK_MORE"]) expect(waiting.allowedActions).toContain(a);
    expect((await bob.call("GET", `/trades/${tradeId}`)).body.allowedActions).toEqual(
      expect.arrayContaining(["ADD", "REMOVE", "ACCEPT", "END_TURN"]),
    );

    // The engine refuses too, and nothing changes.
    const a2 = await alice.item();
    const myEntry = waiting.entries.find((e: { side: string }) => e.side === "PROPOSER").id;
    const refused = [
      await alice.call("POST", `/trades/${tradeId}/entries`, { itemId: a2 }),
      await alice.call("DELETE", `/trades/${tradeId}/entries/${myEntry}`),
      await alice.call("POST", `/trades/${tradeId}/accept`),
      await alice.call("POST", `/trades/${tradeId}/end-turn`),
    ];
    for (const r of refused) expect([r.status, r.body.error]).toEqual([409, "NOT_YOUR_TURN"]);
    expect((await itemState(a2)).reserved_by_trade_id).toBeNull();
    expect((await itemState(a1)).reserved_by_trade_id).toBe(tradeId);
    expect((await alice.call("POST", `/trades/${tradeId}/decline`)).body.status).toBe("DECLINED");
  });

  it("lets you make several changes, then Done hands over and notifies", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    for (let i = 0; i < 2; i++) {
      const added = await bob.call("POST", `/trades/${tradeId}/entries`, { itemId: await bob.item() });
      expect(added.body.turn).toBe("RECIPIENT"); // adding doesn't end the turn
    }
    const done = await bob.call("POST", `/trades/${tradeId}/end-turn`);
    expect(done.body.turn).toBe("PROPOSER");
    expect(done.body.allowedActions).not.toContain("ADD");
    expect((await alice.call("GET", "/notifications")).body[0]).toMatchObject({ eventType: "TURN_ENDED", actor: { id: bob.id } });

    // Alice passes without changing anything: back to Bob.
    expect((await alice.call("POST", `/trades/${tradeId}/end-turn`)).body.turn).toBe("RECIPIENT");
    expect((await bob.call("GET", `/trades/${tradeId}`)).body.allowedActions).toContain("ADD");
  });

  it("asking for more ends your own turn, but is only a nudge while waiting", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    expect((await alice.call("POST", `/trades/${tradeId}/ask-more`)).body.turn).toBe("RECIPIENT");
    expect((await bob.call("POST", `/trades/${tradeId}/ask-more`)).body.turn).toBe("PROPOSER");
  });

  it("can't end a turn once the offer is frozen", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    await bob.call("POST", `/trades/${tradeId}/accept`);
    expect((await alice.call("POST", `/trades/${tradeId}/end-turn`)).body.error).toBe("INVALID_TRADE_STATE");
  });
});

describe("ending trades", () => {
  it("decline unlocks everything, from LOCKED too", async () => {
    const { alice, bob, a1, b1, tradeId } = await basicTrade();
    await bob.call("POST", `/trades/${tradeId}/accept`);
    const res = await alice.call("POST", `/trades/${tradeId}/decline`);
    expect(res.body.status).toBe("DECLINED");
    expect((await itemState(a1)).reserved_by_trade_id).toBeNull();
    expect((await itemState(b1)).reserved_by_trade_id).toBeNull();
    expect(res.body.allowedActions).toEqual([]);
  });

  it("only the proposer can cancel, and only before a freeze", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    expect((await bob.call("POST", `/trades/${tradeId}/cancel`)).status).toBe(403);
    await bob.call("POST", `/trades/${tradeId}/accept`);
    expect((await alice.call("POST", `/trades/${tradeId}/cancel`)).status).toBe(409);
  });

  it("expired trades unlock on read and refuse actions", async () => {
    const { alice, a1, tradeId } = await basicTrade();
    await raw`UPDATE trades SET expires_at = now() - interval '1 minute' WHERE id = ${tradeId}`;
    const view = await alice.call("GET", `/trades/${tradeId}`);
    expect(view.body.status).toBe("EXPIRED");
    expect((await itemState(a1)).reserved_by_trade_id).toBeNull();
    expect((await alice.call("POST", `/trades/${tradeId}/accept`)).status).toBe(409);
  });

  it("an overdue trade doesn't block another trade's accept", async () => {
    const { alice, bob, b1, tradeId } = await tradeOnAlicesTurn();
    // Bob commits b1 to a trade with Carol, which then goes overdue without anyone opening it.
    const carol = await user("carol");
    const c1 = await carol.item();
    const stale = await bob.call("POST", "/trades", { recipientId: carol.id, offeredItemIds: [b1], requestedItemIds: [c1] });
    await raw`UPDATE trades SET expires_at = now() - interval '1 minute' WHERE id = ${stale.body.id}`;
    const res = await alice.call("POST", `/trades/${tradeId}/accept`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("LOCKED");
    void bob;
  });

  it("the cron sweep expires overdue trades nobody opened, and needs the secret", async () => {
    const { a1, b1, tradeId } = await basicTrade();
    const fresh = await basicTrade();
    await raw`UPDATE trades SET expires_at = now() - interval '1 minute' WHERE id = ${tradeId}`;
    const sweep = (authorization?: string) =>
      app.inject({ method: "GET", url: "/api/cron/expire-trades", headers: authorization ? { authorization } : {} });

    expect((await sweep()).statusCode).toBe(401);
    expect((await sweep("Bearer wrong")).statusCode).toBe(401);
    expect((await sweep(TEST_CRON_SECRET)).statusCode).toBe(401);
    const [before] = await raw`SELECT status FROM trades WHERE id = ${tradeId}`;
    expect(before!.status).toBe("NEGOTIATING");

    const res = await sweep(`Bearer ${TEST_CRON_SECRET}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ expired: 1 });
    const [after] = await raw`SELECT status FROM trades WHERE id = ${tradeId}`;
    expect(after!.status).toBe("EXPIRED");
    expect((await itemState(a1)).reserved_by_trade_id).toBeNull();
    expect((await itemState(b1)).reserved_by_trade_id).toBeNull();
    const [untouched] = await raw`SELECT status FROM trades WHERE id = ${fresh.tradeId}`;
    expect(untouched!.status).toBe("NEGOTIATING");
    // Vercel may call a cron twice: the second run finds nothing to do.
    expect((await sweep(`Bearer ${TEST_CRON_SECRET}`)).json()).toEqual({ expired: 0 });
  });
});

describe("concurrency", () => {
  it("simultaneous accepts never double-transfer", async () => {
    const { alice, bob, a1, b1, tradeId } = await basicTrade();
    const results = await Promise.all([
      alice.call("POST", `/trades/${tradeId}/accept`),
      bob.call("POST", `/trades/${tradeId}/accept`),
    ]);
    // Bob has the turn, so his accept always lands. Alice's is Accept #2 if it ran after his, otherwise refused.
    expect(results[1]!.status).toBe(200);
    if (results[0]!.status !== 200) {
      expect(results[0]!.body.error).toBe("NOT_YOUR_TURN");
      expect((await alice.call("POST", `/trades/${tradeId}/accept`)).status).toBe(200);
    }
    expect((await alice.call("GET", `/trades/${tradeId}`)).body.status).toBe("COMPLETED");
    expect((await itemState(a1)).owner_id).toBe(bob.id);
    expect((await itemState(b1)).owner_id).toBe(alice.id);
  });

  it("a double-clicked final accept completes once", async () => {
    const { alice, bob, a1, b1, tradeId } = await basicTrade();
    await bob.call("POST", `/trades/${tradeId}/accept`);
    const results = await Promise.all([
      alice.call("POST", `/trades/${tradeId}/accept`),
      alice.call("POST", `/trades/${tradeId}/accept`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await itemState(a1)).owner_id).toBe(bob.id);
    expect((await itemState(b1)).owner_id).toBe(alice.id);
  });

  it("a double-clicked Done passes the turn only once", async () => {
    const { bob, tradeId } = await basicTrade();
    const results = await Promise.all([
      bob.call("POST", `/trades/${tradeId}/end-turn`),
      bob.call("POST", `/trades/${tradeId}/end-turn`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await bob.call("GET", `/trades/${tradeId}`)).body.turn).toBe("PROPOSER");
  });

  it("two trades racing for the same item: only one completes", async () => {
    const bob = await user("bob");
    const b1 = await bob.item();
    const alice = await user("alice");
    const carol = await user("carol");
    const t1 = await alice.call("POST", "/trades", { recipientId: bob.id, offeredItemIds: [await alice.item()], requestedItemIds: [b1] });
    const t2 = await carol.call("POST", "/trades", { recipientId: bob.id, offeredItemIds: [await carol.item()], requestedItemIds: [b1] });
    const results = await Promise.all([
      bob.call("POST", `/trades/${t1.body.id}/accept`),
      bob.call("POST", `/trades/${t2.body.id}/accept`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe("chat", () => {
  it("is open while negotiating and after completion, closed after decline", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    expect((await alice.call("POST", `/trades/${tradeId}/messages`, { body: "Hi!" })).status).toBe(201);
    await bob.call("POST", `/trades/${tradeId}/decline`);
    expect((await alice.call("POST", `/trades/${tradeId}/messages`, { body: "Wait" })).status).toBe(409);
    const timeline = await bob.call("GET", `/trades/${tradeId}/timeline`);
    expect(timeline.body.find((t: { kind: string }) => t.kind === "message").body).toBe("Hi!");
  });

  it("notifies the other party", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    await alice.call("POST", `/trades/${tradeId}/messages`, { body: "Hello Bob" });
    const notes = await bob.call("GET", "/notifications");
    expect(notes.body[0]).toMatchObject({ kind: "message", preview: "Hello Bob", actor: { id: alice.id } });
    expect((await bob.call("GET", "/notifications/unread-count")).body.count).toBe(2); // proposal + message
  });
});

describe("contacts", () => {
  it("stay hidden until shared or completed", async () => {
    const { alice, bob, tradeId } = await basicTrade();
    await alice.call("POST", "/me/contacts", { kind: "PHONE", value: "+1 555 0100" });
    expect((await bob.call("GET", `/trades/${tradeId}`)).body.theirContacts).toBeNull();
    await alice.call("POST", `/trades/${tradeId}/share-contact`);
    expect((await bob.call("GET", `/trades/${tradeId}`)).body.theirContacts).toHaveLength(1);
    // Sharing is one-way: Alice still can't see Bob's.
    expect((await alice.call("GET", `/trades/${tradeId}`)).body.theirContacts).toBeNull();
  });
});

describe("inventory", () => {
  it("tells the owner which trade and partner hold each item, and nobody else", async () => {
    const { alice, bob, a1, b1, tradeId } = await basicTrade();
    const a2 = await alice.item({ name: "Free card" });
    const mine = (await alice.call("GET", "/me/items")).body as Array<{ id: string; reservedIn: unknown }>;
    expect(mine.find((i) => i.id === a1)!.reservedIn).toEqual({ tradeId, partner: { id: bob.id, displayName: "bob" } });
    expect(mine.find((i) => i.id === a2)!.reservedIn).toBeNull();
    // Requested items aren't locked yet, so Bob's card isn't "with" anyone.
    const bobs = (await bob.call("GET", "/me/items")).body as Array<{ id: string; reservedIn: unknown }>;
    expect(bobs.find((i) => i.id === b1)!.reservedIn).toBeNull();
    // Other people's views of the item never include it.
    const seen = (await bob.call("GET", `/users/${alice.id}/items`)).body as Array<Record<string, unknown>>;
    expect(seen.find((i) => i.id === a1)).not.toHaveProperty("reservedIn");
  });
});
