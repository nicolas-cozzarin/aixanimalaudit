// Reads the four CSV files in data/ and builds the summary and the tables.
// Everything shown comes from the CSV files. Nothing about a lab is written here.

const RISKS = [
  { id: 'non_human_welfare', name: 'Non-human welfare' },
  { id: 'model_welfare', name: 'Model welfare' },
  { id: 'environment', name: 'Environment' },
  { id: 'democratic_processes', name: 'Democratic processes' },
];

// Each lab gets one level per risk in each group (D33 in the source repository's decisions).
// The id is also the id of the element in index.html that holds the table.
const GROUPS = [
  {
    id: 'risk_documents',
    name: 'Risk documents',
    types: ['framework', 'sb53_framework', 'framework_summary', 'model_report_summary', 'system_card'],
  },
  {
    id: 'behaviour_rules',
    name: 'Behaviour rules',
    types: ['usage_policy', 'model_spec'],
  },
];

// Searched, but counted in neither group.
const NOT_COUNTED = ['eu_training_data_summary', 'eu_model_documentation_form'];

const LEVEL_NAMES = ['Not mentioned', 'Listed', 'Explained', 'Assessed', 'Reported and acted on'];

const ANIMAL_GROUPS = {
  fish: 'fish',
  crustaceans: 'shrimp and other crustaceans',
  cephalopods: 'cephalopods such as octopus',
  insects: 'insects',
  other_invertebrates: 'other sentient or probably sentient invertebrates',
  other_aquatic_animals: 'other sentient aquatic animals',
  domestic_animals: 'domestic animals (pets)',
};

const DOC_TYPE_NAMES = {
  framework: 'framework',
  framework_summary: 'framework summary',
  sb53_framework: 'SB 53 framework',
  model_report_summary: 'model report summary',
  system_card: 'system card',
  model_spec: 'model spec',
  usage_policy: 'usage policy',
  eu_training_data_summary: 'EU training data summary',
  eu_model_documentation_form: 'EU model documentation form',
};

const COLUMNS = {
  labs: ['lab', 'name', 'signatory', 'order'],
  documents: ['doc_id', 'lab', 'doc_type', 'title', 'url', 'published', 'accessed', 'sha256',
    'wayback_url', 'pages', 'file', 'confirmed', 'note'],
  scores: ['lab', 'doc_id', 'title', 'risk', 'score', 'quote', 'page', 'url', 'note', 'context',
    'context_page', 'sentience', 'animal_groups', 'checked_on'],
  extraQuotes: ['doc_id', 'risk', 'quote', 'page', 'note'],
};

const WIDE = window.matchMedia('(min-width: 50rem)');
const HOVER = window.matchMedia('(hover: hover)');

const details = document.getElementById('details');
const detailsHome = document.getElementById('scorecard');
const cellOf = new WeakMap();
let open = { td: null, pinned: false };
let focusingButton = false;

start();

async function start() {
  try {
    const [labRows, docRows, scoreRows, extraRows] = await Promise.all([
      loadCsv('data/labs.csv', COLUMNS.labs),
      loadCsv('data/documents.csv', COLUMNS.documents),
      loadCsv('data/scores.csv', COLUMNS.scores),
      loadCsv('data/extra_quotes.csv', COLUMNS.extraQuotes),
    ]);
    const model = buildModel(labRows, docRows, scoreRows, extraRows);
    renderHeadline(model);
    renderScorecards(model);
  } catch (error) {
    console.error(error);
    document.getElementById('headline').replaceChildren(
      el('tr', {}, el('td', { colspan: GROUPS.length + 1 }, 'No data to show.')));
    detailsHome.replaceChildren(el('p', { class: 'error' },
      'The data could not be loaded, so the tables cannot be shown.'));
  }
}

// ---- CSV ----

