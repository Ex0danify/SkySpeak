import type { Locator, Page } from "@playwright/test";
import { launchOptions, poll } from "../support";
import { expect, test, type Person } from "./fixtures";
import { StandIn, videoOffer } from "./standIn";

// Screen share through the real TeamSpeak server. The share is WebRTC between the two browsers (the gateway relays the
// signalling and announces it to TeamSpeak), so a test sees what a person sees. Chromium's fake-device flags make
// `getDisplayMedia` answer with a generated picture and no picker.
test.use({
  launchOptions: launchOptions([
    "--auto-accept-this-tab-capture",
    "--auto-select-desktop-capture-source=Entire screen",
    "--enable-usermedia-screen-capturing",
    "--auto-select-tab-capture-source-by-title=SkySpeak",
  ]),
});

// The dock's button opens the settings dialog, the dialog has a "Share screen" button of its own.
const shareSettings = (page: Page): Locator =>
  page.getByRole("toolbar", { name: "Audio controls" }).getByRole("button", { name: "Share screen" });
const settingsDialog = (page: Page): Locator => page.getByRole("dialog", { name: "Share settings" });
// The dock button that shows a share is running ("Sharing your screen. Stop sharing") asks for confirmation first.
const stopButton = (page: Page): Locator => page.getByRole("button", { name: "Stop sharing" });
const confirmStop = (page: Page): Locator => page.getByRole("button", { name: "Stop sharing", exact: true });
const watchButton = (page: Page): Locator => page.getByRole("button", { name: "Watch screen" });
const player = (page: Page): Locator => page.getByRole("region", { name: "Screen sharing" });
const volume = (page: Page): Locator => player(page).getByRole("slider", { name: "Share volume" });

interface VideoState {
  width: number;
  ready: number;
  paused: boolean;
  volume: number;
  time: number;
}

const videoState = (page: Page): Promise<VideoState | null> =>
  page.evaluate(() => {
    const video = document.querySelector("video");
    return video
      ? { width: video.videoWidth, ready: video.readyState, paused: video.paused, volume: video.volume, time: video.currentTime }
      : null;
  });

/** Two people in one channel of their own, Alice first. */
async function twoInARoom(
  person: (index: number, label: string) => Promise<Person>,
  channel: string,
): Promise<{ alice: Person; bob: Person }> {
  const alice = await person(0, "share-alice");
  const bob = await person(1, "share-bob");
  await alice.join(channel);
  await bob.join(channel);
  return { alice, bob };
}

/** Alice shares through the settings dialog and Bob starts watching, returns once Bob has live video. */
async function shareAndWatch(alice: Person, bob: Person): Promise<void> {
  await shareSettings(alice.page).click();
  await settingsDialog(alice.page).getByRole("button", { name: "Share screen" }).click();
  await expect(stopButton(alice.page)).toBeVisible();
  await watchButton(bob.page).click();
  await expect(player(bob.page)).toBeVisible();
  await poll(
    () => videoState(bob.page),
    (state) => state !== null && state.width > 0 && state.ready >= 2,
    { message: "Bob's video to have a picture" },
  );
}

