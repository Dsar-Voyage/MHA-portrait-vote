import { VOTE_API } from './config.js';

const PREFIX = 'mha-portrait-vote:';
const MINUTE = 60000;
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

export function voteStore(characters, render) {
  const picks = new Map();
  const totals = new Map();
  const changed = new Map();
  const failures = new Set();
  let voter, sending = false, readError = false, storageError = false;
  let lastRead = -Infinity, reading = false, timer, revision = 0;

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

  function restore(c) {
    const pick = load(c.id);
    if (pick && Object.hasOwn(c.gens, pick.gen)) picks.set(c.id, pick);
    else picks.delete(c.id);
  }

  voter = load('voter');
  if (!voter) {
    voter = crypto.randomUUID();
    save('voter', voter);
  }
  characters.forEach(restore);

  function choose(c, gen) {
    if (!Object.hasOwn(c.gens, gen)) return;
    if (picks.get(c.id)?.gen !== gen) {
      const pick = {gen, pending: true};
      save(c.id, pick);
      picks.set(c.id, pick);
    }
    failures.delete(c.id);
    render();
    sync();
  }

  // Serialize writes, including rapid changes. Only acknowledge the exact pick sent.
  async function sendPending() {
    if (!storageError) characters.forEach(restore);
    while (true) {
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
        if (!storageError) restore(characters.find(c => c.id === id));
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
    if (!VOTE_API || sending || ![...picks.values()].some(p => p.pending)) return;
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
    if (document.hidden || reading) return;
    const wait = lastRead + MINUTE - performance.now();
    if (wait > 0) {
      timer = setTimeout(poll, wait);
      return;
    }
    lastRead = performance.now();
    reading = true;
    const start = revision;
    try {
      const result = await request(VOTE_API + '?action=tally');
      if (!result.totals || !Object.values(result.totals).every(validTally)) throw new Error('Invalid totals');
      for (const {id} of characters) {
        // A POST completed during the poll may already have fresher counts.
        if ((changed.get(id) || 0) <= start) totals.set(id, result.totals[id]);
      }
      readError = false;
    } catch {
      readError = true;
    } finally {
      reading = false;
      render();
      if (!document.hidden) timer = setTimeout(poll, MINUTE);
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
      characters.forEach(restore);
      render();
    });
    if (!VOTE_API) return;
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('online', retry);
    poll();
    sync();
  }

  function status() {
    const messages = [];
    if (storageError) messages.push('Browser storage is unavailable. Picks may be lost when you leave.');
    if (!VOTE_API) {
      if (!storageError) messages.push('Voting goes live soon! We’ll send your saved picks when you return after launch.');
    } else {
      if (failures.size) messages.push('Couldn’t send all picks. Your selections are still here.');
      else if ([...picks.values()].some(p => p.pending)) messages.push('Sending your picks…');
      if (readError) messages.push('Totals may be out of date. We’ll retry in a minute.');
    }
    return {text: messages.join(' '), retry: failures.size > 0, warning: storageError || readError || failures.size > 0};
  }

  function counts(id) {
    if (VOTE_API) return totals.get(id) || {};
    const local = picks.get(id);
    return local ? {[local.gen]: 1} : {};
  }

  return {picks, choose, counts, start, status, retry};
}
