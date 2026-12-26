// Run one revisioned save at a time. Periodic ticks are disposable, but
// section transitions must wait for the preceding revision to settle.
export function createSaveQueue() {
  let tail = null;
  return function enqueue(save, periodic = false) {
    if (periodic && tail) return tail;
    const next = (tail || Promise.resolve()).then(save, save);
    tail = next;
    const release = () => { if (tail === next) tail = null; };
    next.then(release, release);
    return next;
  };
}

export async function saveEvents(cheatQueue, networkQueue, send) {
  // Acknowledge only the prefix included in this request. Events arriving
  // while it is in flight belong to the next save, even on failure.
  const cheatEvents = cheatQueue.slice();
  const networkEvents = networkQueue.slice();
  const result = await send({ cheatEvents, networkEvents });
  cheatQueue.splice(0, cheatEvents.length);
  networkQueue.splice(0, networkEvents.length);
  return result;
}

export function saveBackup(key, backup) {
  try {
    localStorage.setItem(key, JSON.stringify(backup));
    return true;
  } catch {
    // Private browsing or quota errors must not stop server autosave.
    return false;
  }
}