test("the settings dialog offers the output quality, and a share started from it reaches the other browser as live video", async ({
  person,
  testChannel,
}) => {
  const room = await testChannel("real-share");
  const { alice, bob } = await twoInARoom(person, room.name);

  await shareSettings(alice.page).click();
  const dialog = settingsDialog(alice.page);
  await expect(dialog).toBeVisible();
  const resolution = dialog.getByLabel("Output resolution");
  const frameRate = dialog.getByLabel("Frame rate limit");
  await expect(resolution).toHaveValue("1080p");
  await expect(frameRate).toHaveValue("15");
  await resolution.selectOption({ label: "720p (up to 1280 × 720)" });
  await frameRate.selectOption({ label: "30 FPS" });
  // Cancel leaves nothing shared, and the choice is still there when the dialog is opened again.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(watchButton(bob.page)).toHaveCount(0);
  await shareSettings(alice.page).click();
  await expect(resolution.locator("option:checked")).toHaveText("720p (up to 1280 × 720)");
  await expect(frameRate.locator("option:checked")).toHaveText("30 FPS");

  await dialog.getByRole("button", { name: "Share screen" }).click();
  await expect(dialog).toBeHidden();
  await expect(stopButton(alice.page)).toBeVisible();
  await expect(alice.page.getByText("Live", { exact: true })).toBeVisible();
  await expect(watchButton(bob.page)).toBeVisible();
  await expect(bob.page.getByText("Live", { exact: true })).toBeVisible();

  await watchButton(bob.page).click();
  await expect(player(bob.page)).toBeVisible();
  const live = await poll(
    () => videoState(bob.page),
    (state) => state !== null && state.width > 0 && state.ready >= 2,
    { message: "Bob's video to have a picture" },
  );
  expect(live?.paused).toBe(false);
  // The picture moves: the playback position advances.
  await poll(
    () => videoState(bob.page),
    (state) => state !== null && state.time > live!.time,
    { message: "Bob's video to keep playing" },
  );
  await expect(bob.page.getByText("Watching", { exact: true }).first()).toBeVisible();

  expect(alice.session.pageErrors).toEqual([]);
  expect(bob.session.pageErrors).toEqual([]);
});

test("the share volume slider sets the volume of the video, and Exit viewer leaves the share running", async ({ person, testChannel }) => {
  const room = await testChannel("real-share-volume");
  const { alice, bob } = await twoInARoom(person, room.name);
  await shareAndWatch(alice, bob);

  await expect(volume(bob.page)).toHaveAttribute("aria-valuenow", "100");
  expect((await videoState(bob.page))?.volume).toBe(1);
  await volume(bob.page).focus();
  await bob.page.keyboard.press("Home");
  await poll(
    () => videoState(bob.page),
    (state) => state?.volume === 0,
    { message: "the video to be silent at 0%" },
  );
  await bob.page.keyboard.press("ArrowRight");
  const raised = await poll(
    () => videoState(bob.page),
    (state) => state !== null && state.volume > 0,
    { message: "the video to get louder" },
  );
  expect(raised?.volume).toBeLessThan(1);
  await bob.page.keyboard.press("End");
  await poll(
    () => videoState(bob.page),
    (state) => state?.volume === 1,
    { message: "the video to be at full volume at 100%" },
  );

  await bob.page.getByRole("button", { name: "Exit viewer" }).click();
  await expect(player(bob.page)).toBeHidden();
  await expect(watchButton(bob.page)).toBeVisible();
  await expect(stopButton(alice.page)).toBeVisible();
  // Watching again works: the share never stopped.
  await watchButton(bob.page).click();
  await poll(
    () => videoState(bob.page),
    (state) => state !== null && state.width > 0 && state.ready >= 2,
    { message: "Bob's video to have a picture the second time" },
  );
});

test("stopping the share clears the sharer's card and the viewer's player and button", async ({ person, testChannel }) => {
  const room = await testChannel("real-share-stop");
  const { alice, bob } = await twoInARoom(person, room.name);
  await shareAndWatch(alice, bob);

  await stopButton(alice.page).click();
  await confirmStop(alice.page).click();
  await expect(shareSettings(alice.page)).toBeVisible();
  await expect(stopButton(alice.page)).toHaveCount(0);
  await expect(alice.page.getByText("Live", { exact: true })).toHaveCount(0);
  await expect(player(bob.page)).toBeHidden();
  await expect(watchButton(bob.page)).toHaveCount(0);
  await expect(bob.page.getByText("Live", { exact: true })).toHaveCount(0);
  expect(await videoState(bob.page)).toBeNull();

  // The room is as it was: sharing again works and shows up for the viewer again.
  await shareSettings(alice.page).click();
  await settingsDialog(alice.page).getByRole("button", { name: "Share screen" }).click();
  await expect(stopButton(alice.page)).toBeVisible();
  await expect(watchButton(bob.page)).toBeVisible();
});

