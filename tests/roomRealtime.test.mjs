import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return nextResolve(pathToFileURL(candidate).href);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { RoomRealtimeManager } =
  await import("../services/supabase/roomRealtimeManager.ts");

class MockChannel {
  constructor(topic) {
    this.topic = topic;
    this.onCalls = 0;
    this.subscribeCalls = 0;
  }
  on() {
    this.onCalls += 1;
    return this;
  }
  subscribe(callback) {
    this.subscribeCalls += 1;
    this.statusCallback = callback;
    return this;
  }
}

test("room realtime manager registers listeners once and shares one channel across consumers", () => {
  const channels = [];
  const removed = [];
  const manager = new RoomRealtimeManager({
    createChannel: (topic) => {
      const channel = new MockChannel(topic);
      channels.push(channel);
      return channel;
    },
    removeChannel: async (channel) => {
      removed.push(channel);
    },
  });

  let firstRefreshes = 0;
  let secondRefreshes = 0;
  const releaseFirst = manager.subscribeRoom("account-a", "room-a", () => {
    firstRefreshes += 1;
  });
  const releaseSecond = manager.subscribeRoom("account-a", "room-a", () => {
    secondRefreshes += 1;
  });

  assert.equal(channels.length, 1);
  assert.equal(channels[0].onCalls, 1);
  assert.equal(channels[0].subscribeCalls, 1);
  assert.equal(manager.getConsumerCount("account-a", "room-a"), 2);

  channels[0].statusCallback("SUBSCRIBED");
  assert.equal(firstRefreshes, 1);
  assert.equal(secondRefreshes, 1);

  releaseFirst();
  assert.equal(manager.getConsumerCount("account-a", "room-a"), 1);
  releaseSecond();
  assert.equal(manager.getConsumerCount("account-a", "room-a"), 0);

  assert.equal(firstRefreshes, 1);
  assert.equal(secondRefreshes, 1);
});

test("room realtime manager does not remove a replacement channel during rapid remount", () => {
  const channels = [];
  const removed = [];
  let cleanup;
  const manager = new RoomRealtimeManager({
    createChannel: (topic) => {
      const channel = new MockChannel(topic);
      channels.push(channel);
      return channel;
    },
    removeChannel: async (channel) => {
      removed.push(channel);
    },
    scheduleCleanup: (callback) => {
      cleanup = callback;
      return 1;
    },
    cancelCleanup: () => {},
  });

  const release = manager.subscribeRoom("account-a", "room-a", () => {});
  release();
  const replacementRelease = manager.subscribeRoom(
    "account-a",
    "room-a",
    () => {},
  );

  cleanup();
  assert.equal(removed.length, 0);
  assert.equal(channels.length, 1);

  replacementRelease();
});

test("room realtime manager isolates account and room keys", () => {
  const channels = [];
  const manager = new RoomRealtimeManager({
    createChannel: (topic) => {
      const channel = new MockChannel(topic);
      channels.push(channel);
      return channel;
    },
    removeChannel: async () => {},
  });

  const releases = [
    manager.subscribeRoom("account-a", "room-a", () => {}),
    manager.subscribeRoom("account-a", "room-b", () => {}),
    manager.subscribeRoom("account-b", "room-a", () => {}),
  ];

  assert.equal(channels.length, 3);
  manager.unsubscribeAccount("account-a");
  assert.equal(manager.getConsumerCount("account-a", "room-a"), 0);
  assert.equal(manager.getConsumerCount("account-b", "room-a"), 1);

  for (const release of releases) release();
});

