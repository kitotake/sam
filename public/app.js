import { importSnapshot } from './transfer-client.js';
const $ = id => document.getElementById(id);
const state = { view: 'chat', chats: [], active: null, editing: null, voices: [], searchMemories: [] };
const voicePrefs = loadVoicePrefs();
let recognition = null;
let currentUtterance = null;
const titles = { chat: 'Conversations', pinned: 'Épinglées', memories: 'Mémoire', settings: 'Réglages' };
let toastTimer;

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}

async function api(path, options = {}) {
  const response = await fetch('/api/' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Une erreur est survenue.'), { status: response.status });
  return data;
}

function setMenu(open) {
  $('sidebar').classList.toggle('open', open);
  $('scrim').hidden = !open;
  updateSidebarButton();
}

const compactScreen = window.matchMedia('(max-width: 760px)');
function updateSidebarButton() {
  const expanded = compactScreen.matches
    ? $('sidebar').classList.contains('open')
    : !document.querySelector('.shell').classList.contains('sidebar-collapsed');
  const label = expanded ? 'Masquer la barre latérale' : 'Afficher la barre latérale';
  for (const id of ['toggle-sidebar', 'sidebar-collapse', 'rail-toggle']) {
    $(id).setAttribute('aria-expanded', String(expanded));
    $(id).setAttribute('aria-label', label);
    $(id).title = label;
  }
}

function toggleSidebar() {
  if (compactScreen.matches) setMenu(!$('sidebar').classList.contains('open'));
  else {
    document.querySelector('.shell').classList.toggle('sidebar-collapsed');
    updateSidebarButton();
  }
}

function showView(view, memoryId) {
  if (view !== 'chat') stopDictation();
  state.view = view;
  for (const key of Object.keys(titles)) $(key + '-view').hidden = key !== view;
  document.querySelectorAll('[data-view]').forEach(button => {
    button.classList.toggle('active', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-rail-view]').forEach(button => {
    const active = button.dataset.railView === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('view-title').textContent = titles[view];
  setMenu(false);
  if (view === 'memories') loadMemories(memoryId);
  if (view === 'settings') { refreshStatus(); loadVoices(); }
  if (view === 'pinned') renderPinned();
  if (view === 'chat') renderChat();
}

function newChat() {
  state.active = { id: crypto.randomUUID(), messages: [], pending: false };
  $('input').value = '';
  resizeInput();
  showView('chat');
  $('input').focus();
}

function renderRecent() {
  const root = $('recent');
  root.replaceChildren();
  const chats = state.chats;
  if (!chats.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-recent';
    empty.textContent = 'Vos conversations apparaîtront ici.';
    root.append(empty);
  }
  for (const chat of chats) {
    const row = document.createElement('div');
    row.className = 'recent-row';
    const button = document.createElement('button');
    button.textContent = chat.title;
    button.classList.toggle('selected', chat === state.active);
    button.onclick = () => { state.active = chat; $('input').value = ''; resizeInput(); showView('chat'); };
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'recent-pin' + (chat.pinned ? ' is-pinned' : '');
    pin.textContent = chat.pinned ? 'Désépingler' : 'Épingler';
    pin.setAttribute('aria-label', pin.textContent + ' : ' + chat.title);
    pin.onclick = () => togglePin(chat);
    const remove = iconButton('Supprimer', () => deleteChat(chat));
    remove.className = 'recent-pin';
    remove.disabled = !!chat.pending;
    remove.setAttribute('aria-label', 'Supprimer : ' + chat.title);
    row.append(button, pin, remove);
    root.append(row);
  }
}

async function loadHistory() {
  try {
    const data = await api('conversations');
    $('history-toggle').checked = data.enabled;
    const known = new Set(state.chats.map(chat => chat.id));
    state.chats.push(...data.conversations.filter(chat => !known.has(chat.id))
      .map(chat => ({ ...chat, saved: true, pending: false })));
    renderRecent();
    if (state.view === 'pinned') renderPinned();
  } catch (error) { toast(error.message); }
}

async function deleteChat(chat) {
  if (!confirm('Supprimer cette conversation ?')) return;
  try {
    if (chat.saved) await api('conversations/' + chat.id, { method: 'DELETE' });
  } catch (error) {
    if (error.status !== 404) return toast(error.message);
  }
  state.chats = state.chats.filter(item => item !== chat);
  if (state.active === chat) state.active = null;
  showView(state.view);
  renderRecent();
}

async function togglePin(chat) {
  if (chat.saved) {
    try { await api('conversations/' + chat.id, { method: 'PUT', body: JSON.stringify({ pinned: !chat.pinned }) }); }
    catch (error) { return toast(error.message); }
  }
  chat.pinned = !chat.pinned;
  renderRecent();
  if (state.view === 'pinned') renderPinned();
  toast(chat.pinned ? 'Conversation épinglée.' : 'Conversation désépinglée.');
}

function renderPinned() {
  const root = $('pinned-list');
  root.replaceChildren();
  const current = state.active && state.chats.includes(state.active) ? state.active : null;
  $('pin-current').hidden = !current;
  if (current) $('pin-current').textContent = current.pinned ? 'Désépingler la conversation actuelle' : 'Épingler la conversation actuelle';
  const pinned = state.chats.filter(chat => chat.pinned);
  if (!pinned.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Aucune conversation épinglée pour le moment.';
    root.append(empty);
  }
  for (const chat of pinned) {
    const row = document.createElement('div');
    row.className = 'memory-item pinned-row';
    const open = iconButton(chat.title, () => { state.active = chat; showView('chat'); });
    const unpin = iconButton('Désépingler', () => togglePin(chat));
    row.append(open, unpin);
    root.append(row);
  }
}

function iconButton(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-button';
  button.textContent = label;
  button.onclick = action;
  return button;
}

function renderChat() {
  renderRecent();
  const messages = state.active?.messages || [];
  $('welcome').hidden = messages.length > 0;
  $('messages').hidden = messages.length === 0;
  $('messages').replaceChildren();
  for (const message of messages) {
    const row = document.createElement('div');
    row.className = 'message ' + message.role;
    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = message.role === 'user' ? 'Vous' : 'S';
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const text = document.createElement('div');
    text.textContent = message.content;
    bubble.append(text);
    const actions = document.createElement('div');
    actions.className = 'message-actions';
    if (message.role === 'user') {
      actions.append(iconButton('Ajouter à la mémoire', () => {
        $('memory-input').value = message.content.slice(0, 1000);
        showView('memories');
        $('memory-input').focus();
      }));
    } else {
      actions.append(iconButton('Écouter', () => speak(message.content)));
    }
    bubble.append(actions);
    row.append(avatar, bubble);
    $('messages').append(row);
  }
  if (state.active?.pending) {
    const pending = document.createElement('p');
    pending.className = 'empty-recent';
    pending.textContent = 'SAM prépare sa réponse…';
    $('messages').append(pending);
  }
  $('send').disabled = !!state.active?.pending;
  $('chat-scroll').scrollTop = $('chat-scroll').scrollHeight;
}

function resizeInput() {
  const input = $('input');
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 150) + 'px';
}

async function sendMessage(value) {
  const content = value.trim();
  if (!content || state.active?.pending) return;
  stopDictation();
  if (!state.active) newChat();
  const chat = state.active;
  if (!state.chats.includes(chat)) {
    chat.title = content.length > 32 ? content.slice(0, 32) + '…' : content;
    state.chats.unshift(chat);
  }
  chat.messages.push({ role: 'user', content });
  chat.pending = true;
  $('input').value = '';
  resizeInput();
  renderChat();
  try {
    const messages = chat.messages.slice(-20).map(m => ({ role: m.role, content: m.role === 'assistant' ? m.content.slice(-20000) : m.content }));
    const data = await api('chat', { method: 'POST', body: JSON.stringify({ conversationId: chat.id, messages }) });
    if (data.saved) {
      chat.saved = true;
      // Une épingle posée pendant la première réponse est enregistrée maintenant.
      if (chat.pinned) api('conversations/' + chat.id, { method: 'PUT', body: '{"pinned":true}' }).catch(error => toast(error.message));
    }
    chat.messages.push({ role: 'assistant', content: data.reply });
    if ($('auto-speak').checked && state.active === chat && state.view === 'chat') speak(data.reply);
  } catch (error) {
    chat.messages.pop();
    if (state.active === chat) { $('input').value = content; resizeInput(); }
    toast(error.message);
  } finally {
    chat.pending = false;
    if (state.active === chat && state.view === 'chat') renderChat();
    else renderRecent();
  }
}

async function refreshStatus() {
  const status = $('status');
  status.className = 'status';
  try {
    const data = await api('status');
    status.classList.toggle('ready', data.ready && data.mode !== 'demo');
    status.classList.toggle('error', !data.ready);
    $('status-label').textContent = data.label;
    $('model-details').textContent = data.mode === 'demo'
      ? 'Mode démonstration. Les réponses sont prédéfinies.'
      : 'Ollama · ' + data.model + ' · ' + data.label;
  } catch {
    status.classList.add('error');
    $('status-label').textContent = 'Hors ligne';
    $('model-details').textContent = 'Le serveur SAM est indisponible.';
  }
}

async function loadMemories(focusId) {
  const root = $('memory-list');
  root.replaceChildren();
  try {
    const items = await api('memories');
    if (!items.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Aucun souvenir enregistré pour le moment.';
      root.append(empty);
    }
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'memory-item';
      card.id = 'memory-' + item.id;
      card.tabIndex = -1;
      const text = document.createElement('p');
      text.textContent = item.content;
      const meta = document.createElement('small');
      meta.textContent = [item.kind === 'preference' ? 'Préférence' : 'Information',
        item.origin === 'inferred' ? 'déduite' : 'ajoutée par vous',
        item.topic && 'sujet : ' + item.topic,
        item.status === 'replaced' && 'remplacée, non utilisée'].filter(Boolean).join(', ');
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.append(iconButton('Modifier', () => {
        state.editing = item.id;
        $('edit-input').value = item.content;
        $('edit-dialog').showModal();
      }));
      actions.append(iconButton('Supprimer', async () => {
        if (!confirm('Supprimer ce souvenir ?')) return;
        try { await api('memories/' + item.id, { method: 'DELETE' }); await loadMemories(); toast('Souvenir supprimé.'); }
        catch (error) { toast(error.message); }
      }));
      card.append(text, meta, actions);
      root.append(card);
    }
    if (focusId) {
      const card = $('memory-' + focusId);
      card?.scrollIntoView({ block: 'center' });
      card?.focus({ preventScroll: true });
    }
  } catch (error) { toast(error.message); }
}

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();
}

