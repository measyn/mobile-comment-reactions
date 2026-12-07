import { appendDemoComments } from './comments.js';

const viewport = document.querySelector('#comments-scroll');
const panel = document.querySelector('#effects');
const openEffects = document.querySelector('#open-effects');
const status = document.querySelector('#playback-status');
const choices = [...panel.querySelectorAll('[data-reaction]')];
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const desktopLayout = matchMedia('(min-width: 800px)');
const autoPlayDelay = 200;
const dataCache = new Map();
const effects = choices.map(button => ({
  id: button.dataset.reaction,
  icon: button.querySelector('span').textContent,
  label: button.getAttribute('aria-label') ?? button.querySelector('b').textContent,
}));
const effectsById = new Map(effects.map(effect => [effect.id, effect]));

appendDemoComments(document.querySelector('#demo-comments'), document.querySelector('#demo-comment-template'), effects);
const cards = new Map([...viewport.querySelectorAll('[data-effect]')].map(card => [card, {
  card,
  animation: card.querySelector('.animation'),
  badge: card.querySelector('.reaction-badge'),
  visible: false,
  timer: null,
  player: null,
  revision: 0,
}]));
const firstCard = cards.get(document.querySelector('#animated-comment'));
let panelTarget = firstCard;

function getEffect(id) {
  if (!dataCache.has(id)) {
    const data = fetch(`./assets/reactions/${id}.json`)
      .then(response => {
        if (!response.ok) throw new Error(`Lottie: ${response.status}`);
        return response.json();
      })
      .catch(error => {
        dataCache.delete(id);
        throw error;
      });
    dataCache.set(id, data);
  }
  return dataCache.get(id);
}

function fitToComment(source) {
  // Bring the root emitters closer together while preserving their artwork and keyframes.
  const data = structuredClone(source);
  const mobileWidth = 300;
  for (const layer of data.layers) {
    layer.ks.p.k[0] *= mobileWidth / source.w;
  }
  data.w = mobileWidth;
  return data;
}

function stopPlayback(state) {
  state.revision++;
  clearTimeout(state.timer);
  state.timer = null;
  state.player?.destroy();
  state.player = null;
  state.animation.replaceChildren();
  state.card.dataset.playback = 'idle';
}

function showComment(card) {
  const view = viewport.getBoundingClientRect();
  const target = card.getBoundingClientRect();
  if (target.top - 33 < view.top || target.bottom > view.bottom - 8) {
    card.scrollIntoView({ block: 'center' });
  }
}

async function playEffect(state, announce = false) {
  stopPlayback(state);
  const current = state.revision;
  const effect = effectsById.get(state.card.dataset.effect);
  state.card.dataset.playback = 'loading';
  if (announce) {
    status.textContent = '';
    showComment(state.card);
  }

  function fail() {
    if (current !== state.revision) return;
    stopPlayback(state);
    state.card.dataset.playback = 'error';
    if (announce) status.textContent = 'Эффект не загрузился. Попробуйте запустить ещё раз.';
  }

  try {
    const data = await getEffect(effect.id);
    if (current !== state.revision) return;
    state.player = window.lottie.loadAnimation({
      container: state.animation,
      renderer: 'canvas',
      loop: false,
      autoplay: false,
      animationData: fitToComment(data),
      rendererSettings: { preserveAspectRatio: 'xMidYMax meet', clearCanvas: true },
    });
    state.player.addEventListener('DOMLoaded', () => {
      if (current !== state.revision) return;
      state.card.dataset.playback = 'playing';
      if (announce) status.textContent = `Играет эффект «${effect.label}»`;
      state.player.goToAndPlay(0, true);
    });
    state.player.addEventListener('complete', () => {
      if (current !== state.revision) return;
      stopPlayback(state);
      if (announce) status.textContent = `Эффект «${effect.label}» завершился`;
    });
    state.player.addEventListener('data_failed', fail);
    state.player.addEventListener('error', fail);
  } catch {
    fail();
  }
}

function schedulePlayback(state) {
  if (motionPreference.matches || state.card.dataset.playback !== 'idle') return;
  state.card.dataset.playback = 'waiting';
  state.timer = setTimeout(() => {
    state.timer = null;
    if (state.visible && !motionPreference.matches) playEffect(state);
    else stopPlayback(state);
  }, autoPlayDelay);
}

function syncChoices() {
  for (const choice of choices) {
    choice.setAttribute('aria-pressed', String(choice.dataset.reaction === panelTarget.card.dataset.effect));
  }
}

