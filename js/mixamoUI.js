// =============================================================================
// mixamoUI.js — the "Mixamo Animations" menu screen.
// Load .fbx / .glb files, preview them on a stickman, and choose which move
// each animation replaces (e.g. use a Mixamo "Great Sword Slash" as Light 1).
// =============================================================================
import { LIBRARY, ASSIGN, SLOTS, assign, unassign, removeClip, loadAnimationFile, SAMPLE_URL, save } from './mixamo.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function setupMixamoUI(game, ui) {
  const status = (text, isError = false) => {
    $('mx-status').textContent = text;
    $('mx-status').classList.toggle('error', isError);
  };

  async function load(files) {
    for (const f of files) {
      status(`Converting ${f.name}…`);
      try {
        const names = await loadAnimationFile(f, { inPlace: $('mx-inplace').checked });
        status(`Loaded ${names.length} animation${names.length > 1 ? 's' : ''} from ${f.name}`);
        if (names[0]) game.showPreview(names[0]);
      } catch (e) {
        console.error(e);
        status(e.message || String(e), true);
      }
    }
    if (!save()) status('Loaded, but the browser storage is full — these clips will be lost when you close the page.', true);
    render();
  }

  $('mx-file').onchange = (e) => { load([...e.target.files]); e.target.value = ''; };
  const drop = $('mx-drop');
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); load([...e.dataTransfer.files]); };
  $('mx-sample').onclick = () => load([{ url: SAMPLE_URL, name: 'Xbot.glb' }]);
  $('mx-back').onclick = () => { game.hidePreview(); ui.show('screen-main'); };
  $('btn-mixamo').onclick = () => { ui.show('screen-mixamo'); render(); };

  function render() {
    // ---- library table
    const rows = Object.values(LIBRARY).map((c) => {
      const used = Object.entries(ASSIGN).filter(([, a]) => a.clip === c.name).map(([s]) => s);
      const options = SLOTS.map(([slot, label]) => `<option value="${slot}">${label}</option>`).join('');
      return `<tr data-name="${esc(c.name)}">
        <td class="mx-name">${esc(c.name.replace(/^mixamo:/, ''))}</td>
        <td>${c.duration.toFixed(2)} s</td>
        <td><button class="small mx-preview">▶ Preview</button></td>
        <td><select class="mx-slot"><option value="">Use for…</option>${options}</select>
            <label class="mx-ik"><input type="checkbox" class="mx-ikbox" /> plant feet</label></td>
        <td class="mx-used">${used.map((u) => SLOTS.find((s) => s[0] === u)?.[1] ?? u).join(', ')}</td>
        <td><button class="small mx-del">✕</button></td>
      </tr>`;
    }).join('');
    $('mx-list').innerHTML = rows || '<tr><td colspan="6" class="sub">No animations yet — drop a Mixamo file above or load the sample.</td></tr>';
    $('mx-list').querySelectorAll('tr[data-name]').forEach((tr) => {
      const name = tr.dataset.name;
      tr.querySelector('.mx-preview').onclick = () => game.showPreview(name);
      tr.querySelector('.mx-del').onclick = () => { removeClip(name); game.hidePreview(); render(); };
      tr.querySelector('.mx-slot').onchange = (e) => {
        if (!e.target.value) return;
        assign(e.target.value, name, { ik: tr.querySelector('.mx-ikbox').checked });
        status(`"${name.replace(/^mixamo:/, '')}" now replaces ${SLOTS.find((s) => s[0] === e.target.value)[1]}`);
        render();
      };
    });

    // ---- current assignments
    const list = Object.entries(ASSIGN).map(([slot, a]) =>
      `<li><b>${SLOTS.find((s) => s[0] === slot)?.[1] ?? slot}</b> ← ${esc(a.clip.replace(/^mixamo:/, ''))}${a.ik ? ' (feet planted)' : ''}
       <button class="small" data-slot="${slot}">reset</button></li>`).join('');
    $('mx-assigned').innerHTML = list || '<li class="sub">All moves use the built-in animations.</li>';
    $('mx-assigned').querySelectorAll('button[data-slot]').forEach((b) => {
      b.onclick = () => { unassign(b.dataset.slot); render(); };
    });
  }
}
