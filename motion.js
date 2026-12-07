export const defaults = {
  autoPlayDelay: 200,
  backgroundDuration: 6000,
  backgroundFadeIn: 280,
  backgroundFadeOut: 450,
  backgroundLoop: false,
  backgroundEnd: 'fade',
  emojiFadeIn: 260,
  emojiHold: 3000,
  emojiFadeOut: 320,
  emojiStartScale: 100,
  emojiPeakScale: 120,
  emojiEndScale: 100,
  emojiLoop: false,
  emojiHide: true,
};

function ease(elapsed, duration) {
  if (duration === 0) return 1;
  const progress = Math.min(1, Math.max(0, elapsed / duration));
  return progress * progress * (3 - 2 * progress);
}

export function backgroundAt(settings, elapsed, lastFrame) {
  const { backgroundDuration: duration, backgroundFadeIn: enter, backgroundFadeOut: exit,
    backgroundLoop: loop, backgroundEnd: end } = settings;
  const done = !loop && elapsed >= duration;
  if (done) {
    return {
      frame: lastFrame,
      particles: end === 'freeze' ? 1 : 0,
      done,
    };
  }

  const progress = elapsed % duration;
  const frame = Math.min(lastFrame, Math.floor(progress / duration * (lastFrame + 1)));
  const fadeOut = !loop && end === 'fade';
  const opacity = ease(elapsed, enter) * (fadeOut ? ease(duration - elapsed, exit) : 1);
  return { frame, particles: opacity, done };
}

export function emojiAt(settings, elapsed) {
  const { emojiFadeIn: enter, emojiHold: hold, emojiFadeOut: exit, emojiStartScale: start,
    emojiPeakScale: peak, emojiEndScale: end, emojiLoop: loop, emojiHide: hide } = settings;
  const fadeOut = !loop && hide;
  const returnDuration = fadeOut || loop ? exit : 0;
  const duration = Math.max(1, enter + hold + returnDuration);
  const done = !loop && elapsed >= duration;
  if (done) return { opacity: fadeOut ? 0 : 1, scale: (fadeOut ? end : peak) / 100, done };

  const progress = elapsed % duration;
  const growth = ease(progress, enter);
  const isHolding = progress <= enter + hold;
  const shrink = isHolding ? 0 : ease(progress - enter - hold, returnDuration);
  const scale = start + (peak - start) * growth + ((fadeOut ? end : start) - peak) * shrink;
  const opacity = fadeOut ? growth * (1 - shrink) : ease(elapsed, enter);
  return { opacity, scale: scale / 100, done };
}
