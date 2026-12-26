import { HttpError } from "../../middleware/errorHandler.js";
import { matches, validatePaper } from "./blueprint.js";
import { chapterKey } from "./profile.js";

// Integral max flow on quota groups -> difficulty levels. Reverse edges let
// scarce groups reclaim capacity from a flexible group, unlike greedy sampling.
function allocate(plan, pools) {
  const source = [], sink = [];
  function connect(from, to, capacity) {
    const forward = { to, capacity }, reverse = { to:from, capacity:0 };
    forward.back = reverse;
    reverse.back = forward;
    from.push(forward);
    to.push(reverse);
    return reverse;
  }
  const levels = new Map();
  const allocation = pools.map((pool, i) => {
    const node = [];
    connect(source, node, plan.groups[i].count);
    const counts = new Map();
    for (const q of pool) {
      const key = plan.levels ? q.difficulty : 0;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return new Map([...counts].map(([key,n]) => {
      if (!levels.has(key)) {
        const level = [];
        levels.set(key, level);
        connect(level,sink,key ? plan.levels[key] || 0 : plan.total);
      }
      return [key,connect(node,levels.get(key),n)];
    }));
  });
  function augment(node, limit, seen) {
    if (node === sink) return limit;
    seen.add(node);
    for (const edge of node) {
      if (!edge.capacity || seen.has(edge.to)) continue;
      const sent = augment(edge.to, Math.min(limit,edge.capacity), seen);
      if (!sent) continue;
      edge.capacity -= sent;
      edge.back.capacity += sent;
      return sent;
    }
    return 0;
  }
  let flow = 0, sent;
  while ((sent = augment(source,plan.total,new Set()))) flow += sent;
  return flow === plan.total ? allocation : null;
}

export function selectPaper(plan, candidates, profile, random = Math.random) {
  const ids = new Set(), contents = new Set();
  const pools = plan.groups.map(() => []);
  for (const q of candidates) {
    if (!q.isActive || !q.contentHash || !plan.exams.includes(q.exam) ||
        !Number.isInteger(q.difficulty) || q.difficulty < 1 || q.difficulty > 5) continue;
    const i = plan.groups.findIndex(group => matches(group,q));
    if (i < 0 || ids.has(String(q._id)) || contents.has(q.contentHash)) continue;
    ids.add(String(q._id));
    contents.add(q.contentHash);
    pools[i].push(q);
  }
  const allocation = allocate(plan,pools);
  if (!allocation) throw new HttpError(422,
    "Not enough distinct active questions for these subject, type and difficulty quotas. Choose another template.",
    "INSUFFICIENT_QUESTIONS");

  const priorities = new Map(profile.chapters.filter(c => c.weak).map(c => [c.key,c.priority]));
  const usage = new Map();
  const paper = [];
  for (const [i,pool] of pools.entries()) {
    const available = pool.map(q => ({
      q, key:chapterKey(q), recent:profile.recent.has(String(q._id)), tie:random(),
      level:allocation[i].get(plan.levels ? q.difficulty : 0)
    }));
    for (let n=0; n<plan.groups[i].count; n++) {
      let best = -1, highest = -Infinity;
      for (const [j,item] of available.entries()) {
        if (!item.level.capacity) continue;
        const weight = 1 + (priorities.get(item.key) || 0) / 25;
        const used = usage.get(item.key) || 0;
        // Reserve coverage for unrepresented chapters, and prefer fresh work.
        // A recently seen weak chapter can still beat a saturated strong one.
        const penalty = item.recent ? (priorities.has(item.key) ? 0.75 : 10) : 0;
        const score = weight / (1 + used) + (used === 0 ? 0.4 : 0) - penalty + item.tie * 0.000001;
        if (score > highest) { highest = score; best = j; }
      }
      const [item] = available.splice(best,1);
      item.level.capacity--;
      usage.set(item.key, (usage.get(item.key) || 0) + 1);
      paper.push(item.q);
    }
  }
  const mix = validatePaper(plan,paper);
  return { paper, mix, usage };
}