function renderSearch() {
  const root = $('search-results');
  const query = normalizeSearch($('search-input').value);
  root.replaceChildren();
  const chats = state.chats.filter(chat => !query || normalizeSearch(
    chat.messages.map(message => message.content).join(' ')
  ).includes(query)).slice(0, 8);
  const memories = state.searchMemories.filter(item => !query || normalizeSearch(item.content).includes(query)).slice(0, 8);
  function group(title, items, describe, action) {
    if (!items.length) return;
    const heading = document.createElement('div');
    heading.className = 'search-group';
    heading.textContent = title;
    root.append(heading);
    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.textContent = describe(item);
      button.onclick = () => { $('search-dialog').close(); action(item); };
      root.append(button);
    }
  }
  group('Conversations', chats, chat => chat.title, chat => { state.active = chat; showView('chat'); });
  group('Souvenirs', memories, item => item.content, item => showView('memories', item.id));
  if (!chats.length && !memories.length) {
    const empty = document.createElement('p');
    empty.className = 'search-empty';
    empty.textContent = query ? 'Aucun résultat.' : 'Aucune conversation ni aucun souvenir pour le moment.';
    root.append(empty);
  }
}

async function openSearch() {
  if ($('search-dialog').open) return;
  setMenu(false);
  state.searchMemories = [];
  $('search-input').value = '';
  $('search-dialog').showModal();
  $('search-input').focus();
  renderSearch();
  try {
    state.searchMemories = (await api('memories')).filter(item => item.status === 'active');
    if ($('search-dialog').open) renderSearch();
  } catch (error) { toast(error.message); }
}

