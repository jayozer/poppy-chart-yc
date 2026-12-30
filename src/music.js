// Room to Grow. The first phrase lands at the end of the tour. The rest
// of the piece is for exploring, with a quiet tail leading back to bar one.
const track = new URL('./room-to-grow.mp3', import.meta.url);

export function createScore(button, tourButton, tourTime, duration) {
  let context, buffer, filter, current, request = 0;
  let background = false, muted = false, brightness = 0;
  const level = .66;

  function display(state) {
    const active = state === 'loading' || state === 'playing';
    button.dataset.state = state;
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-busy', String(state === 'loading'));
    button.title = {
      loading: 'Loading Room to Grow · Cancel',
      playing: 'Turn off music · Room to Grow',
      off: 'Play music · Room to Grow',
      error: 'Music unavailable · Try again'
    }[state];
    button.querySelector('span').textContent = state === 'error' ? 'Retry' : 'Music';
    button.setAttribute('aria-description', button.title);
    tourButton.querySelector('.tour-note').toggleAttribute('hidden', muted);
    tourButton.setAttribute('aria-description', muted ? 'Music off' : 'With music · Room to Grow');
  }

  async function load() {
    const response = await fetch(track);
    if (!response.ok) throw new Error('Soundtrack unavailable');
    return context.decodeAudioData(await response.arrayBuffer());
  }

  // Using a separate envelope for each source lets a quick restart overlap
  // the outgoing fade without bringing the previous cue back up.
  function release() {
    if (!current) return;
    const {source, envelope} = current;
    current = null;
    const now = context.currentTime;
    const gain = envelope.gain;
    const value = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(value, now);
    gain.linearRampToValueAtTime(0, now + .095);
    source.stop(now + .1);
  }

  function stop() {
    request++;
    if (context && !current) context.suspend().catch(() => {});
    release();
    display('off');
  }

  async function play(forTour) {
    const id = ++request;
    release();
    display('loading');
    try {
      // Create and resume synchronously from the visitor's gesture. Neither
      // the audio file nor the audio device is needed to open the exhibit.
      if (!context) {
        context = new AudioContext();
        filter = context.createBiquadFilter();
        filter.type = 'highshelf';
        filter.frequency.value = 1450;
        filter.gain.value = brightness;
        filter.connect(context.destination);
      }
      buffer ??= load().catch(error => { buffer = null; throw error; });
      const [decoded] = await Promise.all([buffer, context.resume()]);
      if (id !== request) return;
      const elapsed = forTour ? tourTime() : 0;
      if (document.hidden || elapsed === null || elapsed >= duration - .08) {
        stop();
        return;
      }
      const now = context.currentTime;
      filter.gain.cancelScheduledValues(now);
      filter.gain.setValueAtTime(brightness, now);
      const source = context.createBufferSource();
      const envelope = context.createGain();
      source.buffer = decoded;
      source.loop = background;
      source.connect(envelope).connect(filter);
      const gain = envelope.gain;
      gain.setValueAtTime(0, now);
      gain.linearRampToValueAtTime(level, now + (elapsed < .1 ? .012 : .06));
      if (!background) {
        // Finish the ringing chord before the next piano phrase even if
        // the frame rate drops while the full arches are being rendered.
        const end = now + duration - elapsed;
        gain.setValueAtTime(level, Math.max(now + .06, end - .8));
        gain.linearRampToValueAtTime(0, end);
        source.start(now, elapsed < .1 ? 0 : elapsed, duration - elapsed);
      } else {
        source.start(now, elapsed < .1 ? 0 : elapsed);
      }
      current = {source, envelope};
      source.onended = () => {
        source.disconnect();
        envelope.disconnect();
        if (current?.source === source) {
          current = null;
          display('off');
        }
        if (!current && button.dataset.state === 'off') context.suspend().catch(() => {});
      };
      display('playing');
    } catch {
      if (id !== request) return;
      background = false;
      display('error');
      if (context) context.suspend().catch(() => {});
    }
  }

  button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true') {
      muted = true;
      background = false;
      stop();
    } else {
      muted = false;
      background = tourTime() === null;
      play(!background);
    }
  });
  function leave() {
    background = false;
    stop();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  window.addEventListener('pagehide', leave);
  display('off');

  return {
    startTour() { if (!muted) play(true); },
    stopTour(done) {
      if (!done || !background) stop();
    },
    // Keep the piano centered and in tune. Open the upper harmonics as the
    // enamel emerges. Smooth even abrupt slider jumps on the audio clock.
    reveal(amount) {
      const next = -6 + 8 * amount;
      if (next === brightness) return;
      brightness = next;
      if (filter && current) filter.gain.setTargetAtTime(next, context.currentTime, .14);
    }
  };
}