// The other side of these shares is a scripted stand-in, not a TeamSpeak client.
test.describe("screen share with a stand-in client", () => {
  let standIn: StandIn | undefined;
  test.afterEach(async () => {
    await standIn?.leave();
    standIn = undefined;
  });

  const answerSdp = ({ json }: { json: string }): string => {
    const signal = JSON.parse(json) as { cmd: string; args: { answer?: string } };
    return signal.cmd === "answer" ? (signal.args.answer ?? "") : "";
  };

  test("a share from the stand-in is watched in the browser, left and stopped", async ({ server, person, testChannel }) => {
    const room = await testChannel("real-standin-share");
    const alice = await person(0, "share-alice");
    await alice.join(room.name);
    standIn = await StandIn.join(server, room.id, "share-standin");

    await standIn.send("setupstream", {
      name: "Stand-in share",
      type: "3",
      bitrate: "4608",
      accessibility: "1",
      mode: "1",
      viewer_limit: "0",
      audio: "0",
    });
    const own = standIn.clientId;
    const { streamId: id } = await standIn.next("started", (stream) => String(stream.clientId) === own);
    await watchButton(alice.page).click();

    const request = await standIn.next("joinRequest", (notification) => notification.streamId === id);
    const viewer = String(request.clientId);
    await standIn.send("respondjoinstreamrequest", {
      id,
      clid: viewer,
      msg: "",
      offer: await videoOffer(alice.page),
      decision: "1",
    });
    const answer = await standIn.next("signaling", (signal) => answerSdp(signal) !== "");
    expect(answerSdp(answer)).toMatch(/^v=0/);

    await alice.page.getByRole("button", { name: "Exit viewer" }).click();
    await standIn.next("clientLeft", (notification) => String(notification.clientId) === viewer);

    await standIn.send("stopstream", { id, reason: "1" });
    await expect(watchButton(alice.page)).toHaveCount(0);
    expect(alice.session.pageErrors).toEqual([]);
  });

  test("a share from the browser is joined, answered and left by the stand-in", async ({ server, person, testChannel }) => {
    const room = await testChannel("real-standin-watch");
    const { alice, bob } = await twoInARoom(person, room.name);
    standIn = await StandIn.join(server, room.id, "share-standin");
    const own = standIn.clientId;

    await shareAndWatch(alice, bob);
    const stream = await standIn.next("started", (notification) => String(notification.clientId) !== own);
    const id = stream.streamId;
    const publisher = String(stream.clientId);
    const viewers = player(bob.page).getByLabel("Current viewers");
    // The badge shows the count and then the viewers' initials.
    const viewerCount = (count: number) => new RegExp(String.raw`^\s*${count}\D*$`);
    await expect(viewers).toHaveText(viewerCount(1));

    await standIn.send("joinstreamrequest", {
      id,
      clid: publisher,
      msg: "",
      is_remove: "0",
      muted: "0",
      volume: "0",
      hidden: "0",
    });
    const response = await standIn.next("joinResponse", (notification) => notification.streamId === id);
    expect(response.offer).toMatch(/^v=0/);
    await expect(viewers).toHaveText(viewerCount(2));

    // An answer the browser cannot use, so the signal shows on the sharer's page.
    await standIn.send("streamsignaling", { id, clid: publisher, json: JSON.stringify({ cmd: "answer", args: { answer: "v=0" } }) });
    const failure = "The TeamSpeak viewer could not complete direct connection negotiation";
    await expect(alice.page.getByText(failure, { exact: true })).toBeVisible();

    await standIn.send("removeclientfromstream", { id, clid: own, reason: "1" });
    await expect(viewers).toHaveText(viewerCount(1));

    await stopButton(alice.page).click();
    await confirmStop(alice.page).click();
    await standIn.next("stopped", (notification) => notification.streamId === id);
  });
});
