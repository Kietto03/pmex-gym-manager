// Page module. Registers its own listeners when imported.
// ═══════════════════════════════════════════════════════════════
//  ARTICLES: the gym's internal reports (PDF), for the members to read and follow. Each one has a plain-words summary
//  and its main findings, opens in the browser's PDF viewer through a signed link (the files are in the private
//  `articles` bucket, only signed-in members can open them), and has a link to share inside the gym: #/articles/<slug>
//  opens it here after signing in. The admin and the mods publish, edit and remove them.
// ═══════════════════════════════════════════════════════════════
import { $, esc, fmtD, toast, act, api, S, isStaff, profile, nameOf, hooks } from '../core.js';
import { ico } from '../icons.js';
import { t } from '../i18n.js';
import { ask, showText } from '../dialog.js';

const LANG = { en: 'English', vi: 'Tiếng Việt', es: 'Español', pt: 'Português', ja: '日本語' };
let edit = null;            // null = closed, {} = new, {id…} = editing
let open = null;            // the slug shown in full
const urls = new Map();     // file_path → signed link, kept for a while (a link lasts an hour)
const slugOf = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const byWho = a => { const p = a.created_by && profile(a.created_by); return p ? nameOf(p) : ''; };
const shareUrl = a => `${location.href.split('#')[0]}#/articles/${encodeURIComponent(a.slug)}`;
async function signed(path) {
  const hit = urls.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const url = await api.articleUrl(path);
  urls.set(path, { url, until: Date.now() + 50 * 60e3 });
  return url;
}

