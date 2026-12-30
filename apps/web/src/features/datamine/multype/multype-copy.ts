import { createLocaleCopies } from '@tof-hub/i18n';
export interface MultypeCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  loadingTitle: string;
  loadingBody: string;
  loadError: string;
  source: string;
  sourceFile: string;
  total: string;
  categories: string;
  subcategories: string;
  buffs: string;
  exportJson: string;
  exportJsonAria: string;
  openJson: string;
  viewSource: string;
  calculator: string;
  openTab: string;
  buffTooltip: string;
  uncertainLink: string;
  scanHint: string;
  unlinked: string;
  missingText: string;
  purpose: string;
  attack: string;
  defense: string;
  scanResults: string;
  tableView: string;
  rawSearch: string;
  datamined: string;
  sources: string;
  server: string;
  compact: string;
  fullTable: string;
  search: string;
  searchPlaceholder: string;
  clearSearch: string;
  main: string;
  sub: string;
  allMain: string;
  allSub: string;
  all: string;
  emptyTitle: string;
  emptyBody: string;
  subColumns: string;
  files: string;
  zoomOut: string;
  zoomIn: string;
  zoomFit: string;
  zoomFitTitle: string;
  zoomResetTitle: string;
  resetFilters: string;
  filtersActive: string;
  focusTable: string;
  displayMode: string;
  elementCategory: string;
  elemAll: string;
  elemFinal: string;
  elemFire: string;
  elemIce: string;
  elemVolt: string;
  elemPhys: string;
  elemSuper: string;
  tableScale: string;
  pinchHint: string;
  exportImage: string;
  exportTableImage: string;
  currentFilteredTable: string;
  closeExport: string;
  exportQuality: string;
  output: string;
  canvas: string;
  estimatedPng: string;
  raw: string;
  exportPng: string;
  exportPreparing: string;
  exportIcons: string;
  exportRendering: string;
  exportEncoding: string;
  exportReady: string;
  exportComplete: string;
  exportNothing: string;
  exportTooLarge: string;
  exportNarrow: string;
  exportMeasureError: string;
  exportRendererError: string;
  exportBlobError: string;
  guideButton: string;
  guideTitle: string;
  guideCalc: string;
  copyOriginalAria: string;
  copyAll: string;
  copyFile: string;
  copiedOriginal: string;
  copyOriginalFailed: string;
  datasetVersion: string;
  versionUnavailable: string;
  popoverTitle: string;
  datasetKey: string;
  globalKey: string;
  updateAvailable: string;
  updateNotice: string;
  updateDesc: string;
  timeWarning: string;
  howToHelp: string;
  manualRename: string;
  generalCategory: string;
  tiedMatches: string;
  knowledgeLabel: string;
  matchScore: string;
  aiMatchExact: string;
  aiMatchStrong: string;
  aiMatchPartial: string;
  aiSourceFiles: string;
  aiMatrixSet: string;
}

