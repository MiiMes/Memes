const MAX_COLLABORATION_CLOCK = 1_000_000_000_000;

export function isNewerCollaborationStamp(next, current) {
  if (
    !next ||
    !Number.isSafeInteger(next.clock) ||
    next.clock < 0 ||
    next.clock > MAX_COLLABORATION_CLOCK ||
    typeof next.actor !== "string" ||
    !next.actor.length ||
    next.actor.length > 100
  ) {
    return false;
  }
  if (!current) return true;
  if (next.clock !== current.clock) return next.clock > current.clock;
  return next.actor > current.actor;
}