function loadVoices() {
  if (!('speechSynthesis' in window)) {
    $('test-voice').disabled = true;
    return;
  }
  const previous = voicePrefs.voice;
  state.voices = speechSynthesis.getVoices().filter(v => v.localService && /^fr(?:-|_)/i.test(v.lang));
  $('voice-select').replaceChildren();
  if (!state.voices.length) {
    const option = document.createElement('option');
    option.textContent = 'Aucune voix française locale';
    $('voice-select').append(option);
  } else {
    state.voices.forEach((voice, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = voice.name;
      $('voice-select').append(option);
    });
    const index = state.voices.findIndex(v => v.voiceURI === previous);
    if (index >= 0) $('voice-select').value = String(index);
  }
  $('test-voice').disabled = !state.voices.length;
}

function speak(text) {
  loadVoices();
  if (!state.voices.length) { toast('Aucune voix française locale disponible dans ce navigateur.'); return; }
  stopDictation();
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = state.voices[Number($('voice-select').value) || 0];
  utterance.lang = utterance.voice.lang;
  utterance.rate = Number($('voice-rate').value);
  utterance.pitch = Number($('voice-pitch').value);
  $('stop-voice').hidden = false;
  currentUtterance = utterance;
  utterance.onend = utterance.onerror = () => {
    if (currentUtterance === utterance) { currentUtterance = null; $('stop-voice').hidden = true; }
  };
  speechSynthesis.speak(utterance);
}

