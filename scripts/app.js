import { createLetter } from './letter.js';
import { setupMusic } from './music.js';
import { createOpening } from './opening.js';
import { createParticles } from './particles/renderer.js';
import { createPresents } from './presents.js';
import { createTree } from './tree.js';

// Each gift has one button, one wrapping style and one destination.
function startChristmasCard() {
  const gifts = [
    { name: 'flowers', paper: [92, 124, 255], ribbon: [207, 141, 255], height: 1.68, yaw: -0.48 },
    { name: 'letter', paper: [248, 44, 43], ribbon: [255, 201, 95], height: 1.56, yaw: 0.29 },
    { name: 'heart', paper: [179, 83, 236], ribbon: [230, 204, 255], height: 1.88, yaw: 0.68 },
  ];
  const byId = id => document.getElementById(id);
  const home = byId('christmas');
  const flowers = byId('flowers');
  const heart = byId('surprise');
  const exit = byId('exit');
  const canvas = byId('gl');
  const bouquetLabel = canvas.getAttribute('aria-label');
  const buttons = [...document.querySelectorAll('.present')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const presents = createPresents(buttons, gifts);
  const tree = createTree(byId('ascii'), presents, motion);
  const particles = createParticles(canvas, motion);
  const opening = createOpening(byId('unwrap'), gifts, motion);
  const showLetter = createLetter(returnHome, motion);
  let scene = 'tree';
  let selected = 0;

  function returnHome() {
    scene = 'tree';
    particles.stop();
    flowers.hidden = heart.hidden = exit.hidden = true;
    flowers.inert = home.inert = false;
    home.hidden = false;
    tree.refresh();
    buttons[selected].focus({ preventScroll: true });
  }

  function showHeart() {
    heart.hidden = false;
    byId('sky').prepend(canvas);
    canvas.setAttribute('aria-label', 'A heart of purple lights for Rain.');
    heart.classList.remove('in');
    void heart.offsetWidth;
    heart.classList.add('in');
    particles.show('heart');
  }

  function reveal(name) {
    home.hidden = true;
    if (name === 'letter') {
      showLetter();
    } else if (name === 'heart') {
      showHeart();
    } else {
      flowers.hidden = false;
      flowers.inert = true;
      flowers.prepend(canvas);
      canvas.setAttribute('aria-label', bouquetLabel);
      particles.show('flowers');
    }
  }

  function openGift(index) {
    if (scene !== 'tree') return;
    const { name } = gifts[index];
    const bounds = buttons[index].querySelector('canvas').getBoundingClientRect();
    selected = index;
    scene = 'opening';
    home.inert = true;
    opening.start(index, bounds, {
      onReveal: () => reveal(name),
      onCancel: returnHome,
      onFinish() {
        scene = name;
        if (scene === 'letter') return;
        flowers.inert = false;
        exit.hidden = false;
        exit.focus({ preventScroll: true });
      },
    });
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (scene === 'tree') tree.frame(now);
    if (scene === 'opening') opening.frame(now);
    if (!flowers.hidden || !heart.hidden) particles.frame(now);
  }

  buttons.forEach((button, index) => button.addEventListener('click', () => openGift(index)));
  exit.addEventListener('click', returnHome);
  heart.addEventListener('click', showHeart);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (scene === 'opening') opening.cancel();
    else if (scene === 'flowers' || scene === 'heart') returnHome();
  });

  tree.refresh();
  requestAnimationFrame(frame);
  requestAnimationFrame(particles.warmBouquet);
}

setupMusic();
startChristmasCard();