async function loadCsv(path, columns) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  const rows = parseCsv(await response.text());
  const header = (rows[0] || []).map(name => name.trim());
  const missing = columns.filter(name => !header.includes(name));
  if (missing.length) console.warn(`${path}: missing columns ${missing.join(', ')}. They are read as empty.`);
  return rows.slice(1)
    .filter(row => row.some(field => field.trim() !== ''))
    .map(row => {
      const record = Object.fromEntries(columns.map(name => [name, '']));
      header.forEach((name, i) => { record[name] = (row[i] || '').trim(); });
      return record;
    });
}

// RFC 4180: fields may be wrapped in double quotes and then hold commas, line breaks
// and doubled double quotes. The real scores.csv starts with a byte order mark.
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map(r => r.map(f => f.replace(/\r\n?/g, '\n')));
}

// ---- Data model ----

function isIgnored(doc) {
  return doc.doc_type === 'pilot' || /^not (used|scored)/i.test(doc.note);
}

function buildModel(labRows, docRows, scoreRows, extraRows) {
  const sortKey = lab => (Number.isFinite(lab.order) ? lab.order : Infinity);
  const labs = labRows
    .filter(row => row.lab)
    .map((row, index) => ({
      id: row.lab,
      name: row.name || row.lab,
      signatory: row.signatory.toLowerCase() === 'yes',
      order: Number.parseFloat(row.order),
      index,
      docs: [],
      rows: [],
    }))
    .sort((a, b) => (b.signatory - a.signatory) || (sortKey(a) - sortKey(b)) || (a.index - b.index));
  const labById = new Map(labs.map(lab => [lab.id, lab]));

  const docs = new Map();
  docRows.forEach((row, index) => {
    if (!row.doc_id) return;
    const doc = { ...row, index, ignored: isIgnored(row), found: row.url !== '' };
    docs.set(doc.doc_id, doc);
    if (doc.ignored) return;
    const lab = labById.get(doc.lab);
    if (!lab) {
      console.warn(`documents.csv: lab "${doc.lab}" of "${doc.doc_id}" is not in labs.csv. Row skipped.`);
      return;
    }
    if (!NOT_COUNTED.includes(doc.doc_type) && !GROUPS.some(group => group.types.includes(doc.doc_type))) {
      console.warn(`documents.csv: type "${doc.doc_type}" of "${doc.doc_id}" is in no group, so it is not counted.`);
    }
    lab.docs.push(doc);
  });

  let lastChecked = '';
  for (const row of scoreRows) {
    const doc = docs.get(row.doc_id);
    if (doc && doc.ignored) continue;
    const lab = labById.get(row.lab);
    const problem =
      !lab ? `lab "${row.lab}" is not in labs.csv` :
      !doc ? `document "${row.doc_id}" is not in documents.csv` :
      doc.lab !== row.lab ? `document "${row.doc_id}" belongs to lab "${doc.lab}"` :
      !doc.found ? `document "${row.doc_id}" has no url, so it was not searched` :
      !RISKS.some(risk => risk.id === row.risk) ? `unknown risk "${row.risk}"` :
      !/^[0-4]$/.test(row.score) ? `score "${row.score}" is not a whole number from 0 to 4` :
      '';
    if (problem) {
      console.warn(`scores.csv: ${problem}. Row skipped.`, row);
      continue;
    }
    lab.rows.push({ ...row, score: Number(row.score), doc, related: relatedQuotes(row, extraRows) });
    if (/^\d{4}-\d{2}-\d{2}$/.test(row.checked_on) && row.checked_on > lastChecked) {
      lastChecked = row.checked_on;
    }
  }

  const scored = new Set(scoreRows.map(row => `${row.doc_id} ${row.risk}`));
  for (const row of extraRows) {
    if (!scored.has(`${row.doc_id} ${row.risk}`)) {
      console.warn(`extra_quotes.csv: no level for "${row.doc_id}" and "${row.risk}". Row skipped.`, row);
    }
  }

  for (const lab of labs) {
    lab.groups = {};
    for (const group of GROUPS) {
      const docsInGroup = lab.docs.filter(doc => group.types.includes(doc.doc_type));
      const searched = docsInGroup.filter(doc => doc.found);
      const cells = {};
      for (const risk of RISKS) {
        const rows = lab.rows
          .filter(row => row.risk === risk.id && group.types.includes(row.doc.doc_type))
          .sort((a, b) => a.doc.index - b.doc.index);
        const top = rows.length ? Math.max(...rows.map(row => row.score)) : null;
        cells[risk.id] = { lab, group, risk, rows, searched, top };
      }
      lab.groups[group.id] = { searched, notFound: docsInGroup.filter(doc => !doc.found), cells };
    }
  }
  return { labs, lastChecked };
}