document.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => showView(button.dataset.view); });
document.querySelectorAll('[data-prompt]').forEach(button => { button.onclick = () => sendMessage(button.dataset.prompt); });
$('new-chat').onclick = newChat;
$('toggle-sidebar').onclick = toggleSidebar;
$('open-search').onclick = openSearch;
$('sidebar-collapse').onclick = toggleSidebar;
$('sidebar-search').onclick = openSearch;
$('rail-toggle').onclick = toggleSidebar;
$('rail-new').onclick = newChat;
$('rail-search').onclick = openSearch;
$('pin-current').onclick = () => { if (state.active && state.chats.includes(state.active)) togglePin(state.active); };
document.querySelectorAll('[data-rail-view]').forEach(button => {
  button.onclick = () => showView(button.dataset.railView);
});
$('close-search').onclick = () => $('search-dialog').close();
$('search-input').addEventListener('input', renderSearch);
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openSearch();
  }
  if (event.key === 'Escape' && $('sidebar').classList.contains('open')) setMenu(false);
});
compactScreen.addEventListener('change', () => { setMenu(false); updateSidebarButton(); });
$('close-menu').onclick = $('scrim').onclick = () => setMenu(false);
$('input').addEventListener('input', resizeInput);
$('input').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendMessage($('input').value);
  }
});
$('composer').onsubmit = event => { event.preventDefault(); sendMessage($('input').value); };
$('memory-form').onsubmit = async event => {
  event.preventDefault();
  const memory = { content: $('memory-input').value, kind: $('memory-kind').value, topic: $('memory-topic').value };
  const save = replace => api('memories', { method: 'POST', body: JSON.stringify({ ...memory, replace }) });
  try {
    try { await save(false); }
    catch (error) {
      if (error.status !== 409) throw error;
      if (!confirm('Un souvenir existe déjà sur ce sujet. Le remplacer par le nouveau ?')) return;
      await save(true);
    }
    $('memory-input').value = '';
    $('memory-topic').value = '';
    await loadMemories();
    toast('Souvenir enregistré.');
  } catch (error) { toast(error.message); }
};
$('history-toggle').onchange = async () => {
  const enabled = $('history-toggle').checked;
  try {
    await api('history', { method: 'PUT', body: JSON.stringify({ enabled }) });
    toast(enabled ? 'Les prochains échanges seront enregistrés.' : 'Les prochains échanges ne seront pas enregistrés.');
  } catch (error) { $('history-toggle').checked = !enabled; toast(error.message); }
};
$('clear-history').onclick = async () => {
  if (state.chats.some(chat => chat.pending)) return toast('Attendez la fin de la réponse en cours.');
  if (!confirm('Supprimer toutes les conversations ?')) return;
  try {
    await api('conversations', { method: 'DELETE' });
    state.chats = [];
    state.active = null;
    renderRecent();
    toast('Historique supprimé.');
  } catch (error) { toast(error.message); }
};
$('cancel-edit').onclick = () => $('edit-dialog').close();
$('edit-form').onsubmit = async event => {
  event.preventDefault();
  try {
    await api('memories/' + state.editing, { method: 'PUT', body: JSON.stringify({ content: $('edit-input').value }) });
    $('edit-dialog').close();
    await loadMemories();
    toast('Souvenir modifié.');
  } catch (error) { toast(error.message); }
};
$('refresh-status').onclick = refreshStatus;
$('test-voice').onclick = () => speak('Bonjour, je suis SAM. Voici un exemple de ma voix.');
$('voice-rate').oninput = updateVoicePrefs;
$('voice-pitch').oninput = updateVoicePrefs;
$('voice-select').onchange = updateVoicePrefs;
$('auto-speak').onchange = updateVoicePrefs;
$('online-dictation').onchange = updateVoicePrefs;
if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', loadVoices);
showView('chat');
updateSidebarButton();
refreshStatus();
loadHistory();

