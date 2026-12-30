import { VOTE_API } from './config.js';
import { finalWinner, isClosed, isVotable, voteStore } from './votes.js';

const $ = selector => document.querySelector(selector);
const page = $('#page');
const hero = $('.hero');
const notice = $('#notice');
const icons = {
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
  open: '<path d="M14 3h7v7m0-7L10 14M10 4H4v16h16v-6"/>',
  sort: '<path d="M7 3v18m-4-4 4 4 4-4m6 4V3m-4 4 4-4 4 4"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  shirt: '<path d="M9 3a3 3 0 0 0 6 0l7 4-3 5-2-1v10H7V11l-2 1-3-5z"/>',
  circle: '<circle cx="12" cy="12" r="9" stroke-dasharray="3.4 3.7"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>'
};
function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">${icons[name]}</svg>`;
}

const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const factionOf = c => c.faction || 'Other';
const generations = outfit => Object.keys(outfit.gens).map(Number);
const hasUnvoted = c => c.outfits.some(o => isVotable(o) && !votes.picks.has(o.id));
const percent = (n, total) => total ? Math.round(n * 100 / total) : 0;
const numberOfVotes = n => n + (n === 1 ? ' vote' : ' votes');
const featured = ['izuku-midoriya', 'katsuki-bakugo', 'ochaco-uraraka', 'shoto-todoroki', 'all-might',
  'tsuyu-asui', 'shota-aizawa', 'eijiro-kirishima', 'momo-yaoyorozu', 'denki-kaminari', 'tenya-iida', 'kyoka-jiro'];
const filters = {search: '', faction: 'All', third: false, outfits: false, unvoted: false, more: false};
const sort = {key: 'votes', direction: -1};
let portraits, outfitFilter = '';
let characters, byId, factions, votes, current, route, rosterScroll = 0, dismissed = false;
let sequence = [], shownWinners;

