import { appendDemoComments } from './comments.js';
import { backgroundAt, defaults, emojiAt, emojiClip } from './motion.js';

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
  backgroundFile: `./assets/reactions/${button.dataset.reaction}.json`,
  emojiFile: `./assets/emoji/${button.dataset.emoji}.json`,
  icon: button.querySelector('img').getAttribute('src'),
  label: button.getAttribute('aria-label') ?? button.querySelector('b').textContent,
}));
const effectsById = new Map(effects.map(effect => [effect.id, effect]));

appendDemoComments(document.querySelector('#demo-comments'), document.querySelector('#demo-comment-template'), effects);
const cards = new Map([...viewport.querySelectorAll('[data-effect]')].map(card => [card, {
  card,
  animation: card.querySelector('.animation'),
  badge: card.querySelector('.reaction-badge'),
  emojiAnimation: card.querySelector('.emoji-animation'),
  emojiImage: card.querySelector('.reaction-badge img'),
  replay: card.querySelector('.reaction-replay'),
  visible: false,
  timer: null,
  frame: null,
  player: null,
  emojiPlayer: null,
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
  syncMotionSettings();
}

function readSettings() {
  return Object.fromEntries(Object.entries(defaults).map(([name, fallback]) => {
    const field = settingsForm.elements.namedItem(name);
    if (typeof fallback === 'boolean') return [name, field.checked];
    if (typeof fallback === 'number') return [name, field.valueAsNumber];
    return [name, field.value];
  }));
}

function syncMotionSettings() {
  const fields = settingsForm.elements;
  const options = readSettings();
  const fadeBackground = !options.backgroundLoop && options.backgroundEnd === 'fade';
  const fadeEmoji = !options.emojiLoop && options.emojiHide;
  fields.backgroundEnd.disabled = options.backgroundLoop;
  fields.backgroundFadeOut.disabled = !fadeBackground;
  fields.emojiHide.disabled = options.emojiLoop;
  fields.emojiEndScale.disabled = !fadeEmoji;
  fields.emojiFadeOut.disabled = !fadeEmoji && !options.emojiLoop;
  document.querySelector('#emoji-return-label').textContent = options.emojiLoop ? 'Уменьшение' : 'Уменьшение и затухание';
  const exit = fadeBackground ? options.backgroundFadeOut : 0;
  const message = options.backgroundFadeIn + exit > options.backgroundDuration
    ? 'Длительность появления и затухания должна помещаться в длительность анимации частиц.'
    : '';
  fields.backgroundFadeIn.setCustomValidity(message);
}

try {
  writeSettings(JSON.parse(localStorage.getItem(storageKey)) ?? defaults);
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
settingsForm.addEventListener('input', syncMotionSettings);
settingsForm.addEventListener('change', syncMotionSettings);
document.querySelector('#reset-settings').addEventListener('click', () => writeSettings(defaults));
settingsForm.addEventListener('submit', event => {
  event.preventDefault();
  syncMotionSettings();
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

function getAnimation(file) {
  if (!dataCache.has(file)) {
    const data = fetch(file)
      .then(response => {
        if (!response.ok) throw new Error(`Lottie: ${response.status}`);
        return response.json();
      })
      .catch(error => {
        dataCache.delete(file);
        throw error;
      });
    dataCache.set(file, data);
  }
  return dataCache.get(file);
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

function releaseEmoji(state) {
  state.emojiPlayer?.destroy();
  state.emojiPlayer = null;
  state.emojiAnimation.replaceChildren();
  state.emojiImage.hidden = false;
}

function createPlayer(container, data, alignment, ready, fail) {
  const player = window.lottie.loadAnimation({
    container,
    renderer: 'canvas',
    loop: false,
    autoplay: false,
    animationData: data,
    rendererSettings: { preserveAspectRatio: alignment, clearCanvas: true },
  });
  player.addEventListener('DOMLoaded', ready);
  player.addEventListener('data_failed', fail);
  player.addEventListener('error', fail);
  return player;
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
  releaseEmoji(state);
  state.animation.style.opacity = '';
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

function playEffect(state, announce = false) {
  stopPlayback(state);
  const current = state.revision;
  const effect = effectsById.get(state.card.dataset.effect);
  const options = settings;
  let emojiStart = null;
  let clip;
  let renderedEmojiFrame = -1;
  let emojiFailed = false;
  let backgroundStart = null;
  let lastFrame = 0;
  let renderedFrame = -1;
  let backgroundDone = false;
  let emojiDone = false;
  let backgroundFailed = false;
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
    if (backgroundFailed && state.player) releaseBackground(state);
    if (emojiFailed && state.emojiPlayer) releaseEmoji(state);

    if (!emojiDone && emojiStart !== null) {
      const emoji = emojiAt(options, Math.max(0, now - emojiStart));
      if (state.emojiPlayer) {
        const frame = Math.min(clip.last, clip.first + Math.floor(emoji.gestureTime * clip.framesPerMs));
        if (frame !== renderedEmojiFrame) {
          state.emojiPlayer.goToAndStop(frame, true);
          renderedEmojiFrame = frame;
        }
      }
      state.badge.style.opacity = emoji.opacity;
      state.badge.style.transform = `scale(${emoji.scale})`;
      emojiDone = emoji.done;
      if (emojiDone && emoji.opacity === 0) {
        hideEmoji(state);
        releaseEmoji(state);
      } else {
        state.badge.hidden = false;
      }
    }

    if (backgroundStart !== null && !backgroundDone) {
      const background = backgroundAt(options, Math.max(0, now - backgroundStart), lastFrame);
      if (background.frame !== renderedFrame) {
        state.player.goToAndStop(background.frame, true);
        renderedFrame = background.frame;
      }
      state.animation.style.opacity = backgroundFailed ? 0 : background.particles;
      backgroundDone = backgroundFailed || background.done;
      if (backgroundDone && options.backgroundEnd !== 'freeze') releaseBackground(state);
    }

    if (backgroundDone && emojiDone) {
      state.card.dataset.playback = backgroundFailed || emojiFailed ? 'error' : 'idle';
      if (announce && !backgroundFailed && !emojiFailed) status.textContent = `Эффект «${effect.label}» завершился`;
    } else if ((!emojiDone && emojiStart !== null) || (!backgroundDone && backgroundStart !== null)) {
      requestTick();
    }
  }

  function failBackground() {
    if (current !== state.revision || backgroundFailed) return;
    backgroundFailed = true;
    backgroundDone = true;
    state.animation.style.opacity = '0';
    requestTick();
    if (announce) status.textContent = 'Фон не загрузился. Попробуйте запустить ещё раз.';
  }

  function failEmoji() {
    if (current !== state.revision || emojiFailed) return;
    emojiFailed = true;
    emojiStart ??= performance.now();
    requestTick();
    if (announce) status.textContent = 'Анимация эмодзи не загрузилась. Показано изображение.';
  }

  getAnimation(effect.backgroundFile).then(data => {
    if (current !== state.revision) return;
    state.player = createPlayer(state.animation, fitToComment(data), 'xMidYMax meet', () => {
      if (current !== state.revision || backgroundFailed) return;
      lastFrame = Math.max(0, Math.floor(state.player.getDuration(true)) - 1);
      backgroundStart = performance.now();
      requestTick();
    }, failBackground);
  }).catch(failBackground);

  getAnimation(effect.emojiFile).then(data => {
    if (current !== state.revision) return;
    clip = emojiClip(data);
    // The transparent badge needs layout before Lottie measures the canvas.
    state.badge.hidden = false;
    state.emojiPlayer = createPlayer(state.emojiAnimation, structuredClone(data), 'xMidYMid meet', () => {
      if (current !== state.revision || emojiFailed) return;
      state.emojiImage.hidden = true;
      emojiStart = performance.now();
      requestTick();
    }, failEmoji);
  }).catch(failEmoji);
}

function schedulePlayback(state) {
  if (motionPreference.matches || state.card.dataset.playback !== 'idle') return;
  state.card.dataset.playback = 'waiting';
  const effect = effectsById.get(state.card.dataset.effect);
  getAnimation(effect.backgroundFile).catch(() => {});
  getAnimation(effect.emojiFile).catch(() => {});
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
  state.card.dataset.effect = id;
  state.emojiImage.src = effectsById.get(id).icon;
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