export const MULTYPE_COPY = createLocaleCopies(({
  en: {
    eyebrow: 'MULTYPE',
    title: 'Multiplicative buffs',
    subtitle:
      'Hover over a source for its in-game description. Open it for details and file names. A link alone does not confirm activation or stacking.',
    copyFile: 'Copy',
    copyAll: 'Copy all',
    loadingTitle: 'Loading datamine JSON...',
    loadingBody: 'Building the Main / Sub / Value model and rename dictionary.',
    loadError: 'Load error',
    source: 'Source',
    sourceFile: 'Source file',
    total: 'Total',
    categories: 'categories',
    subcategories: 'subcategories',
    buffs: 'buffs',
    exportJson: 'Export JSON',
    exportJsonAria: 'Download the entire filtered table as JSON',
    openJson: 'Open local JSON',
    viewSource: 'View exporter source',
    calculator: 'Calculator',
    openTab: 'Open in a new tab',
    buffTooltip: 'Buff description',
    uncertainLink: 'Uncertain link',
    scanHint: 'All shows every scanned file, including those without a linked source. Select a server to see only its known links.',
    unlinked: 'No linked source',
    missingText: 'No in-game description linked to this source.',
    purpose: 'Effect',
    attack: 'Attack',
    defense: 'Defense',
    scanResults: 'Scan results',
    tableView: 'Table',
    rawSearch: 'Search original keys or file names…',
    datamined: 'Datamined',
    sources: 'Buff sources',
    server: 'Server',
    compact: 'Compact',
    fullTable: 'Full table',
    search: 'Search',
    searchPlaceholder: 'Search by simulacrum, weapon, effect or file…',
    clearSearch: 'Clear search',
    main: 'Main',
    sub: 'Sub',
    allMain: 'All Main',
    allSub: 'All Sub',
    all: 'All',
    emptyTitle: 'Nothing matched',
    emptyBody: 'Try another mode, clear filters, or remove the search query.',
    subColumns: 'sub columns',
    files: 'files',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    zoomFit: 'Fit',
    zoomFitTitle: 'Fit table to width',
    zoomResetTitle: 'Click to reset to 100%',
    resetFilters: 'Reset filters',
    filtersActive: 'filters active',
    focusTable: 'Focus table',
    displayMode: 'Display',
    elementCategory: 'Element',
    elemAll: 'All',
    elemFinal: 'Final',
    elemFire: 'Flame',
    elemIce: 'Frost',
    elemVolt: 'Volt',
    elemPhys: 'Physical',
    elemSuper: 'Altered',
    tableScale: 'Table scale',
    pinchHint: 'Pinch to zoom',
    exportImage: 'Export image',
    exportTableImage: 'Download the entire filtered table as PNG',
    currentFilteredTable: 'Current filtered table',
    closeExport: 'Close export',
    exportQuality: 'Quality',
    output: 'Output',
    canvas: 'Canvas',
    estimatedPng: 'Est. PNG',
    raw: 'raw',
    exportPng: 'Export PNG',
    exportPreparing: 'Preparing table…',
    exportIcons: 'Loading table icons…',
    exportRendering: 'Rendering image…',
    exportEncoding: 'Encoding PNG…',
    exportReady: 'Ready to export.',
    exportComplete: 'PNG downloaded.',
    exportNothing: 'Nothing to export for the current filters.',
    exportTooLarge: 'This table is too large to export as a single PNG in this browser.',
    exportNarrow: 'Choose a lower quality or narrow the table using the available filters.',
    exportMeasureError: 'Could not measure the table for export.',
    exportRendererError: 'Could not render the table image.',
    exportBlobError: 'Could not encode the PNG.',
    guideButton: 'Buff guide',
    guideTitle: 'Find a buff in the table and learn when to add or multiply its bonus.',
    guideCalc: 'See how buffs stack, what allies add and how much damage gets through RES.',
    copyOriginalAria: 'Copy original key: {key}',
    copiedOriginal: 'Copied original key: {key}',
    copyOriginalFailed: 'Could not copy the original key.',
    datasetVersion: 'Dataset version',
    versionUnavailable: 'Version information is unavailable',
    popoverTitle: 'Dataset details',
    datasetKey: 'Dataset',
    globalKey: 'Global',
    updateAvailable: 'Update available',
    updateNotice: 'Global version is newer than this Multype dataset.',
    updateDesc: 'Refreshing Multype requires a full game export and a large-scale modifier scan.',
    timeWarning: '~2 hours required',
    howToHelp: 'How to help →',
    manualRename: 'Manual rename',
    generalCategory: 'General / No Category',
    tiedMatches: 'Equally ranked matches',
    knowledgeLabel: 'Name from the site dictionary',
    matchScore: 'Filename match score',
    aiMatchExact: 'Filename token matches a reference ID',
    aiMatchStrong: 'Filename token matches a reference field',
    aiMatchPartial: 'Partial filename match',
    aiSourceFiles: 'Source buff files',
    aiMatrixSet: 'Set',
  },
  ru: {
    eyebrow: 'MULTYPE',
    title: 'Мультипликативные усиления',
    subtitle:
      'Наведите на источник, чтобы увидеть описание из игры. Нажмите, чтобы открыть подробности и имена файлов. Связь с файлом сама по себе не подтверждает срабатывание или сложение эффектов.',
    copyFile: 'Копировать',
    copyAll: 'Копировать все',
    loadingTitle: 'Загрузка данных...',
    loadingBody: 'Формируем структуру Main / Sub / Value и словарь переименований.',
    loadError: 'Ошибка загрузки',
    source: 'Источник',
    sourceFile: 'Исходный файл',
    total: 'Всего',
    categories: 'категорий',
    subcategories: 'подкатегорий',
    buffs: 'усилений',
    exportJson: 'Экспорт JSON',
    exportJsonAria: 'Скачать всю таблицу с текущими фильтрами в JSON',
    openJson: 'Открыть локальный JSON',
    viewSource: 'Открыть источник экспортёра',
    calculator: 'В калькуляторе',
    openTab: 'Открыть в новой вкладке',
    buffTooltip: 'Описание бафа',
    uncertainLink: 'Связь не подтверждена',
    scanHint: 'В режиме «Все» видны все файлы скана, включая файлы без привязки. Выберите сервер, чтобы оставить только известные связи с ним.',
    unlinked: 'Без привязки',
    missingText: 'К этому источнику не привязано игровое описание.',
    purpose: 'Эффект',
    attack: 'Атака',
    defense: 'Защита',
    scanResults: 'Скан',
    tableView: 'Таблица',
    rawSearch: 'Поиск по ключам и именам файлов…',
    datamined: 'Датамайн',
    sources: 'Источники бафов',
    server: 'Сервер',
    compact: 'Компактная',
    fullTable: 'Полная таблица',
    search: 'Поиск',
    searchPlaceholder: 'Поиск по симулякру, оружию, эффекту или файлу…',
    clearSearch: 'Очистить поиск',
    main: 'Main',
    sub: 'Sub',
    allMain: 'Все Main',
    allSub: 'Все Sub',
    all: 'Все',
    emptyTitle: 'Ничего не найдено',
    emptyBody: 'Смените режим, сбросьте фильтры или очистите поисковый запрос.',
    subColumns: 'подкатегорий',
    files: 'файлов',
    zoomOut: 'Уменьшить масштаб',
    zoomIn: 'Увеличить масштаб',
    zoomFit: 'По ширине',
    zoomFitTitle: 'Подогнать таблицу по ширине экрана',
    zoomResetTitle: 'Нажмите для сброса на 100%',
    resetFilters: 'Сбросить фильтры',
    filtersActive: 'активных фильтра',
    focusTable: 'Перейти к таблице',
    displayMode: 'Отображение',
    elementCategory: 'Элемент',
    elemAll: 'Все',
    elemFinal: 'Финал',
    elemFire: 'Огонь',
    elemIce: 'Лед',
    elemVolt: 'Электро',
    elemPhys: 'Физ.',
    elemSuper: 'Аберрация',
    tableScale: 'Масштаб таблицы',
    pinchHint: 'Масштаб двумя пальцами',
    exportImage: 'Экспорт изображения',
    exportTableImage: 'Скачать всю таблицу с текущими фильтрами в PNG',
    currentFilteredTable: 'Текущая отфильтрованная таблица',
    closeExport: 'Закрыть экспорт',
    exportQuality: 'Качество',
    output: 'Размер',
    canvas: 'Холст',
    estimatedPng: 'Оценочный размер PNG',
    raw: 'без сжатия',
    exportPng: 'Экспорт PNG',
    exportPreparing: 'Подготавливаем таблицу…',
    exportIcons: 'Загружаем иконки…',
    exportRendering: 'Создаём изображение…',
    exportEncoding: 'Кодируем PNG…',
    exportReady: 'Готово к экспорту.',
    exportComplete: 'PNG скачан.',
    exportNothing: 'При текущих фильтрах экспортировать нечего.',
    exportTooLarge: 'Эта таблица слишком велика для экспорта одним PNG в этом браузере.',
    exportNarrow: 'Выберите качество ниже или сузьте таблицу с помощью фильтров.',
    exportMeasureError: 'Не удалось рассчитать размер таблицы для экспорта.',
    exportRendererError: 'Не удалось создать изображение таблицы.',
    exportBlobError: 'Не удалось закодировать PNG.',
    guideButton: 'Гайд по бафам',
    guideTitle: 'Как найти баф в таблице и понять, когда складывать бонусы, а когда умножать множители.',
    guideCalc: 'Как сочетаются бафы, сколько дают союзники и какой урон проходит через сопротивление цели.',
    copyOriginalAria: 'Скопировать исходный ключ: {key}',
    copiedOriginal: 'Скопирован исходный ключ: {key}',
    copyOriginalFailed: 'Не удалось скопировать исходный ключ.',
    datasetVersion: 'Версия данных',
    versionUnavailable: 'Информация о версии недоступна',
    popoverTitle: 'Сведения о наборе данных',
    datasetKey: 'Датасет',
    globalKey: 'Global',
    updateAvailable: 'Доступно обновление',
    updateNotice: 'Версия Global новее этого набора данных Multype.',
    updateDesc: 'Обновление Multype требует полного экспорта игры и масштабного сканирования модификаторов.',
    timeWarning: 'Требуется ~2 часа',
    howToHelp: 'Как помочь →',
    manualRename: 'Ручной rename',
    generalCategory: 'Общее / без категории',
    tiedMatches: 'Равнозначные совпадения',
    knowledgeLabel: 'Название из словаря сайта',
    matchScore: 'Оценка сходства по имени файла',
    aiMatchExact: 'Часть имени файла совпадает с ID в справочнике',
    aiMatchStrong: 'Часть имени файла совпадает с полем справочника',
    aiMatchPartial: 'Частичное совпадение имени файла',
    aiSourceFiles: 'Исходные buff-файлы',
    aiMatrixSet: 'Комплект',
  },
}) satisfies Pick<Record<'en' | 'ru', MultypeCopy>, 'en' | 'ru'>);