function loadVoicePrefs() {
  const defaults = { voice: '', rate: 1, pitch: 1, auto: false, online: false };
  try { return { ...defaults, ...JSON.parse(localStorage.getItem('sam-voice') || '{}') }; }
  catch { return defaults; }
}

function applyVoicePrefs() {
  $('voice-rate').value = voicePrefs.rate;
  $('voice-pitch').value = voicePrefs.pitch;
  $('auto-speak').checked = !!voicePrefs.auto;
  $('online-dictation').checked = !!voicePrefs.online;
  $('rate-label').textContent = $('voice-rate').value + '×';
  $('pitch-label').textContent = $('voice-pitch').value;
}

function updateVoicePrefs() {
  if (state.voices.length) voicePrefs.voice = state.voices[Number($('voice-select').value)]?.voiceURI || '';
  voicePrefs.rate = Number($('voice-rate').value);
  voicePrefs.pitch = Number($('voice-pitch').value);
  voicePrefs.auto = $('auto-speak').checked;
  voicePrefs.online = $('online-dictation').checked;
  $('rate-label').textContent = voicePrefs.rate + '×';
  $('pitch-label').textContent = String(voicePrefs.pitch);
  try { localStorage.setItem('sam-voice', JSON.stringify(voicePrefs)); } catch {}
}

function stopSpeech() {
  currentUtterance = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  $('stop-voice').hidden = true;
}

function stopDictation() {
  if (recognition) {
    const active = recognition;
    recognition = null;
    active.abort();
  }
  $('dictate').setAttribute('aria-pressed', 'false');
  $('dictate').setAttribute('aria-label', 'Commencer la dictée');
}

