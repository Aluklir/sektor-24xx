import {t} from './i18n.js';
import { e } from './ui.js';
import { drawDie, facing } from './polyhedra.js';

const tray = document.createElement('div');
tray.className = 'roll-tray';
tray.hidden = true;
tray.setAttribute('role', 'status');
tray.setAttribute('aria-atomic', 'true');
document.body.append(tray);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let active, frame, timeout;

export function clearThrow() {
  cancelAnimationFrame(frame);
  clearTimeout(timeout);
  active = null;
  tray.hidden = true;
  tray.replaceChildren();
}

function palette() {
  const style = getComputedStyle(tray);
  const color = key => style.getPropertyValue('--' + key).trim();
  return {surface: color('panel2'), edge: color('soft'), ink: color('ink'), accent: color('accent'), onAccent: color('on-accent')};
}

function spin(t, i) {
  return [.48 + i*1.1 + t*(.005+i*.0004), .73 - i*1.5 + t*(.008-i*.0005)];
}
function nearestAngle(from, to) {
  return Math.atan2(Math.sin(to-from), Math.cos(to-from));
}
function paint(now) {
  const {started, dice, colors, roll, settleAt} = active;
  const reduced = reducedMotion.matches;
  const settling = roll && (reduced || now >= settleAt);
  const progress = reduced ? 1 : Math.min(1, (now-settleAt)/380);
  dice.forEach(({canvas, sides}, i) => {
    let angles = spin(reduced ? 0 : (settling ? settleAt : now)-started, i);
    if (settling) {
      const target = facing(sides,roll.dice[i].value);
      angles = angles.map((from,j) => from + nearestAngle(from,target[j])*(1-(1-progress)**3));
    }
    const winner = settling && progress === 1 && roll.dice[i].value === roll.best;
    drawDie(canvas,sides,angles,colors,winner ? roll.best : null);
  });
  if (settling && progress === 1) {
    const names = {success:t('Успех'), complication:t('Осложнение'), catastrophe:t('Катастрофа')};
    tray.querySelector('.tray-title').textContent = names[roll.outcome] + ' · ' + roll.best;
    dice.forEach(({caption}, i) => {const d = roll.dice[i]; caption.textContent = d.label + t(' · к') + d.sides + ' = ' + d.value;});
    timeout = setTimeout(clearThrow, 2600);
  } else if (!reduced || roll) frame = requestAnimationFrame(paint);
}

export function beginThrow(pool, requestId) {
  clearThrow();
  tray.innerHTML = '<strong class="tray-title">' + t('Бросок') + '</strong><div class="tray-pool">' + pool.map(die =>
    '<div class="tray-die"><canvas width="240" height="240" aria-hidden="true"></canvas><small>' + t('к') + e(die.sides) + '</small></div>'
  ).join('') + '</div>';
  tray.hidden = false;
  const dice = [...tray.querySelectorAll('.tray-die')].map((el,i) => ({
    sides: pool[i].sides, canvas: el.querySelector('canvas'), caption: el.querySelector('small')
  }));
  active = {requestId, started: performance.now(), dice, colors: palette()};
  paint(active.started);
}

export function finishThrow(roll, requestId) {
  if (active?.requestId !== requestId || active.roll) return;
  if (!roll) { clearThrow(); return; }
  active.roll = roll;
  active.settleAt = Math.max(performance.now(), active.started+760);
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(paint);
}