function image(outfit, gen, size, eager = false) {
  return `<img src="./${escapeText(outfit.gens[gen].img)}-${size}.webp" alt="${escapeText(outfit.name)}, ${escapeText(outfit.label)}, Gen ${gen}"
    width="480" height="640" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
}

function thumbnail(outfit, eager = false) {
  return image(outfit, isClosed() ? winnerOf(outfit) : outfit.gens[2] ? 2 : generations(outfit)[0], 's', eager);
}

function winnerOf(outfit) {
  return finalWinner(outfit.id, generations(outfit), votes.counts(outfit.id)).winner;
}
// Changes when the final count changes any winner.
const winnersKey = () => votes.settled() ? portraits.map(winnerOf).join('') : 'counting';

function stats(outfit) {
  const counts = votes.counts(outfit.id);
  const gens = generations(outfit);
  const total = gens.reduce((n, g) => n + (counts[g] || 0), 0);
  const high = Math.max(...gens.map(g => counts[g] || 0));
  const leaders = gens.filter(g => counts[g] === high);
  const winner = isClosed() ? winnerOf(outfit) : total && leaders.length === 1 ? leaders[0] : 0;
  return {outfit, counts, total, winner, label: winner ? 'Gen ' + winner : total ? 'Tie' : '—'};
}

function renderNotice() {
  if (isClosed()) {
    $('#lead').textContent = 'Voting is closed. See which portrait won for every outfit.';
    $('.progress').hidden = true;
  }
  const status = votes.status();
  notice.className = status.warning ? 'warning' : VOTE_API && status.text && !status.calm && !isClosed() ? 'sending' : '';
  const html = !status.text || (dismissed && !status.warning) ? '' :
    `<div class="wrap">${icon('info')}<span>${status.text}</span>
      ${status.retry ? '<button id="retry">Retry</button>' : ''}
      ${!VOTE_API && !status.warning ? '<button id="dismiss" aria-label="Dismiss notice">' + icon('close') + '</button>' : ''}
    </div>`;
  if (notice.dataset.message !== html) {
    notice.dataset.message = html;
    notice.innerHTML = html;
  }
}
notice.onclick = event => {
  if (event.target.closest('#retry')) votes.retry();
  if (event.target.closest('#dismiss')) {
    dismissed = true;
    renderNotice();
  }
};

function matches() {
  const term = filters.search.trim().toLowerCase();
  return characters.filter(c => (!term || [c.name, ...(c.versions || [])].some(n => n.toLowerCase().includes(term))) &&
    (filters.faction === 'All' || factionOf(c) === filters.faction) &&
    (!filters.third || c.outfits.some(o => o.gens[3])) &&
    (!filters.outfits || c.outfits.length > 1) && (!filters.unvoted || hasUnvoted(c)));
}

function cardBadges(c) {
  const first = c.outfits[0];
  const outfitCount = c.outfits.length > 1 ? `<span class="outfit-count">${c.outfits.length} outfits</span>` : '';
  if (isClosed()) {
    return outfitCount + (isVotable(first) ? `<span class="leader">Gen ${winnerOf(first)} won</span>` : '');
  }
  const voted = c.outfits.some(isVotable) && !hasUnvoted(c) ?
    `<span class="voted" aria-label="All portraits voted on">${icon('check')}</span>` : '';
  if (!isVotable(first)) return outfitCount + voted;
  const {winner, total} = stats(first);
  const pick = votes.picks.get(first.id);
  return `<span class="markers" aria-label="Generations">
    ${generations(first).map(g => `<span class="${pick?.gen === g ? 'picked' : ''}">${g}</span>`).join('')}
    </span>
    ${outfitCount}${voted}
    ${total ? `<span class="leader">${winner ? 'Gen ' + winner + ' leads' : 'Tie'}</span>` : ''}`;
}

function renderCards() {
  sequence = matches();
  $('#count').textContent = sequence.length;
  $('#grid').innerHTML = sequence.map(c => `
    <a class="card" href="#/c/${c.outfits[0].id}">
      <div class="thumb">${thumbnail(c.outfits[0])}<div data-badges="${c.id}">${cardBadges(c)}</div></div>
      <div class="card-title"><span>${escapeText(c.name)}</span>${icon('arrow')}</div>
    </a>`).join('');
  $('#empty').hidden = sequence.length > 0;
}

function renderRoster() {
  page.innerHTML = `
    <div class="tools">
      <h2>Characters <span id="count" aria-live="polite"></span></h2>
      <label class="search">${icon('search')}<input id="search" type="search" placeholder="Search by name…" aria-label="Search by name"></label>
      <button class="toggle" data-filter="third">${icon('layers')}Has Gen 3</button>
      <button class="toggle" data-filter="outfits">${icon('shirt')}Has outfits</button>
      <button class="toggle" data-filter="unvoted">${icon('circle')}Not voted yet</button>
    </div>
    <div class="factions" role="group" aria-label="Filter by faction">
      ${factions.map((f, i) => `<button data-faction="${i}">${escapeText(f)}</button>`).join('')}
      <button id="more">More ${icon('down')}</button>
    </div>
    <div id="grid"></div>
    <div id="empty" hidden><p>No characters match these filters.</p><button class="action" id="reset">Clear filters</button></div>`;
  if (isClosed()) for (const name of ['third', 'unvoted']) {
    filters[name] = false;
    $(`[data-filter="${name}"]`).hidden = true;
  }
  const search = $('#search');
  search.value = filters.search;
  search.oninput = () => {
    filters.search = search.value;
    renderCards();
  };
  function updateChips() {
    for (const button of page.querySelectorAll('[data-filter]')) {
      button.setAttribute('aria-pressed', filters[button.dataset.filter]);
    }
    for (const button of page.querySelectorAll('[data-faction]')) {
      const i = Number(button.dataset.faction);
      const active = filters.faction === factions[i];
      button.hidden = i >= 6 && !filters.more && !active;
      button.setAttribute('aria-pressed', active);
    }
    $('#more').setAttribute('aria-expanded', filters.more);
    $('.factions').classList.toggle('expanded', filters.more);
    $('#more').innerHTML = (filters.more ? 'Less ' : 'More ') + icon('down');
  }
  page.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const {filter, faction} = button.dataset;
    if (filter) filters[filter] = !filters[filter];
    if (faction !== undefined) filters.faction = factions[faction];
    if (button.id === 'more') filters.more = !filters.more;
    if (button.id === 'reset') {
      Object.assign(filters, {search: '', faction: 'All', third: false, outfits: false, unvoted: false});
      search.value = '';
      search.focus();
    }
    updateChips();
    if (button.id !== 'more') renderCards();
  };
  updateChips();
  renderCards();
}

function renderDetail(c, outfit) {
  if (!sequence.includes(c)) sequence = characters;
  const i = sequence.indexOf(c);
  const prev = sequence[(i + sequence.length - 1) % sequence.length];
  const next = sequence[(i + 1) % sequence.length];
  const gens = isClosed() ? [winnerOf(outfit)] : generations(outfit);
  const votable = isVotable(outfit);
  const shortcuts = [
    votable && !isClosed() && `Press ${gens.join(' / ')} to vote`,
    c.outfits.length > 1 && 'Use [ and ] to switch outfits',
    sequence.length > 1 && 'Use ← and → to switch characters'
  ].filter(Boolean).join(' · ');
  page.innerHTML = `
    <div class="pager">
      <a href="#/" class="return">${icon('back')} Characters</a>
      ${sequence.length > 1 ? `
      <a href="#/c/${prev.id}" aria-label="Previous character">${icon('back')} <span>Previous</span></a>
      <span>${i + 1} / ${sequence.length}</span>
      <a href="#/c/${next.id}" aria-label="Next character"><span>Next</span> ${icon('arrow')}</a>` : ''}
    </div>
    <section class="bio">
      <div class="tag">${escapeText(factionOf(c))}</div>
      <h1>${escapeText(c.name)}</h1>
      <p>${escapeText(c.blurb)}</p>
      ${c.versions ? `<p class="versions">Covers all ${c.versions.length} versions of this character in the game: ${c.versions.map(escapeText).join(' · ')}. They share these portraits${isClosed() ? '' : ', so one vote counts for all of them'}.</p>` : ''}
    </section>
    <div class="outfits" role="group" aria-label="Outfits">
      ${c.outfits.map(o => `<a href="#/c/${o.id}" data-outfit="${o.id}" aria-current="${o === outfit ? 'true' : 'false'}">
        ${escapeText(o.label)}${isVotable(o) ? `<span role="img" aria-label="Voted">${icon('check')}</span>` : ''}
      </a>`).join('')}
    </div>
    <div class="compare">
      ${gens.map(g => `
        <section class="panel" data-gen="${g}">
          <div class="panel-heading"><h2>Gen ${g}${isClosed() && votable ? ' won' : ''}</h2><span>Release ${escapeText(outfit.gens[g].release)}</span></div>
          <a href="${escapeText(outfit.gens[g].url)}" target="_blank" rel="noopener noreferrer">
            ${image(outfit, g, 'l')}<span>View original ${icon('open')}</span>
          </a>
          ${votable ? `<div class="ballot">
            <button class="action" data-vote="${g}">Vote Gen ${g}</button>
            <div class="share"></div>
          </div>` : ''}
        </section>`).join('')}
    </div>
    <p class="hint" aria-live="polite" id="selection"></p>
    <p class="shortcuts">${shortcuts}</p>`;
  page.onclick = event => {
    const button = event.target.closest('[data-vote]');
    if (button) votes.choose(outfit, Number(button.dataset.vote));
  };
  updateDetail(outfit);
  const tabs = $('.outfits');
  const active = tabs.querySelector('[aria-current="true"]');
  tabs.scrollLeft = active.offsetLeft + (active.offsetWidth - tabs.clientWidth) / 2;
}

function updateDetail(outfit) {
  for (const check of page.querySelectorAll('[data-outfit] span')) {
    check.hidden = isClosed() || !votes.picks.has(check.parentElement.dataset.outfit);
  }
  if (!isVotable(outfit)) {
    $('#selection').textContent = isClosed() ? 'This outfit has only one version.' : 'Only one version so far, nothing to vote on yet.';
    return;
  }
  const {counts, total, winner} = stats(outfit);
  const closed = isClosed();
  const pick = votes.picks.get(outfit.id);
  for (const g of closed ? [winner] : generations(outfit)) {
    const panel = $(`[data-gen="${g}"]`);
    const count = counts[g] || 0;
    const pct = percent(count, total);
    const selected = pick?.gen === g;
    panel.classList.toggle('selected', selected && !closed);
    const button = panel.querySelector('button');
    button.setAttribute('aria-pressed', selected);
    button.hidden = closed;
    button.innerHTML = selected ? icon('check') + '<span><span class="pick-label">Your pick · </span>Gen ' + g + '</span>' : 'Vote Gen ' + g;
    panel.querySelector('.share').innerHTML = `
      <div><strong>${pct}%</strong> ${numberOfVotes(count)}</div>
      <div class="track"><div style="width:${pct}%"></div></div>`;
  }
  if (closed) {
    const {leaders, high} = finalWinner(outfit.id, generations(outfit), counts);
    $('#selection').textContent = leaders.length > 1 ?
      `${leaders.map(g => 'Gen ' + g).join(' and ')} tied with ${numberOfVotes(high)} each. Gen ${winner} was picked at random.` :
      `Gen ${winner} won with ${high} of ${numberOfVotes(total)}.`;
    return;
  }
  $('#selection').textContent = (pick ? 'You picked Gen ' + pick.gen + '. You can change your vote anytime.' :
    'Choose one portrait. You can change your vote anytime.') + (!VOTE_API ? ' Counts show your local picks.' : '');
}

const columns = [['name','Character'], ['winner','Winner'], ['votes','Votes'], ['split','Vote split']];
function renderResults() {
  const kinds = new Map(portraits.map(o => [o.key, o.label]));
  const closed = isClosed();
  const shown = closed ? columns.filter(([key]) => key !== 'split') : columns;
  page.innerHTML = `
    <div class="results-heading"><h1>${closed ? 'Winners' : 'Results'}</h1>
      <p>${!VOTE_API ? 'Only your local picks are shown. ' : ''}${closed ? 'Voting is closed. Ties were settled by a random draw.' : 'Community totals refresh about once a minute. Ties count as no win.'}</p>
    </div>
    <label class="result-filter">Outfit
      <select id="outfit-filter">
        <option value="">All outfits</option>
        ${[...kinds].map(([key, label]) => `<option value="${key}">${escapeText(label)}</option>`).join('')}
      </select>
    </label>
    <div id="summary"></div>
    <table>
      <thead><tr>${shown.map(([key, title]) => `<th scope="col">${key === 'split' ?
        title : `<button data-sort="${key}">${title} ${icon('sort')}</button>`}</th>`).join('')}</tr></thead>
      <tbody></tbody>
    </table>`;
  const filter = $('#outfit-filter');
  filter.value = outfitFilter;
  filter.onchange = () => {
    outfitFilter = filter.value;
    updateResults();
  };
  page.onclick = event => {
    const button = event.target.closest('[data-sort]');
    if (!button) return;
    const key = button.dataset.sort;
    sort.direction = sort.key === key ? -sort.direction : key === 'votes' ? -1 : 1;
    sort.key = key;
    updateResults();
  };
  updateResults();
}

function updateResults() {
  const closed = isClosed();
  const rows = portraits.filter(o => !outfitFilter || o.key === outfitFilter).map(stats);
  $('#summary').innerHTML = [1, 2, 3].map(g => {
    const n = rows.reduce((sum, r) => sum + (r.counts[g] || 0), 0);
    const wins = rows.filter(r => r.winner === g).length;
    return `<section data-gen="${g}"><h2>Gen ${g}</h2>${closed ? `<strong>Won ${wins}</strong><div>portrait${wins === 1 ? '' : 's'}</div>` :
      `<strong>${numberOfVotes(n)}</strong>
      <div>Leading on ${wins}<span> portrait${wins === 1 ? '' : 's'}</span></div>`}</section>`;
  }).join('');
  for (const button of page.querySelectorAll('[data-sort]')) {
    const active = button.dataset.sort === sort.key;
    button.parentElement.setAttribute('aria-sort', active ? sort.direction === 1 ? 'ascending' : 'descending' : 'none');
    button.querySelector('svg').outerHTML = icon(active ? 'down' : 'sort');
  }
  rows.sort((a,b) => {
    const byName = a.outfit.name.localeCompare(b.outfit.name);
    const diff = sort.key === 'name' ? byName : sort.key === 'votes' ? a.total - b.total : a.label.localeCompare(b.label);
    return diff * sort.direction || byName;
  });
  $('tbody').innerHTML = rows.map(({outfit, label, counts, total}) => `<tr>
    <th scope="row"><a href="#/c/${outfit.id}">${escapeText(outfit.name)}<small>${escapeText(outfit.label)}</small></a></th>
    <td>${label}</td><td>${total}</td>
    ${closed ? '' : `<td><div class="split">${generations(outfit).map(g => {
      const n = counts[g] || 0;
      return `<span data-gen="${g}" title="Gen ${g} · ${numberOfVotes(n)}">G${g} <b>${percent(n,total)}%</b></span>`;
    }).join('')}</div></td>`}</tr>`).join('');
}

function refresh() {
  renderNotice();
  if (isClosed()) {
    if (winnersKey() !== shownWinners) navigate();
    return;
  }
  $('#voted').textContent = votes.picks.size;
  $('#progress').value = votes.picks.size;
  if (current) updateDetail(current);
  else if (route === 'results') updateResults();
  else if (filters.unvoted) renderCards();
  else for (const badge of page.querySelectorAll('[data-badges]')) {
    badge.innerHTML = cardBadges(byId.get(badge.dataset.badges));
  }
}

function renderStrip() {
  const html = ['izuku-midoriya', 'katsuki-bakugo', 'shoto-todoroki'].map(id =>
    `<a href="#/c/${id}">${thumbnail(byId.get(id).outfits[0], true)}</a>`).join('');
  const strip = $('.strip');
  if (strip.dataset.html === html) return;
  strip.dataset.html = html;
  strip.innerHTML = html;
}

function navigate() {
  const previous = route;
  if (previous === 'home') rosterScroll = window.scrollY;
  const hash = location.hash;
  const [id, key] = hash.slice(4).split('/');
  const c = hash.startsWith('#/c/') ? byId.get(id) : null;
  const switchingOutfits = c?.outfits.includes(current);
  current = c ? c.outfits.find(o => o.key === key) || c.outfits[0] : null;
  route = current ? 'detail' : hash === '#/results' ? 'results' : 'home';
  document.title = (current ? current.name + ' · ' + current.label + ' | ' : route === 'results' ? 'Results | ' : '') + 'MHA: Your Story — Portrait Vote';
  $('#home-link').setAttribute('aria-current', route === 'results' ? 'false' : 'page');
  $('#results-link').setAttribute('aria-current', route === 'results' ? 'page' : 'false');
  hero.hidden = route !== 'home';
  shownWinners = isClosed() ? winnersKey() : undefined;
  if (shownWinners === 'counting') {
    page.onclick = null;
    page.innerHTML = '<p>Counting the winners…</p>';
    renderNotice();
    return;
  }
  renderStrip();
  if (current) renderDetail(c, current);
  else if (route === 'results') {
    sequence = characters;
    renderResults();
  } else renderRoster();
  renderNotice();
  if (switchingOutfits) {
    $('.outfits [aria-current="true"]').focus({preventScroll: true});
    return;
  }
  if (previous) $('#main').focus({preventScroll: true});
  window.scrollTo(0, route === 'home' && previous === 'detail' ? rosterScroll : 0);
}

async function init() {
  const response = await fetch('./data/characters.json');
  if (!response.ok) throw new Error('Catalog unavailable');
  const data = await response.json();
  byId = new Map(data.characters.map(c => [c.id, c]));
  // The original Dark Shadow bio and portraits belong to the Festival Arc entry.
  const festival = byId.get('dark-shadow-festival-arc');
  if (festival && !byId.has('dark-shadow')) {
    festival.previousId = 'dark-shadow';
    byId.set(festival.previousId, festival);
  }
  characters = [...featured.map(id => byId.get(id)).filter(Boolean), ...data.characters.filter(c => !featured.includes(c.id))];
  for (const c of characters) {
    c.outfits = c.outfits.map(o => ({...o, id: c.id + '/' + o.key, name: c.name}));
  }
  portraits = characters.flatMap(c => c.outfits).filter(isVotable);
  factions = [...new Set(['All', 'U.A. Faculty and Students', 'League of Villains', 'Shie Hassaikai',
    'Shiketsu Academy', 'Other', ...characters.map(factionOf).sort()])];
  votes = voteStore(characters, refresh);
  $('#total').textContent = portraits.length;
  $('#progress').max = portraits.length;
  $('#voted').textContent = votes.picks.size;
  $('#progress').value = votes.picks.size;
  history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', navigate);
  window.addEventListener('keydown', e => {
    if (!current || shownWinners === 'counting' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
    if (/^[123]$/.test(e.key) && isVotable(current)) votes.choose(current, Number(e.key));
    if (e.key === '[' || e.key === ']') {
      const tabs = $('.outfits');
      const active = tabs.querySelector('[aria-current="true"]');
      if (e.key === '[') (active.previousElementSibling || tabs.lastElementChild).click();
      else (active.nextElementSibling || tabs.firstElementChild).click();
    }
    if (e.key === 'ArrowLeft') $('[aria-label="Previous character"]')?.click();
    if (e.key === 'ArrowRight') $('[aria-label="Next character"]')?.click();
  });
  navigate();
  votes.start();
}

init().catch(() => {
  page.innerHTML = '<p>Couldn’t load the portrait archive. Please reload the page.</p>';
});
