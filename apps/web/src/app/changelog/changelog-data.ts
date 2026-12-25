export interface ChangelogChange {
  section: string;
  href?: string;
  tag: 'UI' | 'FEATURE' | 'DATA' | 'FIX';
  text: {en: string; ru: string};
}

export interface ChangelogRelease {
  version: string;
  /** Use label for app/site releases; otherwise the title is v{version}. */
  label?: {en: string; ru: string};
  history?: true;
  date: string;
  client: string;
  clientRu: string;
  summary?: {en: string; ru: string};
  changes: ChangelogChange[];
}

// Historical editorial releases. Add new public notes in published-notes/ instead.
// Sections: Live Capture, Tools, Ranking, Titan Calculator, Info, Datamine,
// Raids, OOW, Bygone, Sequential, FCE, Items, Multype, Hub & Site, Site.
// Keep copy about visible changes; internal implementation belongs in docs.
export const CHANGELOG_DATA: ChangelogRelease[] = [
  {
    version: '6.6.1', date: '23.12.2026', client: 'Korea Dev 2', clientRu: 'Корея Dev 2',
    changes: [
      {section: 'Info', href: '/info/simulacra/?server=gacha&char=nemesisbs', tag: 'DATA', text: {en: 'Updated Thorned Canopy, Nemesis - Dawnshade’s traits and the Resilient Heart set.', ru: 'Обновлены «Колючий полог», черты Немезиды и комплект «Стойкое сердце».'}},
      {section: 'FCE', href: '/datamine/fce/?mode=standard&boss=boss-hum-055', tag: 'DATA', text: {en: 'Darkness: Taotie — portrait and four mechanics.', ru: 'Тьма: Таоте — портрет и четыре механики.'}},
      {section: 'Sequential', href: '/datamine/seq/#effective', tag: 'DATA', text: {en: 'Added portraits and names for Baggis (36) and Abyssant: Nakya (37).', ru: 'Добавлены портреты и имена Бэггиса (36) и Накии (37).'}},
      {section: 'Raids', href: '/datamine/raids/', tag: 'DATA', text: {en: 'Five combat tips for Brain in a Vat.', ru: 'Пять подсказок для боя с боссом «Мозг в колбе».'}},
      {section: 'Info', href: '/info/arts/', tag: 'DATA', text: {en: 'Event backgrounds from 6.4, 6.5 and 6.6.', ru: 'Фоны событий из версий 6.4, 6.5 и 6.6.'}},
    ],
  },
  {
    version: 'build-snapshot-import-20261211', label: {en: 'Build imports', ru: 'Импорт билдов'},
    date: '11.12.2026', client: 'Tools', clientRu: 'Инструменты',
    changes: [
      {section: 'Tools', href: '/tools/build/', tag: 'FIX', text: {en: 'Builds exported during capture can be imported again without a new scan.', ru: 'Билды, сохранённые во время сбора данных, можно импортировать без повторного скана.'}},
    ],
  },
  {
    version: 'capture-2.3.1', label: {en: 'Live Capture 2.3.1', ru: 'Live Capture 2.3.1'},
    date: '09.12.2026', client: 'Tools', clientRu: 'Инструменты',
    changes: [
      {section: 'Live Capture', href: '/tools/capture/', tag: 'FIX', text: {en: 'Fixed Taiwan Live detection in the launcher.', ru: 'Исправлено распознавание Taiwan Live в лаунчере.'}},
      {section: 'Tools', href: '/tools/build/', tag: 'FIX', text: {en: 'Build imports explain why gear was not ranked.', ru: 'При импорте билда видно, почему экипировка не попала в рейтинг.'}},
    ],
  },
  {
    version: 'capture-2.3.0',
    label: {en: 'Live Capture 2.3.0', ru: 'Live Capture 2.3.0'},
    date: '08.12.2026', client: 'Tools · Datamine', clientRu: 'Инструменты · Датамайн',
    summary: {
      en: 'Taiwan and Korea capture support, account counters in Players imports and updated S16 raid rankings.',
      ru: 'Поддержка захвата данных Тайваня и Кореи, счётчики аккаунта при импорте Players и обновление рейтингов рейдов S16.',
    },
    changes: [
      {section: 'Live Capture', href: '/tools/capture/', tag: 'FIX', text: {
        en: 'Fixed regional packet handling for Taiwan and Korea. Taiwan login no longer blocks account data collection.',
        ru: 'Исправлена обработка региональных пакетов Тайваня и Кореи. Вход на тайваньский сервер больше не блокирует сбор данных аккаунта.',
      }},
      {section: 'Live Capture', href: '/tools/capture/', tag: 'FIX', text: {
        en: 'An absent pet and an empty supercomputing list no longer leave capture incomplete. Players files now retain your account counters, including top-up and days logged in.',
        ru: 'Отсутствие питомца и пустой список суперкомпьютеров больше не оставляют сбор незавершённым. Файлы Players сохраняют счётчики вашего аккаунта, включая пополнения и дни входа.',
      }},
      {section: 'Tools', href: '/tools/build/', tag: 'UI', text: {
        en: 'Taiwan and Korea top-ups show TWD or KRW, with an approximate USD amount on the next line.',
        ru: 'Пополнения Тайваня и Кореи показываются в TWD или KRW, приблизительная сумма в USD расположена на следующей строке.',
      }},
      {section: 'Raids', href: '/datamine/raids/?tab=ranking', tag: 'DATA', text: {
        en: 'Updated Season 16 raid rankings, including Taiwan results.',
        ru: 'Обновлены рейтинги рейдов сезона 16, включая результаты Тайваня.',
      }},
    ],
  },
  {
    version: 'titan-calculator', label: {en: 'Titan Calculator', ru: 'Калькулятор Titan'},
    date: '09.11.2026', client: 'Tools', clientRu: 'Инструменты',
    summary: {en: 'Added Titan Calculator.', ru: 'Добавлен калькулятор Titan.'},
    changes: [{section: 'Titan Calculator', href: '/tools/titan/', tag: 'FEATURE', text: {
      en: 'Import damage screenshots or enter values to compare Titan stat combinations with your current set.',
      ru: 'Загрузите скриншоты урона или введите значения, чтобы сравнить комбинации Titan-статов со своим набором.',
    }}],
  },
  {
    version: '6.4.1', date: '29.10.2026', client: 'Global Live', clientRu: 'Глобал Live',
    summary: {en: 'Added Raids and Live Capture 2.2.0. Updated game data to Global Live.', ru: 'Добавлены рейды и Live Capture 2.2.0. Игровые данные обновлены до Global Live.'},
    changes: [
      {section: 'Raids', href: '/datamine/raids/', tag: 'FEATURE', text: {
        en: 'Added Original and MMO raid guides, boss stats, rewards and seasonal team rankings with regional comparisons.',
        ru: 'Добавлены рейды Original и MMO: механики, характеристики боссов, награды и сезонные рейтинги команд со сравнением регионов.',
      }},
      {section: 'Live Capture', href: '/tools/capture/', tag: 'FIX', text: {
        en: 'Live Capture 2.2.0 fixes packet loss during collection, including missing matrices on build cards.',
        ru: 'Live Capture 2.2.0 исправляет потерю игровых пакетов при сборе, в том числе пропадающие матрицы в карточках билдов.',
      }},
      {section: 'Hub & Site', tag: 'DATA', text: {en: 'Updated game data to the Global Live client.', ru: 'Игровые данные обновлены до клиента Global Live.'}},
      {section: 'Site', href: '/contribute/', tag: 'FEATURE', text: {en: 'Published the source code and self-hosting instructions.', ru: 'Опубликованы исходный код и инструкция по запуску своей копии сайта.'}},
    ],
  },
  {
    version: '6.4.10', date: '17.10.2026', client: 'Korea Dev 2', clientRu: 'Корея Dev 2',
    summary: {en: 'Updated game data to 6.4.10 and added version history.', ru: 'Обновлены игровые данные до 6.4.10 и добавлена история версий.'},
    changes: [
      {section: 'Hub & Site', tag: 'FEATURE', text: {en: 'Added game-version history and a patcher download on the home page.', ru: 'На главной странице добавлены история версий игры и скачивание патчера.'}},
      {section: 'Bestiary & FCE', tag: 'DATA', text: {en: 'Added Devourer mechanics and a boss card.', ru: 'Добавлены механики Devourer и карточка босса.'}},
      {section: 'OOW', tag: 'FIX', text: {en: 'Corrected MMO enemy rosters and regional season dates.', ru: 'Исправлены составы противников MMO и региональные даты сезонов.'}},
      {section: 'Items', tag: 'FIX', text: {en: 'Added a separate gold rarity for MMO food.', ru: 'Для еды MMO добавлено отдельное золотое качество.'}},
    ],
  },
  {
    version: '6.3.9', date: '31.08.2026', client: 'Korea Dev 1', clientRu: 'Корея Dev 1',
    summary: {en: 'Updated Origin of War and added Bygone scaling charts.', ru: 'Обновлены Истоки войны и добавлены графики характеристик Былого фантазма.'},
    changes: [
      {section: 'OOW', tag: 'UI', text: {en: 'Updated season cards and affix details.', ru: 'Обновлены карточки сезонов и описание аффиксов.'}},
      {section: 'Bygone', tag: 'FEATURE', text: {en: 'Added floor charts for enemy HP and ATK, with range selection and weakness indicators.', ru: 'Добавлены графики HP и атаки противников по этажам, выбор диапазона и индикаторы уязвимостей.'}},
      {section: 'Bestiary & FCE', tag: 'DATA', text: {en: 'Added links between enemy entries across combat modes.', ru: 'Добавлены переходы к одному противнику из разных боевых режимов.'}},
      {section: 'Items', tag: 'FIX', text: {en: 'Added item icon previews and corrected item names.', ru: 'Добавлены предпросмотр иконок и исправления названий предметов.'}},
    ],
  },
  {
    version: '6.3.0', date: '21.08.2026', client: 'Korea Dev 1', clientRu: 'Корея Dev 1',
    summary: {en: 'Updated Datamine to 6.3.0.', ru: 'Данные Датамайна обновлены до 6.3.0.'},
    changes: [
      {section: 'OOW', tag: 'DATA', text: {en: 'Updated Season 23 waves and bosses.', ru: 'Обновлены волны и боссы сезона 23.'}},
      {section: 'Sequential', tag: 'DATA', text: {en: 'Updated boss stages and scaling values.', ru: 'Обновлены этапы с боссами и рост характеристик.'}},
      {section: 'FCE', tag: 'DATA', text: {en: 'Updated boss mechanics and cards.', ru: 'Обновлены механики и карточки боссов.'}},
      {section: 'Items', tag: 'DATA', text: {en: 'Updated Gacha and MMO items.', ru: 'Обновлены предметы Gacha и MMO.'}},
      {section: 'Multype', tag: 'DATA', text: {en: 'Updated Multype data.', ru: 'Обновлены данные Multype.'}},
    ],
  },
  {
    version: '6.2.5', date: '14.08.2026', client: 'Korea Dev 2', clientRu: 'Корея Dev 2',
    summary: {en: 'Updated boss and season data.', ru: 'Обновлены данные боссов и сезонов.'},
    changes: [
      {section: 'FCE', tag: 'DATA', text: {en: 'Added missing boss descriptions.', ru: 'Добавлены отсутствующие описания боссов.'}},
      {section: 'OOW', tag: 'DATA', text: {en: 'Updated seasons and buff descriptions.', ru: 'Обновлены сезоны и описания усилений.'}},
      {section: 'Items', tag: 'FIX', text: {en: 'Corrected item names.', ru: 'Исправлены названия предметов.'}},
    ],
  },
  {
    version: 'hub', label: {en: 'ToF Hub launch', ru: 'Запуск ToF Hub'}, history: true,
    date: '08–10.2026', client: 'Project history', clientRu: 'История проекта',
    summary: {en: 'Launched Info, Tools and Datamine on ToF Hub.', ru: 'В ToF Hub запущены разделы Инфо, Инструменты и Датамайн.'},
    changes: [
      {section: 'Info', tag: 'FEATURE', text: {en: 'Added searchable catalogs for simulacra, weapons, matrices, relics, pets, food and cosmetics, with separate Gacha and MMO data.', ru: 'Добавлены каталоги симулякров, оружия, матриц, реликвий, питомцев, еды и косметики с поиском и раздельными данными Gacha и MMO.'}},
      {section: 'Datamine', tag: 'FEATURE', text: {en: 'Added seasons, enemy rosters and stats for combat modes.', ru: 'Добавлены сезоны, составы противников и характеристики для боевых режимов.'}},
      {section: 'Ranking', href: '/tools/ranking/', tag: 'FEATURE', text: {en: 'Added player and gear rankings with element, role and region filters.', ru: 'Добавлены рейтинги игроков и экипировки с фильтрами по стихиям, ролям и регионам.'}},
      {section: 'Live Capture', href: '/tools/capture/', tag: 'FEATURE', text: {en: 'Added a Windows app for importing builds, wish history and player profiles.', ru: 'Добавлено Windows-приложение для импорта билдов, истории круток и профилей игроков.'}},
      {section: 'Tools', tag: 'FEATURE', text: {en: 'Added Build cards with PNG export, Gear optimizer, Wish Tracker and Comp showcase.', ru: 'Добавлены карточки билдов с экспортом в PNG, оптимайзер экипировки, трекер круток и конструктор составов.'}},
    ],
  },
];
