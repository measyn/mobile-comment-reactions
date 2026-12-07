import { appendDemoComments } from './comments.js';
import { backgroundAt, defaults, emojiAt } from './motion.js';

const viewport = document.querySelector('#comments-scroll');
const panel = document.querySelector('#effects');
const openEffects = document.querySelector('#open-effects');
const status = document.querySelector('#playback-status');
const settingsPanel = document.querySelector('#settings');
const settingsForm = document.querySelector('#motion-form');
const storageKey = 'comment-reaction-settings';
const choices = [...panel.querySelectorAll('[data-reaction]')];
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const desktopLayout = matchMedia('(min-width: 800px)');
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
  tint: card.querySelector('.effect-tint'),
  badge: card.querySelector('.reaction-badge'),
  replay: card.querySelector('.reaction-replay'),
  visible: false,
  timer: null,
  frame: null,
  player: null,
  revision: 0,
}]));
const firstCard = cards.get(document.querySelector('#animated-comment'));
let panelTarget = firstCard;
let settings = { ...defaults };

function writeSettings(values) {
  for (const [name, fallback] of Object.entries(defaults)) {
    const field = settingsForm.elements.namedItem(name);
    if (typeof fallback === 'boolean') {
      field.checked = typeof values[name] === 'boolean' ? values[name] : fallback;
    } else {
      field.setCustomValidity('');
      field.value = values[name] ?? fallback;
      if (!field.value || !field.validity.valid) field.value = fallback;
    }
  }
}

function readSettings() {
  return Object.fromEntries(Object.entries(defaults).map(([name, fallback]) => {
    const field = settingsForm.elements.namedItem(name);
    if (typeof fallback === 'boolean') return [name, field.checked];
    if (typeof fallback === 'number') return [name, field.valueAsNumber];
    return [name, field.value];
  }));
}

function validateBackgroundFades() {
  const options = readSettings();
  const exit = options.backgroundEnd === 'fade' ? options.backgroundFadeOut : 0;
  const message = options.backgroundFadeIn + exit > options.backgroundDuration
    ? 'Длительность появления и затухания должна помещаться в длительность фона.'
    : '';
  settingsForm.elements.backgroundFadeIn.setCustomValidity(message);
}

try {
  writeSettings(JSON.parse(localStorage.getItem(storageKey)) ?? defaults);
  validateBackgroundFades();
  if (settingsForm.checkValidity()) settings = readSettings();
} catch {
  writeSettings(defaults);
}

document.querySelector('#open-settings').addEventListener('click', () => {
  writeSettings(settings);
  settingsPanel.showModal();
  settingsPanel.querySelector('.settings-scroll').scrollTop = 0;
});
document.querySelector('#close-settings').addEventListener('click', () => settingsPanel.close());
settingsPanel.addEventListener('click', event => {
  if (event.target === settingsPanel) settingsPanel.close();
});
settingsForm.addEventListener('input', validateBackgroundFades);
settingsForm.addEventListener('change', validateBackgroundFades);
document.querySelector('#reset-settings').addEventListener('click', () => writeSettings(defaults));
settingsForm.addEventListener('submit', event => {
  event.preventDefault();
  validateBackgroundFades();
  if (!settingsForm.reportValidity()) return;
  settings = readSettings();
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // The current preview still uses the settings when storage is unavailable.
  }
  const target = nearestCard();
  settingsPanel.close();
  for (const state of cards.values()) {
    if (state === target) continue;
    stopPlayback(state);
    if (state.visible) schedulePlayback(state);
  }
  playEffect(target, true);
});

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

function releaseBackground(state) {
  state.player?.destroy();
  state.player = null;
  state.animation.replaceChildren();
}

function hideEmoji(state) {
  if (document.activeElement === state.badge) state.replay.focus({ preventScroll: true });
  state.badge.hidden = true;
}

function stopPlayback(state) {
  state.revision++;
  clearTimeout(state.timer);
  state.timer = null;
  if (state.frame !== null) cancelAnimationFrame(state.frame);
  state.frame = null;
  releaseBackground(state);
  state.animation.style.opacity = '';
  state.tint.style.opacity = '';
  state.badge.style.opacity = '';
  state.badge.style.transform = '';
  hideEmoji(state);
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
  const options = settings;
  const emojiStart = performance.now();
  let backgroundStart = null;
  let lastFrame = 0;
  let renderedFrame = -1;
  let backgroundDone = false;
  let emojiDone = false;
  let failed = false;
  state.card.dataset.playback = 'playing';
  if (announce) {
    status.textContent = `Играет эффект «${effect.label}»`;
    showComment(state.card);
  }

  function requestTick() {
    if (state.frame === null) state.frame = requestAnimationFrame(render);
  }

  function render(now) {
    state.frame = null;
    if (current !== state.revision) return;
    if (failed && state.player) releaseBackground(state);

    if (!emojiDone) {
      const emoji = emojiAt(options, Math.max(0, now - emojiStart));
      state.badge.style.opacity = emoji.opacity;
      state.badge.style.transform = `scale(${emoji.scale})`;
      if (emoji.done && emoji.opacity === 0) hideEmoji(state);
      else state.badge.hidden = false;
      emojiDone = emoji.done;
    }

    if (backgroundStart !== null && !backgroundDone) {
      const background = backgroundAt(options, Math.max(0, now - backgroundStart), lastFrame);
      if (background.frame !== renderedFrame) {
        state.player.goToAndStop(background.frame, true);
        renderedFrame = background.frame;
      }
      state.animation.style.opacity = failed ? 0 : background.particles;
      state.tint.style.opacity = failed ? 0 : background.tint;
      backgroundDone = failed || background.done;
      if (backgroundDone && options.backgroundEnd !== 'freeze') releaseBackground(state);
    }

    if (backgroundDone && emojiDone) {
      state.card.dataset.playback = failed ? 'error' : 'idle';
      if (announce && !failed) status.textContent = `Эффект «${effect.label}» завершился`;
    } else if (!emojiDone || backgroundStart !== null) {
      requestTick();
    }
  }

  function fail() {
    if (current !== state.revision || failed) return;
    failed = true;
    backgroundDone = true;
    state.animation.style.opacity = '0';
    state.tint.style.opacity = '0';
    requestTick();
    if (announce) status.textContent = 'Фон не загрузился. Попробуйте запустить ещё раз.';
  }

  requestTick();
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
      if (current !== state.revision || failed) return;
      lastFrame = Math.max(0, Math.floor(state.player.getDuration(true)) - 1);
      backgroundStart = performance.now();
      requestTick();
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
  getEffect(state.card.dataset.effect).catch(() => {});
  state.timer = setTimeout(() => {
    state.timer = null;
    if (state.visible && !motionPreference.matches) playEffect(state);
    else stopPlayback(state);
  }, settings.autoPlayDelay);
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
  const replay = () => {
    panelTarget = state;
    syncChoices();
    playEffect(state, true);
  };
  state.badge.addEventListener('click', replay);
  state.replay.addEventListener('click', replay);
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
