const $ = id => document.getElementById(id);
const state = { view: 'chat', chats: [], active: null, editing: null, voices: [] };
const titles = { chat: 'Conversations', memories: 'Mémoire', settings: 'Réglages' };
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
  if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
  return data;
}

function setMenu(open) {
  $('sidebar').classList.toggle('open', open);
  $('scrim').hidden = !open;
  $('open-menu').setAttribute('aria-expanded', String(open));
}

function showView(view) {
  state.view = view;
  for (const key of Object.keys(titles)) $(key + '-view').hidden = key !== view;
  document.querySelectorAll('[data-view]').forEach(button => {
    button.classList.toggle('active', button.dataset.view === view);
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('view-title').textContent = titles[view];
  setMenu(false);
  if (view === 'memories') loadMemories();
  if (view === 'settings') { refreshStatus(); loadVoices(); }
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
    const button = document.createElement('button');
    button.textContent = chat.title;
    button.classList.toggle('selected', chat === state.active);
    button.onclick = () => { state.active = chat; $('input').value = ''; resizeInput(); showView('chat'); };
    root.append(button);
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
    const data = await api('chat', { method: 'POST', body: JSON.stringify({ messages: chat.messages.slice(-20) }) });
    chat.messages.push({ role: 'assistant', content: data.reply });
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

async function loadMemories() {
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
      const text = document.createElement('p');
      text.textContent = item.content;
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
      card.append(text, actions);
      root.append(card);
    }
  } catch (error) { toast(error.message); }
}

function loadVoices() {
  if (!('speechSynthesis' in window)) {
    $('test-voice').disabled = true;
    return;
  }
  const previous = $('voice-select').value;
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
    if (previous && Number(previous) < state.voices.length) $('voice-select').value = previous;
  }
  $('test-voice').disabled = !state.voices.length;
}

function speak(text) {
  loadVoices();
  if (!state.voices.length) { toast('Aucune voix française locale disponible dans ce navigateur.'); return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = state.voices[Number($('voice-select').value) || 0];
  utterance.lang = utterance.voice.lang;
  utterance.rate = Number($('voice-rate').value);
  speechSynthesis.speak(utterance);
}

document.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => showView(button.dataset.view); });
document.querySelectorAll('[data-prompt]').forEach(button => { button.onclick = () => sendMessage(button.dataset.prompt); });
$('new-chat').onclick = newChat;
$('open-menu').onclick = () => setMenu(true);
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
  try {
    await api('memories', { method: 'POST', body: JSON.stringify({ content: $('memory-input').value }) });
    $('memory-input').value = '';
    await loadMemories();
    toast('Souvenir enregistré.');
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
$('voice-rate').oninput = () => { $('rate-label').textContent = $('voice-rate').value + '×'; };
if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', loadVoices);
showView('chat');
refreshStatus();
