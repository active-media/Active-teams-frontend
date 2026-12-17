/** Invalidate the shared people caches and tell other screens to reload them. */
export function notifyPeopleUpdated() {
  if (typeof window === "undefined") return;

  window.globalCacheTimestamp = 0;
  window.dailyTasksPeopleCacheTimestamp = 0;

  window.dispatchEvent(new CustomEvent("peopleUpdated"));
}
