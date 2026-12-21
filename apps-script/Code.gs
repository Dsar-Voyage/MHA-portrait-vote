const CATALOG = 'https://dsar-voyage.github.io/MHA-portrait-vote/data/characters.json';
const TALLY_KEY = 'tally-v2';
const HEADERS = ['voter', 'character', 'gen', 'updated'];

// Run once in the bound script editor. Web app calls have no active sheet.
// Running it again is safe: it also makes the script reload the portrait list now instead of within six hours.
function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName('votes') || book.insertSheet('votes');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 4).setValues([HEADERS]);
    sheet.setFrozenRows(1);
  } else if (sheet.getRange(1, 1, 1, 4).getValues()[0].join() !== HEADERS.join()) {
    throw new Error('The votes sheet already has different headers.');
  }
  PropertiesService.getScriptProperties().setProperty('book', book.getId());
  CacheService.getScriptCache().removeAll([TALLY_KEY, 'generations-v2']);
}

function votesSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('book');
  return SpreadsheetApp.openById(id).getSheetByName('votes');
}

function generations_() {
  const cache = CacheService.getScriptCache();
  const key = 'generations-v2';
  const stored = cache.get(key);
  if (stored) return JSON.parse(stored);
  const data = JSON.parse(UrlFetchApp.fetch(CATALOG).getContentText());
  const gens = {};
  for (const c of data.characters) {
    for (const outfit of c.outfits) {
      gens[c.id + '/' + outfit.key] = Object.keys(outfit.gens).map(Number);
    }
  }
  if (!Object.keys(gens).length) throw new Error('Empty catalog');
  cache.put(key, JSON.stringify(gens), 21600);
  return gens;
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function locked_(work) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

function emptyCounts_() {
  return {1: 0, 2: 0, 3: 0};
}

function validChoice_(catalog, id, gen) {
  return Object.prototype.hasOwnProperty.call(catalog, id) && catalog[id].length >= 2 && catalog[id].includes(gen);
}

function doPost(e) {
  let vote;
  try {
    vote = JSON.parse(e.postData.contents);
  } catch (_) {
    return json_({error: 'Expected JSON'});
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!vote || typeof vote.voter !== 'string' || !uuid.test(vote.voter) ||
      typeof vote.character !== 'string' || ![1, 2, 3].includes(vote.gen)) {
    return json_({error: 'Invalid vote'});
  }
  const {character, gen} = vote;
  const voter = vote.voter.toLowerCase();
  try {
    const catalog = generations_();
    if (!validChoice_(catalog, character, gen)) {
      return json_({error: 'Unknown outfit or generation'});
    }
    return locked_(() => {
      const sheet = votesSheet_();
      const rows = sheet.getDataRange().getValues();
      const tally = emptyCounts_();
      let target = rows.length + 1;
      for (let i = 1; i < rows.length; i++) {
        const [who, id, choice] = rows[i];
        if (id !== character) continue;
        if (who === voter) target = i + 1;
        else if (validChoice_(catalog, id, choice)) tally[choice]++;
      }
      tally[gen]++;
      const now = new Date();
      sheet.getRange(target, 1, 1, 4).setValues([[voter, character, gen, now]]);
      SpreadsheetApp.flush();
      CacheService.getScriptCache().remove(TALLY_KEY);
      return json_({character, tally, updated: now.toISOString()});
    });
  } catch (_) {
    return json_({error: 'Could not confirm vote. Please retry.'});
  }
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.action !== 'tally') {
    return json_({error: 'Expected action=tally'});
  }
  try {
    const cache = CacheService.getScriptCache();
    const hit = cache.get(TALLY_KEY);
    if (hit) return json_(JSON.parse(hit));
    // Serialize cache fills with writes so stale totals cannot be cached after a vote.
    return locked_(() => {
      const cached = cache.get(TALLY_KEY);
      if (cached) return json_(JSON.parse(cached));
      const catalog = generations_();
      const rows = votesSheet_().getDataRange().getValues();
      const totals = {};
      for (let i = 1; i < rows.length; i++) {
        const [, id, choice] = rows[i];
        if (!validChoice_(catalog, id, choice)) continue;
        if (!totals[id]) totals[id] = emptyCounts_();
        totals[id][choice]++;
      }
      const result = {updated: new Date().toISOString(), totals};
      cache.put(TALLY_KEY, JSON.stringify(result), 60);
      return json_(result);
    });
  } catch (_) {
    return json_({error: 'Could not load totals. Please retry.'});
  }
}
