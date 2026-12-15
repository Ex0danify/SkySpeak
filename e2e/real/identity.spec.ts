import { expect, test } from "./fixtures";
import { poll } from "../support";
import { channelIdOf } from "./ui";
import type { WebQuery } from "./server";

// A person who comes back with a saved identity is the same client to the server, so the server groups that follow the UID are
// still theirs. A browser with no saved identity joins with a temporary one and is a new client every time, which is why
// the person is seeded with one (`identities.ts`).

/** The UID the server reports for a connected nickname (`clientinfo`, as the provisioning reads it). */
async function uidOf(query: WebQuery, nickname: string): Promise<string> {
  const clid = await poll(
    async () => (await query.call("clientlist")).find((client) => client.client_nickname === nickname)?.clid,
    (found) => found !== undefined,
    { message: `the server to list ${nickname}` },
  );
  const [info] = await query.call("clientinfo", { clid: clid! });
  return info.client_unique_identifier;
}

test("a browser that joins, leaves and joins again has the same TeamSpeak UID both times", async ({ person, query }) => {
  const alice = await person(0, "identity");
  await alice.join();
  const first = await uidOf(query, alice.nickname);

  await alice.page.getByRole("button", { name: "Exit", exact: true }).click();
  await expect(alice.page.getByRole("button", { name: "Enter voice space" })).toBeVisible();
  await poll(
    () => channelIdOf(query, alice.nickname),
    (cid) => cid === undefined,
    { message: "the server to drop Alice's client after Exit" },
  );

  await alice.join();
  expect(await uidOf(query, alice.nickname)).toBe(first);
});
