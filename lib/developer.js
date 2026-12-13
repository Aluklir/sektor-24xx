import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {Game} from './game.js';
import {Store, problem} from './store.js';

// The private half is held by the developer. Only its SHA-256 digest is distributed.
const ownerDigest = Buffer.from('e11da4af6c38ba9460d0fe35409920fe7a52089534efd65fdbf15b72d86f7284','hex');

export function developerAccess(expectedDigest = ownerDigest) {
  const sessions = new Set();
  return {
    unlock(key) {
      if (typeof key !== 'string' || !timingSafeEqual(createHash('sha256').update(key.trim()).digest(), expectedDigest)) {
        throw problem(403,'Доступ закрыт.');
      }
      const session = randomBytes(32).toString('hex');
      sessions.add('sector_dev=' + session);
      return 'sector_dev=' + session + '; HttpOnly; SameSite=Strict; Path=/api';
    },
    authorized(cookie = '') {
      return cookie.split(';').some(part => sessions.has(part.trim()));
    },
    lock(cookie = '') {
      for (const part of cookie.split(';')) sessions.delete(part.trim());
    }
  };
}

const sample = 'Осматриваю платформу и сверяю номер вагона с записью в журнале.';
const narrator = {
  async turn(c, mode) {
    if (mode === 'opening') return {reply:{kind:'scene',text:'На пустой платформе мигает табло. Последний поезд должен прибыть через минуту.',
      map:{id:'platform',name:'Северная платформа',terrain:'station'},
      clues:[{text:'Диспетчер оставил в журнале номер вагона.',tags:['станция']}],
      lore:[{text:'После полуночи станция принимает только почтовые поезда.',tags:['транспорт']}],
      impulse:{equipment:[{name:'Карманный фонарь'}],resources:[{name:'Заряд',max:6,recovery:'Зарядить на станции'}]}}};
    return {reply:{kind:'scene',text:'В журнале появляется отметка о проверке. На соседнем пути загорается сигнальный фонарь.',impulse:{}}};
  },
  async rephrase() { return {text:'На табло появилась запись. Со стороны путей виден свет фонаря.'}; },
  async summarize() { return {summary:'Герой исследует ночную станцию и сверяет записи диспетчера.'}; },
  shouldSummarize() { return false; }
};

export function developerWorkspace() {
  const store = new Store(':memory:');
  const game = new Game(store,narrator);
  const fixtures = new Map();
  async function seed(system) {
    let c = game.create({system,title:'Тест · ' + (system === 'impulse' ? 'Impulse' : '24XX'),world:'Ночная железнодорожная станция',
      goal:'Найти вагон из журнала',difficulty:'medium'});
    const id = c.id;
    const draft = {name:'Ада',origin:'Дежурная по станции. Знает расписание ночных поездов и ведёт журнал всех прибывающих вагонов.',
      appearance:'Короткие седые волосы выбиваются из-под форменной фуражки. На рукаве синей куртки пришита светоотражающая полоса, а на поясе висит связка станционных ключей.'};
    try {
      if (system === 'impulse') {
        const saved = store.read(id);
        saved.draft = {...draft,statNotes:'Знает станцию и расписание. Замечает подмену записей в журнале.',
          stats:{'Уровень':7,'Опыт':1280,'Внимательность':24,'Знание маршрутов':86},maxHp:32,talents:['Наблюдение']};
        c = store.save(saved);
      } else {
        c = await game.command(id,{type:'draft',revision:c.rev,draft:{...draft,specialty:'Связист',
          skills:[{name:'Наблюдение',die:12}],gear:[{name:'Фонарь'}]}});
      }
      await game.command(id,{type:'start',revision:c.rev});
      return {id,sample};
    } catch (error) {
      game.remove(id,game.get(id).rev);
      throw error;
    }
  }
  return {game,close:()=>store.close(),
    async open(system) {
      if (!['impulse','24xx'].includes(system)) throw problem(400,'Выберите игровую систему.');
      if (!fixtures.has(system)) fixtures.set(system,seed(system));
      try {
        const fixture = await fixtures.get(system);
        if (store.lookup.get(fixture.id)) return fixture;
      } catch (error) { fixtures.delete(system); throw error; }
      fixtures.delete(system);
      return this.open(system);
    }
  };
}
