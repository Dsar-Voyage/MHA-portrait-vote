import { CLOSES, VOTE_API } from './config.js';

const PREFIX = 'mha-portrait-vote:';
const MINUTE = 60000;
export const isVotable = outfit => Object.keys(outfit.gens).length >= 2;
export const isClosed = () => Date.now() >= CLOSES;

// Ties are settled by a draw. Seeding it with the outfit ID gives every visitor the same result.
function draw(id, options) {
  let h = 2166136261;
  for (const char of 'mha-vote-2026-12-29:' + id) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ h >>> 16, 2246822507);
  h = Math.imul(h ^ h >>> 13, 3266489909);
  return options[((h ^ h >>> 16) >>> 0) % options.length];
}

export function finalWinner(id, gens, counts) {
  const high = Math.max(...gens.map(g => counts[g] || 0));
  const leaders = gens.filter(g => (counts[g] || 0) === high);
  return {winner: leaders.length === 1 ? leaders[0] : draw(id, leaders), leaders, high};
}

const validTally = tally => tally && [1, 2, 3].every(g => Number.isSafeInteger(tally[g]) && tally[g] >= 0);

async function request(url, options = {}) {
  const response = await fetch(url, {
    cache: 'no-store', credentials: 'omit', ...options,
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Request failed');
  const data = await response.json();
  if (data.error) throw new Error('API error');
  return data;
}

// The last minute to vote: "December 29, 11:59 PM" is clearer than "December 30, 12:00 AM".
const closing = new Date(CLOSES - MINUTE).toLocaleString('en-US',
  {weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'});

export function voteStore(characters, render) {
  const outfits = characters.flatMap(c => c.outfits).filter(isVotable);
  const picks = new Map();
  const totals = new Map();
  const changed = new Map();
  const failures = new Set();
  let voter, sending = false, readError = false, storageError = false;
  let lastRead = -Infinity, reading = false, timer, revision = 0, final = false, settled = false;

  function save(key, data) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(data));
    } catch {
      storageError = true;
    }
  }

  function load(key) {
    try {
      return JSON.parse(localStorage.getItem(PREFIX + key));
    } catch {
      storageError = true;
      return null;
    }
  }

  function restore({id, gens}) {
    const pick = load(id);
    if (pick && Object.hasOwn(gens, pick.gen)) picks.set(id, pick);
    else picks.delete(id);
  }

  voter = load('voter');
  if (!voter) {
    voter = crypto.randomUUID();
    save('voter', voter);
  }

  function migrate(id, target) {
    const old = load(id);
    if (!old || !Object.hasOwn(target.gens, old.gen)) return;
    // Never replace a newer outfit pick or discard the old key if saving failed.
    if (!picks.has(target.id)) {
      const pick = {gen: old.gen, pending: true};
      save(target.id, pick);
      picks.set(target.id, pick);
    }
    if (!storageError) {
      try {
        localStorage.removeItem(PREFIX + id);
      } catch {
        storageError = true;
      }
    }
  }

  outfits.forEach(restore);
  for (const c of characters) {
    const target = c.outfits.find(o => o.key === 'main') || c.outfits[0];
    if (!isVotable(target)) continue;
    migrate(c.id, target);
    if (c.previousId) migrate(c.previousId, target);
  }

  function choose(outfit, gen) {
    const {id, gens} = outfit;
    if (isClosed() || !isVotable(outfit) || !Object.hasOwn(gens, gen)) return;
    if (picks.get(id)?.gen !== gen) {
      const pick = {gen, pending: true};
      save(id, pick);
      picks.set(id, pick);
    }
    failures.delete(id);
    render();
    sync();
  }

  // Serialize writes, including rapid changes. Only acknowledge the exact pick sent.
  async function sendPending() {
    if (!storageError) outfits.forEach(restore);
    while (!isClosed()) {
      const next = [...picks].find(([id, pick]) => pick.pending && !failures.has(id));
      if (!next) return;
      const [id, pick] = next;
      try {
        const result = await request(VOTE_API, {
          method: 'POST',
          headers: {'Content-Type': 'text/plain'},
          body: JSON.stringify({voter, character: id, gen: pick.gen})
        });
        if (result.character !== id || !validTally(result.tally)) throw new Error('Invalid tally');
        totals.set(id, result.tally);
        changed.set(id, ++revision);
        if (!storageError) restore(outfits.find(o => o.id === id));
        const current = picks.get(id);
        if (current?.gen === pick.gen) {
          current.pending = false;
          save(id, current);
        }
      } catch {
        failures.add(id);
        // Pause the queue when the service may be unavailable.
        render();
        return;
      }
      render();
    }
  }

  async function sync() {
    if (!VOTE_API || isClosed() || sending || ![...picks.values()].some(p => p.pending)) return;
    sending = true;
    try {
      if (navigator.locks) await navigator.locks.request(PREFIX + 'sync', sendPending);
      else await sendPending();
    } finally {
      sending = false;
      render();
    }
  }

  async function poll() {
    clearTimeout(timer);
    if (document.hidden || reading || final) return;
    const wait = lastRead + MINUTE - performance.now();
    if (wait > 0) {
      timer = setTimeout(poll, wait);
      return;
    }
    lastRead = performance.now();
    reading = true;
    const start = revision, closed = isClosed();
    try {
      // Saved once voting ends, so a late request can't change the results.
      const saved = closed && await request('./data/final-results.json').catch(() => null);
      const result = saved || await request(VOTE_API + '?action=tally');
      if (!result.totals || !Object.values(result.totals).every(validTally)) throw new Error('Invalid totals');
      for (const {id} of outfits) {
        // A POST completed during the poll may already have fresher counts.
        if ((changed.get(id) || 0) <= start) totals.set(id, result.totals[id]);
      }
      readError = false;
      final = !!saved;
      settled = closed;
    } catch {
      readError = true;
    } finally {
      reading = false;
      render();
      // Voting may have closed while this request was running.
      if (!document.hidden) timer = setTimeout(poll, lastRead === -Infinity ? 0 : MINUTE);
    }
  }

  function retry() {
    failures.clear();
    sync();
    render();
  }

  function start() {
    window.addEventListener('storage', event => {
      if (!event.key?.startsWith(PREFIX)) return;
      outfits.forEach(restore);
      render();
    });
    if (!VOTE_API) return;
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('online', retry);
    poll();
    sync();
    const left = CLOSES - Date.now();
    // Timers over 24.8 days fire at once.
    if (left > 0 && left < 2 ** 31) setTimeout(() => {
      lastRead = -Infinity;
      render();
      poll();
    }, left);
  }

  function status() {
    const messages = [];
    if (storageError) messages.push('Browser storage is unavailable. Picks may be lost when you leave.');
    if (!VOTE_API) {
      if (!storageError) messages.push('Voting goes live soon! We’ll send your saved picks when you return after launch.');
    } else if (isClosed()) {
      messages.push(settled ? 'Voting is closed. Here are the winners! Check the world’s page for the latest update.' : 'Voting is closed. Counting the winners…');
      if (readError) messages.push('Totals may be out of date. We’ll retry in a minute.');
      return {text: messages.join(' '), retry: false, warning: storageError || readError};
    } else {
      if (failures.size) messages.push('Couldn’t send all picks. Your selections are still here.');
      else if ([...picks.values()].some(p => p.pending)) messages.push('Sending your picks…');
      if (readError) messages.push('Totals may be out of date. We’ll retry in a minute.');
      if (!messages.length) return {text: 'Voting closes ' + closing + '.', retry: false, warning: false, calm: true};
    }
    return {text: messages.join(' '), retry: failures.size > 0, warning: storageError || readError || failures.size > 0};
  }

  function counts(id) {
    if (VOTE_API) return totals.get(id) || {};
    const local = picks.get(id);
    return local ? {[local.gen]: 1} : {};
  }

  return {picks, choose, counts, start, status, retry, settled: () => settled};
}