function nearestCard() {
  const view = viewport.getBoundingClientRect();
  const middle = (view.top + view.bottom) / 2;
  let nearest = null;
  let distance = Infinity;
  for (const state of cards.values()) {
    const { top, bottom } = state.card.getBoundingClientRect();
    if (bottom <= view.top || top >= view.bottom) continue;
    const gap = Math.abs((top + bottom) / 2 - middle);
    if (gap < distance) {
      nearest = state;
      distance = gap;
    }
  }
  return nearest ?? panelTarget;
}

function setEffect(state, id) {
  const effect = effectsById.get(id);
  state.card.dataset.effect = id;
  if (id === 'happiness') {
    const sticker = document.createElement('img');
    sticker.src = './assets/figma/happiness.png';
    sticker.alt = '';
    sticker.width = 44;
    sticker.height = 44;
    state.badge.replaceChildren(sticker);
  } else {
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = effect.icon;
    state.badge.replaceChildren(icon);
  }
  panelTarget = state;
  syncChoices();
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const state = cards.get(entry.target);
    const visible = entry.isIntersecting && entry.intersectionRatio > 0;
    if (visible === state.visible) continue;
    state.visible = visible;
    if (visible) schedulePlayback(state);
    else stopPlayback(state);
  }
  if (desktopLayout.matches) {
    panelTarget = nearestCard();
    syncChoices();
  }
}, { root: viewport, threshold: [0, .01] });
for (const state of cards.values()) {
  observer.observe(state.card);
  state.badge.addEventListener('click', () => {
    panelTarget = state;
    syncChoices();
    playEffect(state, true);
  });
}

motionPreference.addEventListener('change', () => {
  for (const state of cards.values()) {
    if (motionPreference.matches) stopPlayback(state);
    else if (state.visible) schedulePlayback(state);
  }
});

for (const choice of choices) {
  choice.addEventListener('click', () => {
    const state = desktopLayout.matches ? nearestCard() : panelTarget;
    setEffect(state, choice.dataset.reaction);
    if (!desktopLayout.matches) panel.close();
    playEffect(state, true);
  });
}
document.querySelector('#replay-panel').addEventListener('click', () => {
  const state = desktopLayout.matches ? nearestCard() : panelTarget;
  if (!desktopLayout.matches) panel.close();
  playEffect(state, true);
});
openEffects.addEventListener('click', () => {
  panelTarget = nearestCard();
  syncChoices();
  panel.showModal();
});
document.querySelector('#close-effects').addEventListener('click', () => panel.close());
panel.addEventListener('click', event => {
  if (event.target === panel && !desktopLayout.matches) panel.close();
});

function syncPanel() {
  if (panel.open) panel.close();
  if (desktopLayout.matches) panel.show();
}
desktopLayout.addEventListener('change', syncPanel);
syncPanel();

const comments = document.querySelector('#comment-input');
const send = document.querySelector('#send');
function syncComposer() {
  send.hidden = !comments.value.trim();
}
comments.addEventListener('input', syncComposer);
document.querySelector('#composer').addEventListener('submit', event => {
  event.preventDefault();
  const text = comments.value.trim();
  if (!text) return;
  const message = document.createElement('p');
  message.className = 'own-comment';
  message.textContent = text;
  document.querySelector('#own-comments').append(message);
  comments.value = '';
  syncComposer();
  message.scrollIntoView({ block: 'nearest' });
});
for (const button of viewport.querySelectorAll('[data-reply]')) {
  button.addEventListener('click', () => {
    comments.value = `${button.dataset.reply}, `;
    syncComposer();
    comments.focus();
  });
}
for (const button of viewport.querySelectorAll('[data-like]')) {
  button.addEventListener('click', () => {
    const active = button.getAttribute('aria-pressed') === 'true';
    button.setAttribute('aria-pressed', String(!active));
    const state = cards.get(button.closest('[data-effect]'));
    if (state && !active) {
      setEffect(state, 'like');
      playEffect(state, true);
    }
  });
}

const files = document.querySelector('#attachment');
files.addEventListener('change', () => {
  if (files.files[0]) {
    comments.value = `${comments.value.trimEnd()} ${files.files[0].name}`.trimStart();
    syncComposer();
    comments.focus();
    files.value = '';
  }
});

const replies = document.querySelector('#show-replies');
replies.addEventListener('click', () => {
  const thread = document.querySelector('#extra-replies');
  replies.setAttribute('aria-expanded', String(thread.hidden));
  thread.hidden = !thread.hidden;
  replies.textContent = thread.hidden ? 'Посмотреть ответы' : 'Скрыть ответы';
});

syncComposer();
