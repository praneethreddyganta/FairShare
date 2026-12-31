// Shows push messages and opens the right screen when one is tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch {
    // fall through to the generic message: browsers require one to be shown
  }
  const jobs = [
    self.registration.showNotification(p.title || "FairShare", {
      body: p.body || "",
      icon: "/icon-192.png",
      tag: p.tag,
      data: { url: p.url || "/" },
    }),
  ];
  // the number on the installed app's icon = stock left (Windows, macOS, iOS)
  if (typeof p.stock === "number" && self.navigator.setAppBadge) jobs.push(self.navigator.setAppBadge(p.stock).catch(() => {}));
  event.waitUntil(Promise.all(jobs));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (open) {
        await open.focus();
        if (open.url !== url) await open.navigate(url);
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