function startDictation() {
  if (recognition) { stopDictation(); return; }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { toast('La dictée est indisponible dans ce navigateur.'); return; }
  const session = new Recognition();
  if (!voicePrefs.online) {
    if (!('processLocally' in session)) {
      toast('Activez le service vocal du navigateur dans les réglages pour utiliser la dictée.');
      return;
    }
    session.processLocally = true;
  }
  stopSpeech();
  session.lang = 'fr-FR';
  session.continuous = false;
  session.interimResults = false;
  session.onresult = event => {
    if (recognition !== session) return;
    let text = '';
    for (let i = event.resultIndex; i < event.results.length; i++)
      if (event.results[i].isFinal) text += event.results[i][0].transcript;
    if (text.trim()) {
      const input = $('input');
      input.value = (input.value.trimEnd() + (input.value.trim() ? ' ' : '') + text.trim()).slice(0, input.maxLength);
      resizeInput();
      input.focus();
    }
  };
  session.onerror = event => {
    if (recognition !== session) return;
    recognition = null;
    $('dictate').setAttribute('aria-pressed', 'false');
    $('dictate').setAttribute('aria-label', 'Commencer la dictée');
    toast('Dictée indisponible : ' + event.error + '. Vérifiez les réglages du navigateur.');
  };
  session.onend = () => {
    if (recognition === session) {
      recognition = null;
      $('dictate').setAttribute('aria-pressed', 'false');
      $('dictate').setAttribute('aria-label', 'Commencer la dictée');
    }
  };
  recognition = session;
  $('dictate').setAttribute('aria-pressed', 'true');
  $('dictate').setAttribute('aria-label', 'Arrêter la dictée');
  try { session.start(); } catch { stopDictation(); toast('Impossible de démarrer la dictée.'); }
}

$('dictate').onclick = startDictation;
$('stop-voice').onclick = stopSpeech;
$('stop-settings-voice').onclick = stopSpeech;
applyVoicePrefs();

async function refreshTransferred() {
  const data = await api('conversations');
  for (const saved of data.conversations) {
    const current = state.chats.find(c => c.id === saved.id);
    if (current && !current.pending) Object.assign(current, saved, { saved: true });
    else if (!current) state.chats.push({ ...saved, saved: true, pending: false });
  }
  renderRecent();
  if (state.view === 'chat') renderChat();
  if (state.view === 'memories') await loadMemories();
  if (state.view === 'pinned') renderPinned();
}

$('export-data').onclick = async () => {
  try {
    const data = await api('transfer');
    if (!$('include-history').checked) data.conversations = [];
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sam-transfer-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Fichier de transfert préparé.');
  } catch (error) { toast(error.message); }
};

$('import-data').onclick = () => $('transfer-file').click();
$('transfer-file').onchange = async () => {
  const file = $('transfer-file').files[0];
  $('transfer-file').value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || data.version !== 1 || !Array.isArray(data.memories) || !Array.isArray(data.conversations))
      throw new Error('Fichier SAM non reconnu.');
    if (state.chats.some(c => c.pending)) return toast('Attendez la fin de la réponse en cours.');
    if (!confirm('Importer ' + data.memories.length + ' souvenir(s) et ' + data.conversations.length +
      ' conversation(s) ? Les conflits seront ignorés.')) return;
    $('import-data').disabled = $('export-data').disabled = true;
    const counts = await importSnapshot(data, (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) }));
    await refreshTransferred();
    toast('Import terminé. Ajouts : ' + counts.added + ', fusions : ' + counts.merged +
      ', inchangés : ' + counts.unchanged + ', conflits : ' + counts.conflict + '.');
  } catch (error) {
    toast('Import interrompu : ' + error.message + ' Certains éléments peuvent déjà être importés.');
  } finally { $('import-data').disabled = $('export-data').disabled = false; }
};