// The context quote of a score, then the extra quotes of the same document and risk.
function relatedQuotes(row, extraRows) {
  const context = row.context ? [{ quote: row.context, page: row.context_page, note: '' }] : [];
  return [...context, ...extraRows.filter(extra => extra.doc_id === row.doc_id && extra.risk === row.risk)];
}

// ---- Summary ----

function renderHeadline(model) {
  const signatories = model.labs.filter(lab => lab.signatory);
  const mentions = (risk, group) => signatories.filter(lab => lab.groups[group.id].cells[risk.id].top >= 1).length;
  document.getElementById('headline').replaceChildren(...RISKS.map(risk => el('tr', {},
    el('th', { scope: 'row' }, risk.name),
    ...GROUPS.map(group => el('td', {}, String(mentions(risk, group)))))));
  document.getElementById('last-checked').textContent = `Last checked: ${model.lastChecked || 'unknown'}`;
}

// ---- Scorecard ----

function renderScorecards(model) {
  for (const group of GROUPS) {
    document.getElementById(group.id).replaceChildren(scorecardTable(model, group));
  }
  document.getElementById('uncounted').replaceChildren(...uncountedDocuments(model));
}

function scorecardTable(model, group) {
  const table = el('table', { class: 'scorecard' },
    el('caption', { class: 'visually-hidden' }, `${group.name}: highest level for each lab and risk. Each cell opens the details.`),
    el('colgroup', {}, el('col', { class: 'lab-col' }), ...RISKS.map(() => el('col'))),
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col' }, 'Lab'),
      ...RISKS.map((risk, i) => el('th', { scope: 'col', class: i === 0 ? 'main' : '' },
        risk.name, i === 0 ? el('span', { class: 'main-tag' }, 'Main question') : null)))));

  const signatories = model.labs.filter(lab => lab.signatory);
  const others = model.labs.filter(lab => !lab.signatory);
  table.append(el('tbody', {}, ...signatories.map(lab => labRow(lab, group))));
  if (others.length) {
    table.append(el('tbody', {},
      el('tr', { class: 'group-row' },
        el('th', { colspan: RISKS.length + 1, scope: 'rowgroup' }, 'Did not sign the Code (comparison)')),
      ...others.map(lab => labRow(lab, group))));
  }
  return table;
}

// The EU documents were searched too, but they describe data and technical details.
function uncountedDocuments(model) {
  const line = (label, found) => {
    const parts = NOT_COUNTED.map(type => {
      const labs = model.labs.filter(lab => lab.docs.some(doc => doc.doc_type === type && doc.found === found));
      return labs.length ? `${DOC_TYPE_NAMES[type]} (${labs.map(lab => lab.name).join(', ')})` : '';
    }).filter(Boolean);
    return parts.length ? el('p', { class: 'small' }, `${label}: ${parts.join('; ')}.`) : null;
  };
  return [line('Searched, but counted in neither table', true), line('Not found', false)].filter(Boolean);
}

function labRow(lab, group) {
  const { searched, notFound, cells } = lab.groups[group.id];
  const count = searched.length;
  return el('tr', {},
    el('th', { scope: 'row' },
      el('span', { class: 'lab-name' }, lab.name),
      el('span', { class: 'lab-meta' }, `${count} ${count === 1 ? 'document' : 'documents'} searched`),
      notFound.length
        ? el('span', { class: 'lab-meta' }, `Not found: ${notFound.map(doc => DOC_TYPE_NAMES[doc.doc_type] || doc.title || doc.doc_id).join(', ')}`)
        : null),
    ...RISKS.map((risk, i) => scoreCell(cells[risk.id], i === 0)));
}

