// Each terrain has its own graph. The final two sectors are fixed at creation
// and stay off the player's map until a scene reveals them.
const layouts = {
  city: {
    pattern: /город|квартал|улиц|рынок|портов|переул|urban|city|town/i,
    names: [ ['Площадь', 'Перекрёсток'], ['Торговый ряд', 'Главная улица'], ['Переулок', 'Боковая улица'], ['Внутренний двор', 'Двор у арки'], ['Задний проход', 'Крытый проезд'], ['Закрытый двор', 'Потайной вход'] ],
    points: [[44,58],[76,32],[19,45],[46,17],[77,76],[20,82]],
    edges: [[0,1],[0,2],[1,3],[2,3],[1,4],[2,5],[4,5]],
  },
  station: {
    pattern: /станци|вокзал|метро|корабл|космопорт|база|отсек|station|ship|terminal/i,
    names: [ ['Входной зал', 'Приёмный отсек'], ['Галерея', 'Центральный проход'], ['Смотровой ярус', 'Открытая площадка'], ['Пост дежурного', 'Переход'], ['Служебный коридор', 'Технический отсек'], ['Боковой люк', 'Резервный проход'] ],
    points: [[14,50],[40,50],[41,18],[68,50],[87,50],[68,81]],
    edges: [[0,1],[1,2],[1,3],[3,4],[3,5]],
  },
  woods: {
    pattern: /лес|роща|джунгл|чащ|тайга|forest|jungle|wood/i,
    names: [ ['Развилка', 'Опушка'], ['Сухая тропа', 'Тропа между корней'], ['Лощина', 'Просека'], ['Поляна', 'Берег ручья'], ['Заросший лаз', 'Тропа под буреломом'], ['Лесная ложбина', 'Скрытая низина'] ],
    points: [[41,57],[19,34],[70,43],[84,19],[12,71],[72,81]],
    edges: [[0,1],[0,2],[2,3],[1,4],[2,5]],
  },
  inside: {
    pattern: /здани|дом|интерьер|замок|башн|дворец|храм|помещ|building|interior|castle|house/i,
    names: [ ['Вестибюль', 'От входа'], ['Главный зал', 'Общая комната'], ['Лестничная площадка', 'Галерея'], ['Внутренний коридор', 'Пролёт'], ['Боковая комната', 'Кладовая'], ['Задняя лестница', 'Скрытая ниша'] ],
    points: [[15,51],[43,51],[44,22],[67,51],[85,27],[68,79]],
    edges: [[0,1],[1,2],[1,3],[3,4],[3,5],[2,5]],
  },
  ruins: {
    pattern: /руин|развал|завал|туннел|тоннел|пещер|подзем|шахт|ruin|cave|mine|dungeon/i,
    names: [ ['Устье прохода', 'Пролом'], ['Развилка', 'Сводчатый ход'], ['Каменный уступ', 'Осевший свод'], ['Тупиковый рукав', 'Груда обломков'], ['Узкий лаз', 'Боковая щель'], ['Дальняя полость', 'Скрытая камера'] ],
    points: [[14,44],[36,50],[60,29],[38,79],[76,54],[86,25]],
    edges: [[0,1],[1,2],[1,3],[2,4],[4,5]],
  },
  shore: {
    pattern: /берег|набережн|причал|остров|болот|рек[аи]|побереж|озер|lake|coast|shore|river|swamp/i,
    names: [ ['Высокий берег', 'Береговая кромка'], ['Отмель', 'Низкий берег'], ['Коса', 'Брод'], ['Выступ', 'Каменный гребень'], ['Боковая протока', 'Тихая заводь'], ['Заросший рукав', 'Скрытая бухта'] ],
    points: [[24,63],[45,50],[68,33],[84,19],[58,80],[20,30]],
    edges: [[0,1],[1,2],[2,3],[1,4],[0,5]],
  },
  open: {
    pattern: /.*/,
    names: [ ['Точка обзора', 'Открытый участок'], ['Граница участка', 'Ближние подступы'], ['Возвышение', 'Выступ'], ['Низина', 'Дальний край'], ['Укрытие', 'Закрытый участок'], ['Узкий проход', 'Скрытая впадина'] ],
    points: [[42,52],[17,35],[65,23],[75,60],[44,79],[88,82]],
    edges: [[0,1],[0,2],[0,3],[2,3],[1,4],[3,5]],
  },
};

function seeded(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return () => {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    return hash / 4294967296;
  };
}

export function generateLocation({id = 'start', name = 'Текущая локация', terrain = '', seed = id} = {}) {
  const layout = Object.values(layouts).find(candidate => candidate.pattern.test(terrain || name));
  const random = seeded([seed, id, terrain, name].join('|'));
  const flip = random() < 0.5;
  const sectors = layout.names.map((names, i) => ({
    id: 'p' + (i + 1), name: names[Math.floor(random() * names.length)], description: '',
    x: (flip ? 100 - layout.points[i][0] : layout.points[i][0]), y: layout.points[i][1],
    visible: i < 3, links: [],
  }));
  for (const [from, to] of layout.edges) {
    sectors[from].links.push(sectors[to].id);
    sectors[to].links.push(sectors[from].id);
  }
  return {
    id, name, terrain,
    city: '', district: '', street: '', building: '', address: '',
    currentSectorId: sectors.find(s => s.visible)?.id || sectors[0]?.id || null,
    sectors
  };
}

export const createTerrain = generateLocation;

export function publicLocation(location) {
  if (!location) return null;
  const sectors = location.sectors.filter(s => s.visible === true);
  const ids = new Set(sectors.map(s => s.id));
  return {
    id: location.id, name: location.name, terrain: location.terrain,
    city: location.city || '', district: location.district || '', street: location.street || '',
    building: location.building || '', address: location.address || '', currentSectorId: location.currentSectorId || null,
    sectors: sectors.map(({id, name, description, links, x, y}) => ({
      id, name, description, x, y, links: links.filter(target => ids.has(target)),
    })),
  };
}
