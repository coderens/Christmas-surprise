// Both buttons control the same uninterrupted audio track.
export function setupMusic() {
  const song = document.getElementById('song');
  const sound = document.getElementById('sound');
  const trackTitle = sound.title;
  const mailSound = sound.cloneNode(true);
  mailSound.id = 'mail-sound';
  document.getElementById('close-mail').before(mailSound);
  const controls = [sound, mailSound];
  const gestures = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  let manuallyPaused = false;
  song.volume = 0.45;

  function update() {
    const active = !song.paused && !song.ended && !song.error;
    const label = active ? `Pause ${trackTitle}` : `Play ${trackTitle}`;
    for (const button of controls) {
      button.classList.toggle('playing', active);
      button.setAttribute('aria-label', label);
      button.title = label;
    }
  }

  function playMusic() {
    if (manuallyPaused || !song.paused) return;
    const result = song.play();
    if (result) result.catch(update);
  }

  function toggle() {
    if (song.paused) {
      manuallyPaused = false;
      playMusic();
    } else {
      manuallyPaused = true;
      song.autoplay = false;
      song.pause();
    }
    update();
  }

  // A browser may need a real tap or key press before it permits sound.
  function firstGesture(event) {
    if (manuallyPaused || event.target.closest?.('.sound')) return;
    if (
      event.type === 'keydown' &&
      (event.repeat ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        !['Enter', ' '].includes(event.key))
    )
      return;
    if (event.type === 'pointerdown' && event.pointerType !== 'mouse') return;
    playMusic();
  }

  for (const event of gestures)
    document.addEventListener(event, firstGesture, { capture: true, passive: true });
  for (const button of controls) button.addEventListener('click', toggle);
  for (const event of ['play', 'pause', 'ended', 'error']) song.addEventListener(event, update);
  song.addEventListener(
    'playing',
    () => {
      for (const event of gestures) document.removeEventListener(event, firstGesture, true);
      update();
    },
    { once: true }
  );

  update();
  playMusic();
}