const highlights = a => (a.highlights || '').split('\n').map(x => x.trim()).filter(Boolean);
function card(a) {
  const hs = highlights(a);
  return `<article class="card pad art-card ${open === a.slug ? 'on' : ''}" id="art-${esc(a.slug)}">
    <div class="res-top"><span class="badge">${ico('note')} ${t('Article')}</span><span class="badge">${esc(LANG[a.language] || a.language)}</span>${a.pages ? `<span class="badge">${t('{n} pages', { n: a.pages })}</span>` : ''}${a.published ? '' : `<span class="badge gold">${t('Hidden from members')}</span>`}</div>
    <h3 class="art-title">${esc(a.title)}</h3>
    <small class="muted">${[byWho(a) && t('Published by {n}', { n: byWho(a) }), fmtD(a.created_at)].filter(Boolean).map(esc).join(' · ')}</small>
    ${a.summary ? `<p class="art-sum">${esc(a.summary)}</p>` : ''}
    ${hs.length ? `<h4 class="art-h">${t('In short')}</h4><ul class="art-hl">${hs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <div class="row art-acts">
      <button class="btn primary sm" data-art-read="${a.id}">${ico('eye')} ${t('Read')}</button>
      <button class="btn sm" data-art-dl="${a.id}">${ico('download')} ${t('Download')}</button>
      <button class="btn sm" data-art-share="${a.id}">${ico('share')} ${t('Share link')}</button>
      ${isStaff() ? `<span class="spacer"></span><button class="btn sm ghost" data-art-edit="${a.id}">${ico('pencil')} ${t('Edit')}</button><button class="btn sm ghost" data-art-del="${a.id}" aria-label="${t('Delete')}">${ico('trash')}</button>` : ''}</div>
    ${open === a.slug ? `<div class="art-view" id="art-view-${a.id}"><p class="muted">${t('Opening…')}</p></div>` : ''}
  </article>`;
}
function form() {
  const a = edit, o = k => esc(a[k] ?? '');
  return `<form class="card pad form" id="art-form" novalidate><h2 class="title">${a.id ? t('Edit the article') : t('Publish an article')}</h2>
    <label>${t('Title')}<input name="title" value="${o('title')}" maxlength="200" required></label>
    <div class="grid3"><label>${t('Link name')}<input name="slug" value="${o('slug')}" maxlength="60" placeholder="gvg5-member-review" pattern="[a-z0-9][a-z0-9-]+"></label>
      <label>${t('Language')}<select name="language">${Object.entries(LANG).map(([k, l]) => `<option value="${k}" ${(a.language || 'en') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>${t('Pages')}<input name="pages" type="number" min="1" max="500" value="${o('pages')}"></label></div>
    <label>${t('What it is about, in plain words')}<textarea name="summary" rows="3" maxlength="2000" placeholder="${t('Who it is for, what it measures, and what to take from it.')}">${o('summary')}</textarea></label>
    <label>${t('Main findings, one per line')}<textarea name="highlights" rows="4" maxlength="2000">${o('highlights')}</textarea></label>
    <label>${a.id ? t('Replace the PDF (optional)') : t('The PDF')}<input name="file" type="file" accept="application/pdf,.pdf" ${a.id ? '' : 'required'}></label>
    <label class="chk"><input type="checkbox" name="published" ${a.published === false ? '' : 'checked'}> ${t('Members can see it')}</label>
    <div class="row"><button class="btn primary">${t('Save')}</button><button type="button" class="btn ghost" data-art-close>${t('Cancel')}</button><p class="form-err" id="art-err"></p></div></form>`;
}
export function renderArticles(slug) {
  if (slug) open = slug;
  const list = S.articles || [];
  return `<div class="toolbar ph"><h1>${t('Articles')} <small>${list.length === 1 ? t('1 article') : t('{n} articles', { n: list.length })}</small></h1>
    ${isStaff() && !edit ? `<button class="btn primary" data-art-new>${ico('plus')} ${t('Publish an article')}</button>` : ''}</div>
  <p class="muted">${t('Reports the gym writes about its own battles, for the members to read and follow. They are for the gym only: a shared link opens for members who are signed in.')}</p>
  ${edit ? form() : ''}
  <div class="art-list">${list.map(card).join('') || `<p class="muted">${t('No article yet.')}</p>`}</div>`;
}
// The article opened by its link: scrolled to, and its PDF shown in the page (the browser's viewer)
export async function afterArticles(slug) {
  if (!slug) return;
  const a = (S.articles || []).find(x => x.slug === slug), box = a && $(`#art-view-${a.id}`);
  if (!a) { toast(t('This article is not available. It may have been removed.'), true); return; }
  $(`#art-${CSS.escape(a.slug)}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  if (!box) return;
  try {
    const url = await signed(a.file_path);
    box.innerHTML = `<iframe class="art-pdf" src="${esc(url)}" title="${esc(a.title)}" loading="lazy"></iframe>
      <p class="muted"><small>${t('If the PDF does not show here (some phones), use Read to open it in a new tab.')}</small></p>`;
  } catch (e) { box.innerHTML = `<p class="form-err">${esc(e.message || t('Could not open the file.'))}</p>`; }
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-art-new],[data-art-close],[data-art-edit],[data-art-del],[data-art-read],[data-art-dl],[data-art-share]');
  if (!el) return;
  const d = el.dataset, byId = id => (S.articles || []).find(x => x.id === +id);
  if ('artNew' in d) { edit = {}; hooks.route(); return; }
  if ('artClose' in d) { edit = null; hooks.route(); return; }
  if (d.artEdit) { edit = { ...byId(d.artEdit) }; hooks.route(); window.scrollTo({ top: 0 }); return; }
  const a = byId(d.artRead || d.artDl || d.artShare || d.artDel);
  if (!a) return;
  if (d.artRead || d.artDl) {
    const win = window.open('', '_blank');   // opened at once so the browser does not block it as a pop-up
    try { const url = d.artDl ? await api.articleUrl(a.file_path, true) : await signed(a.file_path); if (win) win.location.href = url; else location.href = url; }
    catch (err) { win?.close(); toast(err.message || t('Could not open the file.'), true); }
  } else if (d.artShare) {
    const url = shareUrl(a), text = t('{t} — for members of the gym (sign in to read).', { t: a.title });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: a.title, text, url }); return; } catch { /* cancelled: fall back to copying */ } }
    try { await navigator.clipboard.writeText(url); toast(t('Link copied. Only members who are signed in can open it.')); }
    catch { await showText(t('Copy this link'), { title: t('Share link'), value: url }); }
  } else if (d.artDel) {
    if (await ask(t('Delete the article “{t}” and its PDF?', { t: a.title }), { title: t('Delete the article'), ok: t('Delete'), danger: true })
      && await act(async () => { await api.deleteArticle(a.id); await api.removeArticleFile(a.file_path); }, t('Deleted.'))) { S.articles = await api.articles(); hooks.route(); }
  }
});
document.addEventListener('input', e => {
  if (e.target.name !== 'title' || !e.target.closest('#art-form')) return;
  const slug = e.target.form.elements.slug;
  if (slug && (!slug.value || slug.dataset.auto)) { slug.value = slugOf(e.target.value); slug.dataset.auto = '1'; }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'art-form') return;
  e.preventDefault();
  const f = new FormData(e.target), s = k => String(f.get(k) ?? '').trim(), file = f.get('file'), err = $('#art-err');
  const fail = m => { err.textContent = m; };
  const row = { title: s('title'), slug: slugOf(s('slug') || s('title')), language: s('language') || 'en', pages: +s('pages') || null, summary: s('summary'), highlights: s('highlights'), published: f.get('published') === 'on' };
  if (!row.title) return fail(t('Give the title.'));
  if (row.slug.length < 2) return fail(t('Give a link name (letters, numbers and dashes).'));
  if ((S.articles || []).some(x => x.slug === row.slug && x.id !== edit.id)) return fail(t('Another article already uses this link name.'));
  const hasFile = file && file.size > 0;
  if (!edit.id && !hasFile) return fail(t('Pick the PDF.'));
  if (hasFile && (file.type && file.type !== 'application/pdf')) return fail(t('The file must be a PDF.'));
  if (hasFile && file.size > 20 * 1024 * 1024) return fail(t('The PDF is larger than 20 MB.'));
  const saved = await act(async () => {
    const oldPath = edit.file_path;
    if (hasFile) row.file_path = await api.uploadArticleFile(`${row.slug}/${row.slug}-${Date.now()}.pdf`, file);
    const out = await api.saveArticle(edit.id ? { id: edit.id, ...row } : { ...row, created_by: S.me });
    if (hasFile && oldPath && oldPath !== row.file_path) await api.removeArticleFile(oldPath);
    return out;
  }, t('Saved.'));
  if (!saved) return;
  edit = null; open = row.slug;
  S.articles = await api.articles();
  location.hash = `#/articles/${encodeURIComponent(row.slug)}`;
  hooks.route();
});