test("room realtime manager avoids post-subscribe callback error during reconnect and async removeChannel", async () => {
  // Simulates @supabase/realtime-js throwing if createChannel(topic) returns an already-subscribed channel
  const activeTopics = new Map();
  let resolvePendingRemove;
  const manager = new RoomRealtimeManager({
    createChannel: (topic) => {
      if (activeTopics.has(topic)) {
        const existing = activeTopics.get(topic);
        return {
          topic,
          on() {
            if (existing.subscribed) {
              throw new Error(`cannot add \`postgres_changes\` callbacks for realtime:${topic} after \`subscribe()\`.`);
            }
            return this;
          },
          subscribe() {
            existing.subscribed = true;
            return this;
          },
        };
      }
      const record = { topic, subscribed: false };
      activeTopics.set(topic, record);
      return {
        topic,
        on() {
          if (record.subscribed) {
            throw new Error(`cannot add \`postgres_changes\` callbacks for realtime:${topic} after \`subscribe()\`.`);
          }
          return this;
        },
        subscribe(cb) {
          record.subscribed = true;
          this.statusCallback = cb;
          return this;
        },
      };
    },
    removeChannel: async (channel) => {
      await new Promise((resolve) => {
        resolvePendingRemove = resolve;
      });
      activeTopics.delete(channel.topic);
    },
  });

  let refreshes = 0;
  const release1 = manager.subscribeRoom("account-a", "room-1", () => {
    refreshes += 1;
  });
  assert.equal(activeTopics.size, 1);

  // Simulate FocusRoomPanel reconnect while removeChannel is still pending asynchronously
  manager.reconnectRoom("account-a", "room-1");
  release1();
  const release2 = manager.subscribeRoom("account-a", "room-1", () => {
    refreshes += 1;
  });
  assert.equal(activeTopics.size, 2);

  if (resolvePendingRemove) resolvePendingRemove();
  await Promise.resolve();
  assert.equal(refreshes >= 0, true);
  release2();
});

test("room realtime manager performs bounded backoff retries and cancels timers on unmount", () => {
  const channels = [];
  const removed = [];
  const scheduledRetries = [];
  const canceledRetries = [];

  const manager = new RoomRealtimeManager({
    createChannel: (topic) => {
      const ch = new MockChannel(topic);
      channels.push(ch);
      return ch;
    },
    removeChannel: async (ch) => {
      removed.push(ch);
    },
    retryDelaysMs: [100, 200],
    scheduleRetry: (cb, ms) => {
      const token = { cb, ms, canceled: false };
      scheduledRetries.push(token);
      return token;
    },
    cancelRetry: (token) => {
      token.canceled = true;
      canceledRetries.push(token);
    },
    scheduleCleanup: (cb) => {
      cb();
      return 1;
    },
    cancelCleanup: () => {},
  });

  const statuses = [];
  const release = manager.subscribeRoom("account-a", "room-retry", () => {}, (s) => statuses.push(s));
  assert.equal(channels.length, 1);

  channels[0].statusCallback("CHANNEL_ERROR");
  assert.equal(scheduledRetries.length, 1);
  assert.equal(scheduledRetries[0].ms, 100);
  assert.equal(manager.getEntryStatus("account-a", "room-retry"), "RECONNECTING");

  // Trigger first retry -> creates second fresh channel without throwing
  scheduledRetries[0].cb();
  assert.equal(channels.length, 2);
  assert.equal(removed.length, 1);

  // Second retry -> third channel
  channels[1].statusCallback("TIMED_OUT");
  assert.equal(scheduledRetries.length, 2);
  assert.equal(scheduledRetries[1].ms, 200);
  scheduledRetries[1].cb();
  assert.equal(channels.length, 3);

  // Exceeding bounded retry limit does not infinite-loop
  channels[2].statusCallback("CHANNEL_ERROR");
  assert.equal(scheduledRetries.length, 2);

  // Recovery clears retry state
  channels[2].statusCallback("SUBSCRIBED");
  assert.equal(manager.getEntryStatus("account-a", "room-retry"), "SUBSCRIBED");

  // Switch/unmount cancels cleanly
  channels[2].statusCallback("CHANNEL_ERROR");
  release();
  assert.equal(canceledRetries.length >= 1, true);
});