function scoreCell(cell, isMain) {
  const td = el('td', { class: `cell${isMain ? ' main' : ''}${cell.top === null ? '' : ` l${cell.top}`}` });
  if (cell.top === null) {
    td.append(el('span', { class: 'no-data' }, 'No data'));
    return td;
  }
  const button = el('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'details' },
    el('span', { class: 'num' }, String(cell.top)), LEVEL_NAMES[cell.top]);
  td.append(button);
  cellOf.set(td, cell);

  td.addEventListener('mouseenter', () => { if (canHover()) openDetails(td, false); });
  td.addEventListener('mouseleave', () => { if (canHover() && open.td === td && !open.pinned) closeDetails(); });
  td.addEventListener('focusin', () => { if (!focusingButton) openDetails(td, false); });
  td.addEventListener('focusout', event => {
    const next = event.relatedTarget;
    if (open.td === td && !open.pinned && !td.contains(next) && !details.contains(next)) closeDetails();
  });
  // A tap or a click keeps the details open. A second one closes them.
  button.addEventListener('click', () => {
    if (open.td === td && open.pinned) closeDetails();
    else openDetails(td, true);
  });
  return td;
}

function canHover() {
  return WIDE.matches && HOVER.matches;
}

// ---- Details ----

function openDetails(td, pin) {
  if (open.td !== td) {
    closeDetails();
    details.replaceChildren(...detailsContent(cellOf.get(td)));
    details.hidden = false;
    open = { td, pinned: false };
    td.querySelector('button').setAttribute('aria-expanded', 'true');
    if (WIDE.matches) {
      details.classList.add('popover');
      td.append(details);
      placePopover(td);
    } else {
      td.closest('.scorecard-scroll').after(details);
    }
    details.scrollTop = 0;
    // With a tab stop, a box that scrolls can be scrolled with the keyboard in every browser.
    if (details.scrollHeight > details.clientHeight) details.tabIndex = 0;
  }
  if (pin && !open.pinned) {
    open.pinned = true;
    if (!WIDE.matches) details.scrollIntoView({ block: 'nearest' });
  }
}

// Opens the box on the side with more room, so it always fits on the screen and scrolls if it is long.
function placePopover(td) {
  const margin = 8;
  const { clientWidth, clientHeight } = document.documentElement;
  const cell = td.getBoundingClientRect();
  const above = cell.top - margin;
  const below = clientHeight - cell.bottom - margin;
  const opensAbove = details.offsetHeight > below && above > below;
  details.classList.toggle('above', opensAbove);
  details.style.maxHeight = `${Math.max(opensAbove ? above : below, 160)}px`;
  details.classList.toggle('flip', details.getBoundingClientRect().right > clientWidth - margin);
}

function closeDetails() {
  const td = open.td;
  if (!td) return;
  open = { td: null, pinned: false };
  td.querySelector('button').setAttribute('aria-expanded', 'false');
  details.hidden = true;
  details.classList.remove('popover', 'flip', 'above');
  details.style.maxHeight = '';
  details.removeAttribute('tabindex');
  detailsHome.after(details);
  details.replaceChildren();
}

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !open.td) return;
  const button = open.td.querySelector('button');
  const hadFocus = open.td.contains(document.activeElement) || details.contains(document.activeElement);
  closeDetails();
  if (hadFocus) {
    focusingButton = true;
    button.focus();
    focusingButton = false;
  }
});

document.addEventListener('click', event => {
  if (open.td && !open.td.contains(event.target) && !details.contains(event.target)) closeDetails();
});

WIDE.addEventListener('change', closeDetails);

function detailsContent(cell) {
  const { lab, group, risk, searched, top, rows } = cell;
  const nodes = [el('h3', {}, `${lab.name}: ${risk.name}, ${group.name.toLowerCase()}`)];
  const mentioned = rows.filter(row => row.score > 0).sort((a, b) => b.score - a.score);
  const notMentioned = rows.filter(row => row.score === 0);
  const withQuotes = notMentioned.filter(row => row.related.length);

  if (top === 0) {
    nodes.push(
      levelLine(0),
      el('p', {}, searched.length === 1
        ? 'Not mentioned in the one document searched.'
        : `Not mentioned in any of the ${searched.length} documents searched.`),
      ...withQuotes.map(documentDetails),
      ...notMentioned.filter(row => !row.related.length).map(documentDetails));
  } else {
    nodes.push(...mentioned.map(documentDetails), ...withQuotes.map(documentDetails));
  }

  const animals = risk.id === 'non_human_welfare' ? animalGroups(rows) : [];
  if (animals.length) nodes.push(el('p', {}, `Animals named in these documents: ${animals.join('; ')}`));
  if (top > 0 && (risk.id === 'non_human_welfare' || risk.id === 'model_welfare')) {
    const sentience = rows.some(row => row.sentience.toLowerCase() === 'yes');
    nodes.push(el('p', {}, `Names sentience or suffering: ${sentience ? 'yes' : 'no'}`));
  }
  return nodes;
}

// One document in the box: its level and quote if it has one, its note, and its related quotes.
function documentDetails(row) {
  return el('div', { class: 'document' },
    el('h4', {}, docLink(row)),
    row.score > 0 ? levelLine(row.score) : null,
    row.quote ? el('blockquote', {}, `“${row.quote}”`) : null,
    row.quote && row.page ? el('p', { class: 'meta' }, pageLabel(row.page)) : null,
    row.note ? el('p', {}, row.note) : null,
    row.related.length ? el('h5', {}, 'Related quotes') : null,
    ...row.related.flatMap(({ quote, page, note }) => [
      el('blockquote', {}, `“${quote}”`),
      page ? el('p', { class: 'meta' }, el('a', { href: passageUrl(row, quote, page) }, pageLabel(page))) : null,
      note ? el('p', {}, note) : null,
    ]));
}

function levelLine(level) {
  return el('p', {}, el('span', { class: `level-chip l${level}` }, String(level)), ` ${LEVEL_NAMES[level]}`);
}

function animalGroups(rows) {
  const named = new Set(rows.flatMap(row =>
    row.animal_groups.split(';').map(name => name.trim().toLowerCase()).filter(Boolean)));
  return [
    ...Object.keys(ANIMAL_GROUPS).filter(name => named.has(name)).map(name => ANIMAL_GROUPS[name]),
    ...[...named].filter(name => !Object.hasOwn(ANIMAL_GROUPS, name)),
  ];
}

function docLink(row) {
  const title = row.doc.title || row.title || row.doc_id;
  const url = passageUrl(row, row.quote, row.page);
  return url ? el('a', { href: url }, title) : el('span', {}, title);
}

// Links to the page inside a PDF, or to the first words of the quote on a web page.
// Browsers that cannot do this open the document at the top.
function passageUrl(row, quote, page) {
  const url = safeUrl(row.url || row.doc.url);
  if (!url || url.includes('#')) return url;
  const isPdf = /\.pdf$/i.test(url.split('?')[0]) || /\.pdf$/i.test(row.doc.file);
  if (isPdf) return /^\d+$/.test(page) ? `${url}#page=${page}` : url;
  const words = quote.split(/\s+/).slice(0, 6).join(' ');
  return words ? `${url}#:~:text=${encodeURIComponent(words).replace(/-/g, '%2D')}` : url;
}

function pageLabel(page) {
  if (/^\d+$/.test(page)) return `Page ${page}`;
  if (/^\d+\s*[-–]\s*\d+$/.test(page)) return `Pages ${page}`;
  if (/^(section|page|p\.)/i.test(page)) return page;
  return `Section: ${page}`;
}

function safeUrl(url) {
  return /^https?:\/\//i.test(url) ? url : '';
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value !== '' && value != null) node.setAttribute(name, value);
  }
  node.append(...children.filter(child => child != null && child !== ''));
  return node;
}
