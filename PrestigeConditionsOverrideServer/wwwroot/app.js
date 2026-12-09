/* ============================================================================
 * Prestige Override web dashboard
 * No build step, no dependencies, no network except /prestigeoverride/api/*.
 *
 * Sections in this file:
 *   1. constants
 *   2. i18n (en / ru)
 *   3. small utils
 *   4. app state (lang, theme, section, config draft, live prestige view)
 *   5. toasts
 *   6. api
 *   7. icons
 *   8. dropdown, catalogs and the picker overlay (type chooser, item / id picker, small forms)
 *   9. config editor core (unsaved-changes savebar, save, discard)
 *  10. sections (overview / conditions / levels / rewards / quests / settings)
 *  11. shell + router + mount
 * ==========================================================================*/

/* ---------------------------------------------------------------- 1. consts */

const API = "/prestigeoverride/api";
const LANG_KEY = "prestigeoverride.ui.lang";
const THEME_KEY = "prestigeoverride.ui.theme";
const PICK_MAX = 100;
/** Uploaded images: the in-game url prefix, the size cap and the name rule (mirrors the server). */
const IMG_PREFIX = "/files/prestige/pco/";
const IMG_MAX_BYTES = 4 * 1024 * 1024;
const IMG_NAME_RE = /^[A-Za-z0-9_-]{1,48}$/;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PICK_DEBOUNCE_MS = 120;

/** Reward types offered first; the rest of the RewardType enum sits under "more types". */
const REWARD_TYPES_MAIN = ["Item", "CustomizationDirect", "Skill", "ExtraDailyQuest", "Stub"];
const REWARD_TYPES_MORE = [
  "Experience", "StashRows", "TraderStanding", "TraderUnlock", "Achievement",
  "Pockets", "Quest", "AssortmentUnlock", "ProductionScheme",
];
/** Types whose `target` is a trader id picked from the server catalog. */
const TRADER_TYPES = new Set(["TraderStanding", "TraderUnlock"]);
/** Types that are only a number. */
/* ExtraDailyQuest has a fixed server-side target (the server fills it in); only a count is sent as `value`. */
const NUMBER_TYPES = new Set(["Experience", "StashRows", "ExtraDailyQuest"]);
/** Types with a free-text target (no catalog behind them). */
const FREE_TARGET_TYPES = new Set(["Achievement", "Pockets", "Quest", "AssortmentUnlock", "ProductionScheme"]);

/** Server catalogs: key -> endpoint. */
const CAT_URLS = {
  items: `${API}/items`,
  customization: `${API}/catalog/customization`,
  traders: `${API}/catalog/traders`,
  quests: `${API}/catalog/quests`,
  skills: `${API}/catalog/skills`,
  hideout: `${API}/catalog/hideout`,
};


/* ------------------------------------------------------------------ 2. i18n */

const I18N = {
  en: {
    brandSub: "Server console",
    loading: "Loading…",
    none: "none",
    on: "On",
    off: "Off",
    enabled: "Enabled",
    disabled: "Disabled",
    discard: "Discard unsaved edits?",
    unsaved: "Unsaved changes",
    noPrestiges: "The server returned no prestige elements.",

    navGroup: {
      overview: "Overview",
      config: "Prestige config",
      system: "System",
    },
    nav: {
      home: "Overview",
      conditions: "Conditions",
      levels: "Levels",
      rewards: "Rewards",
      images: "Images",
      quests: "Quests",
      settings: "Settings",
    },
    act: {
      refresh: "Refresh",
      reload: "Reload",
      reloadDisk: "Reload from disk",
      apply: "Re-apply",
      save: "Save",
      discard: "Discard",
      add: "Add",
      remove: "Remove",
      dismiss: "Dismiss",
      cancel: "Cancel",
      up: "Move up",
      down: "Move down",
      customize: "Customize",
      resetGame: "Reset to game defaults",
    },

    theme: {
      label: "Theme",
      dark: "Dark",
      light: "Light",
      hint: "Stored in this browser. Follows your system preference on first visit.",
      toggle: "Switch theme",
    },

    links: {
      label: "Project links",
      githubTip: "Source code on GitHub",
      spmodTip: "Prestige Conditions Override on sp-mod (opens in a new tab)",
    },

    settings: {
      mod: "Mod switches",
      modNote: "Saved to config/mod.json. Each switch takes effect on the next apply, which a save runs immediately.",
      language: "Language",
      languageHint: "Applies only to this web UI. Stored in the browser. Default: English.",
      en: "English",
      ru: "Russian",
      maintenance: "Maintenance",
      maintenanceHint: "Reload re-reads every config file from disk and applies it. Re-apply restores the untouched prestige data and applies the saved config again.",
      raw: "Raw config files",
      rawNote: "Read-only view of what the server currently has. Edit values in the sections above, or edit the files by hand and use Reload from disk.",
    },

    mod: {
      enabled: "Mod enabled",
      enableConditions: "Patch conditions",
      enableLevels: "Add / remove levels",
      enableQuestPatches: "Patch quests",
      enableRewards: "Override rewards",
      verboseLogging: "Verbose logging",
    },
    modHelp: {
      enabled: "Master switch. Off restores the game's own prestige data.",
      enableConditions: "Apply level, skill, hideout and roubles requirements from conditions.json.",
      enableLevels: "Remove and create prestige levels from levels.json. Runs first, so new levels can be targeted by the other switches.",
      enableQuestPatches: "Apply the quest blacklist and start-condition overrides from quests.json.",
      enableRewards: "Apply the reward lists from rewards.json (only prestiges with override on).",
      verboseLogging: "Log one line per change to the server log.",
    },

    kpi: {
      mod: "Mod",
      prestiges: "Prestiges",
      overridden: "Overridden rewards",
      overriddenHint: "of {n} prestiges",
      changes: "Applied changes",
      warnings: "Warnings",
    },
    overview: {
      system: "System",
      mod: "Mod",
      modVersion: "Mod version",
      sptVersion: "SPT version",
      webUi: "Web UI",
      hint: "Every save restores the untouched prestige data and applies the whole config again, so no server restart is needed.",
    },
    report: {
      title: "Apply report",
      last: "Last apply",
      none: "Nothing has been applied yet.",
      clean: "No warnings",
      conditions: "Condition changes",
      quests: "Quest changes",
      rewards: "Reward changes",
      levels: "Level changes",
      line: "{c} conditions, {q} quests, {r} rewards, {l} levels",
      warnCount: "{n} warning(s)",
    },

    cond: {
      intro: "A prestige without a custom entry keeps the game's own conditions. Customize copies them into config/conditions.json so you can edit them. An empty skill or hideout list removes every condition of that kind.",
      prestige: "Prestige {n}",
      prestigeShort: "P{n}",
      custom: "Custom",
      game: "Game defaults",
      gameNote: "No entry in conditions.json: the game's conditions apply.",
      level: "Player level",
      roubles: "Roubles",
      keep: "keep game value",
      skills: "Skill levels",
      hideout: "Hideout areas",
      skill: "Skill",
      hideoutArea: "Hideout area",
      minLevel: "Minimum level",
      noneRemoved: "Empty: all conditions of this kind are removed.",
      questsTitle: "Other conditions (read-only)",
      questsNote: "Quest conditions left after the quest blacklist, plus items and any other kinds the game defines. Edit the blacklist in the Quests section.",
      noQuests: "None.",
      duplicate: "That entry already exists.",
      kinds: { quest: "Quest", item: "Item" },
    },

    lv: {
      intro: "Add prestige levels or remove existing ones. The list is what the server serves right now, in order. Changes apply on save, with no restart. Set the requirements and rewards of a new level in the Conditions and Rewards sections.",
      note: "A prestige added here is new to the client, so check in the game that it shows up. Profiles that already exist have no entry for it.",
      listTitle: "Prestige levels",
      custom: "Added",
      fresh: "Not saved yet",
      pendingRemove: "Removed on save",
      removed: "Removed",
      removedName: "Removed prestige",
      restore: "Restore",
      remove: "Remove prestige",
      add: "Add prestige",
      formTitle: "Add prestige",
      nameEn: "Name (English)",
      nameRu: "Name (Russian)",
      nameRuHint: "Empty: the English name is used.",
      copyFrom: "Copy from",
      copyFromHint: "Image and transfer settings come from this prestige.",
      copyRewards: "Copy its rewards",
      added: "Prestige added. Save to apply it.",
      confirmTitle: "Remove prestige?",
      confirmText: "Remove {name}? A profile that already holds this prestige may break.",
      conditionsHint: "A new level starts with no conditions. Set them in the Conditions section after saving.",
      image: "Icon",
      bigImage: "Big icon",
      imageHint: "Pick an uploaded image, or take it from the template prestige. Upload images in the Images section.",
      fromTemplate: "From template",
    },

    img: {
      intro: "Upload your own PNG files and use them as prestige icons (Levels) and as reward tile illustrations (Rewards).",
      note: "These files live in the mod's images folder. The game gets them as /files/prestige/pco/<name>.png. A level or reward that points at a deleted image falls back to its template.",
      uploadTitle: "Upload an image",
      drop: "Drop a PNG here",
      dropHint: "PNG only, up to 4 MB.",
      choose: "Choose a PNG",
      name: "Name",
      nameHint: "Letters, digits, _ and -, up to 48 characters.",
      overwrite: "Overwrite the existing image",
      upload: "Upload",
      cancel: "Cancel",
      listTitle: "Uploaded images",
      empty: "No images uploaded yet.",
      copyUrl: "Copy the in-game url",
      copied: "Url copied.",
      copyFailed: "Could not copy the url.",
      remove: "Delete image",
      delTitle: "Delete image?",
      delText: "Delete {name}? A level or reward that uses it falls back to its template.",
      uploaded: "Image uploaded.",
      deleted: "Image deleted.",
      uploadFailed: "Could not upload the image",
      deleteFailed: "Could not delete the image",
      notPng: "That file is not a PNG image.",
      tooBig: "The file is larger than 4 MB.",
      badName: "The name must be 1 to 48 characters: letters, digits, _ or -.",
      exists: "An image with this name already exists. Tick the overwrite box to replace it.",
      missing: "{name} (missing)",
      kb: "KB",
      mb: "MB",
    },

    rw: {
      intro: "Switch Override on to replace a prestige's whole reward list. Off leaves the game's rewards alone. The first time you switch it on, the list starts from the rewards that are really in the game.",
      iconHint: "Rewards you add yourself have no illustration, so their in-game icon may be missing. Rows copied from the game keep theirs.",
      override: "Override",
      offNote: "Game rewards (read-only):",
      empty: "No rewards.",
      add: "Add reward",
      count: "{n} reward(s)",
      countLabel: "Count",
      fir: "Found in raid",
      firHint: "Mark the item as found in raid",
      unnamed: "(unnamed)",
      chooseType: "Add reward: choose a type",
      moreTypes: "More types",
      formTitle: "Add reward",
      skill: "Skill",
      target: "Target",
      value: "Value",
      prefilled: "Started from the {n} rewards in the game.",
      added: "Reward added.",
      ill: "Illustration",
      illTip: "Set the tile illustration",
      illSmall: "Small image",
      illBig: "Big image",
      illIsBig: "Show the big image",
      illClear: "Clear",
      illNone: "Not set",
      illHint: "Fields left unset keep the reward's own illustration. Upload images in the Images section.",
      illNow: "In the game now: {small} / {big}",
    },

    rtype: {
      Item: "Item",
      CustomizationDirect: "Customization",
      Skill: "Skill",
      ExtraDailyQuest: "Extra daily quest",
      Stub: "Stub",
      Experience: "Experience",
      StashRows: "Stash rows",
      TraderStanding: "Trader standing",
      TraderUnlock: "Trader unlock",
      Achievement: "Achievement",
      Pockets: "Pockets",
      Quest: "Quest",
      AssortmentUnlock: "Assortment unlock",
      ProductionScheme: "Production scheme",
    },
    rtypeHint: {
      Item: "Items with a count, picked from the item list.",
      CustomizationDirect: "A clothing, voice or other customization item.",
      Skill: "A skill level bonus.",
      ExtraDailyQuest: "Extra daily quests; only the count is set.",
      Stub: "Placeholder row the game ends its lists with.",
      Experience: "Player experience.",
      StashRows: "Extra stash rows.",
      TraderStanding: "Trader reputation.",
      TraderUnlock: "Unlocks a trader.",
      Achievement: "An achievement id.",
      Pockets: "A pockets template id.",
      Quest: "A quest id.",
      AssortmentUnlock: "An assortment unlock id.",
      ProductionScheme: "A hideout production scheme id.",
    },

    quests: {
      blacklist: "Quest blacklist",
      blacklistNote: "A blacklisted quest is removed from the requirements of the ticked prestiges.",
      removedFrom: "Removed from these prestiges:",
      noneBlacklist: "No blacklisted quests.",
      addQuest: "Add quest",
      overrides: "Quest start overrides",
      overridesNote: "Rewrites the player-level and prestige-level start conditions of a quest.",
      noneOverrides: "No start overrides.",
      level: "Level",
      prestigeLevel: "Prestige level",
    },

    picker: {
      loadFailed: "Could not load the catalog",
      loading: "Loading catalog…",
      search: "Search by name or ID…",
      noMatches: "No matches.",
      capped: "Showing {shown} of {n}. Refine the search.",
      count: "{n} match(es)",
      keys: "Up/Down to move, Enter to pick, Esc to close.",
      title: {
        items: "Pick an item",
        customization: "Pick a customization item",
        traders: "Pick a trader",
        quests: "Pick a quest",
      },
      all: { items: "All categories", customization: "All types", quests: "All traders" },
      filter: { items: "Category", customization: "Type", quests: "Trader" },
    },

    val: {
      itemTpl: "{p}: an Item reward has no item.",
      count: "{p}: an Item count must be 1 or more.",
      customization: "{p}: a Customization reward has no target.",
      lvName: "New prestige #{n}: the English name is required.",
      lvCopy: "New prestige #{n}: pick the prestige to copy from.",
    },

    toast: {
      saved: "Saved and applied.",
      restart: "Saved. A server restart is recommended.",
      saveFailed: "Could not save the config",
      applied: "Applied.",
      applyFailed: "Could not apply the config",
      reloaded: "Reloaded from disk.",
      reloadFailed: "Could not reload from disk",
      loadFailed: "Could not load data from the server",
    },
  },

  ru: {
    brandSub: "Консоль сервера",
    loading: "Загрузка…",
    none: "нет",
    on: "Вкл",
    off: "Выкл",
    enabled: "Включён",
    disabled: "Отключён",
    discard: "Отбросить несохранённые правки?",
    unsaved: "Есть несохранённые изменения",
    noPrestiges: "Сервер не вернул ни одного престижа.",

    navGroup: {
      overview: "Обзор",
      config: "Настройка престижа",
      system: "Система",
    },
    nav: {
      home: "Обзор",
      conditions: "Условия",
      levels: "Уровни",
      rewards: "Награды",
      images: "Изображения",
      quests: "Квесты",
      settings: "Настройки",
    },
    act: {
      refresh: "Обновить",
      reload: "Перезагрузить",
      reloadDisk: "Перечитать с диска",
      apply: "Применить заново",
      save: "Сохранить",
      discard: "Отбросить",
      add: "Добавить",
      remove: "Удалить",
      dismiss: "Закрыть",
      cancel: "Отмена",
      up: "Выше",
      down: "Ниже",
      customize: "Настроить",
      resetGame: "Вернуть значения игры",
    },

    theme: {
      label: "Тема",
      dark: "Тёмная",
      light: "Светлая",
      hint: "Хранится в этом браузере. При первом заходе следует системной настройке.",
      toggle: "Сменить тему",
    },

    links: {
      label: "Ссылки проекта",
      githubTip: "Исходный код на GitHub",
      spmodTip: "Prestige Conditions Override на sp-mod (откроется в новой вкладке)",
    },

    settings: {
      mod: "Переключатели мода",
      modNote: "Сохраняется в config/mod.json. Каждый переключатель действует со следующего применения, а сохранение запускает его сразу.",
      language: "Язык",
      languageHint: "Действует только на этот веб-интерфейс. Хранится в браузере. По умолчанию: английский.",
      en: "Английский",
      ru: "Русский",
      maintenance: "Обслуживание",
      maintenanceHint: "«Перечитать» заново читает все файлы конфига с диска и применяет их. «Применить заново» возвращает нетронутые данные престижа и применяет сохранённый конфиг ещё раз.",
      raw: "Сырые файлы конфига",
      rawNote: "Только чтение: то, что сейчас у сервера. Меняйте значения в разделах выше или правьте файлы вручную и нажмите «Перечитать с диска».",
    },

    mod: {
      enabled: "Мод включён",
      enableConditions: "Менять условия",
      enableLevels: "Добавлять / убирать уровни",
      enableQuestPatches: "Менять квесты",
      enableRewards: "Переопределять награды",
      verboseLogging: "Подробный лог",
    },
    modHelp: {
      enabled: "Главный переключатель. Выключение возвращает данные престижа самой игры.",
      enableConditions: "Применять требования по уровню, навыкам, убежищу и рублям из conditions.json.",
      enableLevels: "Убирать и создавать уровни престижа из levels.json. Выполняется первым, поэтому новые уровни доступны остальным переключателям.",
      enableQuestPatches: "Применять чёрный список квестов и переопределения стартовых условий из quests.json.",
      enableRewards: "Применять списки наград из rewards.json (только для престижей с включённым переопределением).",
      verboseLogging: "Писать в лог сервера по строке на каждое изменение.",
    },

    kpi: {
      mod: "Мод",
      prestiges: "Престижи",
      overridden: "Переопределённые награды",
      overriddenHint: "из {n} престижей",
      changes: "Применённые изменения",
      warnings: "Предупреждения",
    },
    overview: {
      system: "Система",
      mod: "Мод",
      modVersion: "Версия мода",
      sptVersion: "Версия SPT",
      webUi: "Веб-интерфейс",
      hint: "Каждое сохранение возвращает нетронутые данные престижа и применяет весь конфиг заново, поэтому перезапуск сервера не нужен.",
    },
    report: {
      title: "Отчёт о применении",
      last: "Последнее применение",
      none: "Пока ничего не применялось.",
      clean: "Без предупреждений",
      conditions: "Изменения условий",
      quests: "Изменения квестов",
      rewards: "Изменения наград",
      levels: "Изменения уровней",
      line: "условий: {c}, квестов: {q}, наград: {r}, уровней: {l}",
      warnCount: "предупреждений: {n}",
    },

    cond: {
      intro: "Престиж без своей записи сохраняет условия игры. «Настроить» копирует их в config/conditions.json, чтобы их можно было править. Пустой список навыков или убежища убирает все условия такого вида.",
      prestige: "Престиж {n}",
      prestigeShort: "П{n}",
      custom: "Свои",
      game: "Как в игре",
      gameNote: "В conditions.json нет записи: действуют условия игры.",
      level: "Уровень игрока",
      roubles: "Рубли",
      keep: "значение игры",
      skills: "Уровни навыков",
      hideout: "Зоны убежища",
      skill: "Навык",
      hideoutArea: "Зона убежища",
      minLevel: "Минимальный уровень",
      noneRemoved: "Пусто: все условия этого вида убраны.",
      questsTitle: "Прочие условия (только чтение)",
      questsNote: "Условия-квесты, оставшиеся после чёрного списка, а также предметы и любые другие виды условий игры. Чёрный список правится в разделе «Квесты».",
      noQuests: "Нет.",
      duplicate: "Такая запись уже есть.",
      kinds: { quest: "Квест", item: "Предмет" },
    },

    lv: {
      intro: "Добавляйте уровни престижа или убирайте существующие. В списке то, что сервер отдаёт сейчас, по порядку. Изменения применяются при сохранении, перезапуск не нужен. Условия и награды нового уровня задаются в разделах «Условия» и «Награды».",
      note: "Добавленный здесь престиж для клиента новый, поэтому проверьте в игре, что он появился. У уже существующих профилей записи о нём нет.",
      listTitle: "Уровни престижа",
      custom: "Добавлен",
      fresh: "Ещё не сохранён",
      pendingRemove: "Будет убран при сохранении",
      removed: "Убран",
      removedName: "Убранный престиж",
      restore: "Вернуть",
      remove: "Убрать престиж",
      add: "Добавить престиж",
      formTitle: "Добавить престиж",
      nameEn: "Название (английское)",
      nameRu: "Название (русское)",
      nameRuHint: "Пусто: используется английское название.",
      copyFrom: "Копировать с",
      copyFromHint: "Изображение и настройки переноса берутся с этого престижа.",
      copyRewards: "Скопировать его награды",
      added: "Престиж добавлен. Сохраните, чтобы применить.",
      confirmTitle: "Убрать престиж?",
      confirmText: "Убрать {name}? Профиль, у которого уже есть этот престиж, может сломаться.",
      conditionsHint: "У нового уровня сначала нет условий. Задайте их в разделе «Условия» после сохранения.",
      image: "Иконка",
      bigImage: "Большая иконка",
      imageHint: "Выберите загруженное изображение или возьмите иконку с шаблонного престижа. Изображения загружаются в разделе «Изображения».",
      fromTemplate: "Из шаблона",
    },

    img: {
      intro: "Загрузите свои PNG-файлы и используйте их как иконки престижей (раздел «Уровни») и иллюстрации плиток наград (раздел «Награды»).",
      note: "Эти файлы хранятся в папке images мода. Игра получает их как /files/prestige/pco/<имя>.png. Уровень или награда, указывающие на удалённое изображение, возвращаются к шаблону.",
      uploadTitle: "Загрузить изображение",
      drop: "Перетащите PNG сюда",
      dropHint: "Только PNG, до 4 МБ.",
      choose: "Выбрать PNG",
      name: "Имя",
      nameHint: "Латинские буквы, цифры, _ и -, до 48 символов.",
      overwrite: "Перезаписать существующее изображение",
      upload: "Загрузить",
      cancel: "Отмена",
      listTitle: "Загруженные изображения",
      empty: "Изображений пока нет.",
      copyUrl: "Скопировать игровой url",
      copied: "Url скопирован.",
      copyFailed: "Не удалось скопировать url.",
      remove: "Удалить изображение",
      delTitle: "Удалить изображение?",
      delText: "Удалить {name}? Уровень или награда, которые его используют, вернутся к шаблону.",
      uploaded: "Изображение загружено.",
      deleted: "Изображение удалено.",
      uploadFailed: "Не удалось загрузить изображение",
      deleteFailed: "Не удалось удалить изображение",
      notPng: "Этот файл не является изображением PNG.",
      tooBig: "Файл больше 4 МБ.",
      badName: "Имя должно содержать от 1 до 48 символов: латинские буквы, цифры, _ или -.",
      exists: "Изображение с таким именем уже есть. Отметьте перезапись, чтобы заменить его.",
      missing: "{name} (нет файла)",
      kb: "КБ",
      mb: "МБ",
    },

    rw: {
      intro: "Включите «Переопределить», чтобы заменить весь список наград престижа. Выключено: награды игры не трогаются. При первом включении список берётся из наград, которые реально есть в игре.",
      iconHint: "У добавленных вами наград нет иллюстрации, поэтому их значок в игре может отсутствовать. Строки, скопированные из игры, сохраняют свою.",
      override: "Переопределить",
      offNote: "Награды игры (только чтение):",
      empty: "Наград нет.",
      add: "Добавить награду",
      count: "наград: {n}",
      countLabel: "Количество",
      fir: "Найден в рейде",
      firHint: "Пометить предмет как найденный в рейде",
      unnamed: "(без названия)",
      chooseType: "Добавить награду: выберите тип",
      moreTypes: "Другие типы",
      formTitle: "Добавить награду",
      skill: "Навык",
      target: "Цель",
      value: "Значение",
      prefilled: "Список взят из наград игры: {n}.",
      added: "Награда добавлена.",
      ill: "Иллюстрация",
      illTip: "Задать иллюстрацию плитки",
      illSmall: "Малое изображение",
      illBig: "Большое изображение",
      illIsBig: "Показывать большое изображение",
      illClear: "Сбросить",
      illNone: "Не задано",
      illHint: "Незаданные поля сохраняют собственную иллюстрацию награды. Изображения загружаются в разделе «Изображения».",
      illNow: "Сейчас в игре: {small} / {big}",
    },

    rtype: {
      Item: "Предмет",
      CustomizationDirect: "Кастомизация",
      Skill: "Навык",
      ExtraDailyQuest: "Доп. ежедневный квест",
      Stub: "Заглушка",
      Experience: "Опыт",
      StashRows: "Ряды тайника",
      TraderStanding: "Репутация торговца",
      TraderUnlock: "Открытие торговца",
      Achievement: "Достижение",
      Pockets: "Карманы",
      Quest: "Квест",
      AssortmentUnlock: "Открытие ассортимента",
      ProductionScheme: "Схема производства",
    },
    rtypeHint: {
      Item: "Предметы с количеством из списка предметов.",
      CustomizationDirect: "Одежда, голос и другая кастомизация.",
      Skill: "Бонус к уровню навыка.",
      ExtraDailyQuest: "Дополнительные ежедневные квесты; задаётся только число.",
      Stub: "Служебная строка, которой игра заканчивает списки.",
      Experience: "Опыт игрока.",
      StashRows: "Дополнительные ряды тайника.",
      TraderStanding: "Репутация у торговца.",
      TraderUnlock: "Открывает торговца.",
      Achievement: "ID достижения.",
      Pockets: "ID шаблона карманов.",
      Quest: "ID квеста.",
      AssortmentUnlock: "ID открытия ассортимента.",
      ProductionScheme: "ID схемы производства убежища.",
    },

    quests: {
      blacklist: "Чёрный список квестов",
      blacklistNote: "Квест из чёрного списка убирается из требований отмеченных престижей.",
      removedFrom: "Убран из этих престижей:",
      noneBlacklist: "Нет квестов в чёрном списке.",
      addQuest: "Добавить квест",
      overrides: "Переопределение старта квестов",
      overridesNote: "Переписывает стартовые условия квеста по уровню игрока и уровню престижа.",
      noneOverrides: "Нет переопределений.",
      level: "Уровень",
      prestigeLevel: "Уровень престижа",
    },

    picker: {
      loadFailed: "Не удалось загрузить каталог",
      loading: "Загрузка каталога…",
      search: "Поиск по названию или ID…",
      noMatches: "Ничего не найдено.",
      capped: "Показано {shown} из {n}. Уточните поиск.",
      count: "Найдено: {n}",
      keys: "Вверх/вниз: выбор, Enter: подтвердить, Esc: закрыть.",
      title: {
        items: "Выберите предмет",
        customization: "Выберите предмет кастомизации",
        traders: "Выберите торговца",
        quests: "Выберите квест",
      },
      all: { items: "Все категории", customization: "Все типы", quests: "Все торговцы" },
      filter: { items: "Категория", customization: "Тип", quests: "Торговец" },
    },

    val: {
      itemTpl: "{p}: у награды-предмета не выбран предмет.",
      count: "{p}: количество предмета должно быть не меньше 1.",
      customization: "{p}: у награды-кастомизации не выбрана цель.",
      lvName: "Новый престиж №{n}: английское название обязательно.",
      lvCopy: "Новый престиж №{n}: выберите престиж, с которого копировать.",
    },

    toast: {
      saved: "Сохранено и применено.",
      restart: "Сохранено. Рекомендуется перезапуск сервера.",
      saveFailed: "Не удалось сохранить конфиг",
      applied: "Применено.",
      applyFailed: "Не удалось применить конфиг",
      reloaded: "Перечитано с диска.",
      reloadFailed: "Не удалось перечитать с диска",
      loadFailed: "Не удалось загрузить данные с сервера",
    },
  },
};

/* ----------------------------------------------------------------- 3. utils */

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Look up an i18n string by dotted path, falling back to English then the path. */
function t(path) {
  const walk = (dict) => {
    let cur = dict;
    for (const p of path.split(".")) cur = cur == null ? cur : cur[p];
    return cur;
  };
  const v = walk(I18N[lang]);
  if (typeof v === "string") return v;
  const en = walk(I18N.en);
  return typeof en === "string" ? en : path;
}

/** True when the path exists in the English table (so optional help texts can be skipped). */
function hasT(path) {
  let cur = I18N.en;
  for (const p of path.split(".")) cur = cur == null ? cur : cur[p];
  return typeof cur === "string";
}

/** t() plus {placeholder} interpolation. */
function tp(path, vars) {
  return t(path).replace(/\{(\w+)\}/g, (_, k) => (vars && k in vars ? String(vars[k]) : `{${k}}`));
}

function fmtInt(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString(lang === "ru" ? "ru-RU" : "en-US");
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isPlainObject(v) {
  return v != null && typeof v === "object" && !Array.isArray(v);
}

function deepClone(v) {
  return JSON.parse(JSON.stringify(v ?? null));
}

function truncate(s, max) {
  const str = String(s ?? "");
  return str.length <= max ? str : `${str.slice(0, Math.max(1, max - 1))}…`;
}

/** Config keys keep their English spelling; these just read better capitalised. */
const ACRONYMS = { spt: "SPT", tpl: "TPL", id: "ID", ui: "UI", json: "JSON", pve: "PvE", pvp: "PvP" };

/** Turn a config key into a readable label: enableQuestPatches -> "Enable Quest Patches". */
function humanKey(key) {
  const spaced = String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  const words = spaced.split(/\s+/).map((w) => ACRONYMS[w.toLowerCase()] || w);
  const first = words[0] || "";
  words[0] = first.charAt(0).toUpperCase() + first.slice(1);
  return words.join(" ");
}

/** Server text is {en, ru}; a plain string is passed through. */
function localized(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") return String(v[lang] || v.en || v.ru || "");
  return String(v);
}

/** "" -> null, otherwise a finite number or null. */
function numOrNull(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function pickNorm(s) {
  return String(s ?? "").toLowerCase().replace(/ё/g, "е");
}

function pickHash(str, mod) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h) % mod;
}

function pickInitials(text) {
  const words = String(text || "").split(/[\s\-_./]+/).filter(Boolean);
  const chars = words.length >= 2
    ? [Array.from(words[0])[0], Array.from(words[1])[0]]
    : Array.from(words[0] || "?").slice(0, 2);
  return chars.join("").toUpperCase();
}

/* ------------------------------------------------------------- 4. app state */

const SECTIONS = [
  { id: "home", kind: "overview", group: "overview", icon: "home" },
  { id: "conditions", kind: "conditions", name: "conditions", group: "config", icon: "lock" },
  { id: "levels", kind: "levels", name: "levels", group: "config", icon: "star" },
  { id: "images", kind: "images", group: "config", icon: "image" },
  { id: "rewards", kind: "rewards", name: "rewards", group: "config", icon: "gift" },
  { id: "quests", kind: "quests", name: "quests", group: "config", icon: "list" },
  { id: "settings", kind: "settings", name: "mod", group: "system", icon: "gear" },
];

const GROUP_ORDER = ["overview", "config", "system"];

/** Outbound project link in the sidebar footer. A plain anchor: nothing is loaded from that host. */
const SIDE_LINKS = [
  { id: "github", label: "GitHub", href: "https://github.com/SVAR316/Prestige-override", icon: "github" },
  { id: "spmod", label: "sp-mod", href: "https://sp-mod.com/mod/2716/the-balance-of-gaining-prestige", icon: "cube" },
];

let root = null;
let sectionId = "home";
let lang = loadLang();
let theme = loadTheme();
let busy = false;
let loadToken = 0;

/** Brand block info, refreshed whenever /overview is fetched. */
let brand = { version: "", enabled: null };

/** GET /overview, cached so a language or theme switch can repaint without a fetch. */
let overview = null;

/** Live view of the prestige elements, GET /prestiges (sorted by ordinal). */
let prestiges = [];

/** Editor state of the current section: { name, draft, baseline, dirty }. */
let ed = null;

/** Last apply report ({ conditionChanges, questChanges, rewardChanges, warnings[] }). */
let lastReport = null;

/** Uploaded images, GET /images; `imagesLoaded` is false until the first answer arrives. */
let images = [];
let imagesLoaded = false;

/** A PNG picked in the Images section and waiting for upload: { file, name, overwrite, preview }. */
let imgPending = null;

/** Reward entries whose illustration panel is open (an entry that has image fields shows it anyway). */
const illOpen = new WeakSet();

/** Settings: which raw config is shown, and the text fetched for each. */
let jsonTab = "mod";
const jsonCache = {};

function loadLang() {
  try {
    return localStorage.getItem(LANG_KEY) === "ru" ? "ru" : "en";
  } catch {
    return "en";
  }
}

function loadTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    /* ignore */
  }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function applyTheme() {
  document.documentElement.setAttribute("data-theme", theme);
}

function setTheme(next) {
  theme = next === "light" ? "light" : "dark";
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  applyTheme();
  refreshAll();
}

function setLang(next) {
  lang = next === "ru" ? "ru" : "en";
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
  document.documentElement.lang = lang;
  refreshAll();
}

function isDirty() {
  return !!ed && ed.dirty;
}

function currentSection() {
  const list = SECTIONS.map((s) => ({ ...s, label: t(`nav.${s.id}`) }));
  return list.find((s) => s.id === sectionId) || list[0];
}

/** en/ru variant of an API field: lname(obj, "name") reads nameRu in Russian, falling back to name. */
function lname(obj, key) {
  if (!obj) return "";
  const en = obj[key] == null ? "" : String(obj[key]);
  if (lang !== "ru") return en;
  const ru = obj[`${key}Ru`];
  return ru ? String(ru) : en;
}

function prestigeTitle(p) {
  return lname(p, "name") || tp("cond.prestige", { n: p.ordinal });
}

function prestigeShort(p) {
  return tp("cond.prestigeShort", { n: p.ordinal });
}

/* --------------------------------------------------------------- 5. toasts */

let toastSeq = 0;

function toast(message, kind = "") {
  const host = root?.querySelector("[data-toasts]");
  if (!host || !message) return;

  const id = `t${++toastSeq}`;
  const el = document.createElement("div");
  el.className = `toast ${kind}`.trim();
  el.setAttribute("role", kind === "err" ? "alert" : "status");
  el.dataset.toastId = id;
  el.innerHTML = `
    <span class="toast-msg"></span>
    <button class="toast-x" type="button" aria-label="${escapeHtml(t("act.dismiss"))}">✕</button>
  `;
  el.querySelector(".toast-msg").textContent = message;
  el.querySelector(".toast-x").addEventListener("click", () => dismissToast(el));
  host.appendChild(el);

  const ms = kind === "err" ? 7000 : 4500;
  window.setTimeout(() => dismissToast(el), ms);

  // Never stack more than 4.
  while (host.children.length > 4) dismissToast(host.firstElementChild, true);
}

function dismissToast(el, now = false) {
  if (!el || el.dataset.going) return;
  el.dataset.going = "1";
  if (now) { el.remove(); return; }
  el.classList.add("out");
  window.setTimeout(() => el.remove(), 260);
}

/* ------------------------------------------------------------------ 6. api */

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    // Keep the URL and status for the console; only the server's own {error} text is shown to users.
    const body = await res.json().catch(() => null);
    const err = new Error(`${url} -> HTTP ${res.status}`);
    err.status = res.status;
    err.serverMessage = body ? localized(body.error) : "";
    throw err;
  }
  return res.json();
}

/**
 * User-facing text for a failed request: a plain sentence, plus the server's own message when it
 * sent one. URLs and HTTP codes go to the console, never to the page.
 */
function failText(e, generic) {
  console.error(generic, e);
  const detail = e && typeof e === "object" ? e.serverMessage : "";
  return detail ? `${generic}: ${detail}` : generic;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

/** One line for a report: "3 conditions, 2 quests, 5 rewards". */
function reportLine(r) {
  return tp("report.line", {
    c: fmtInt(r?.conditionChanges ?? 0),
    q: fmtInt(r?.questChanges ?? 0),
    r: fmtInt(r?.rewardChanges ?? 0),
    l: fmtInt(r?.levelChanges ?? 0),
  });
}

/** Toast + remember the apply report that came back with a save / apply / reload. */
function noteReport(json, okKey) {
  if (isPlainObject(json?.report)) lastReport = json.report;
  const warns = Array.isArray(json?.report?.warnings) ? json.report.warnings.length : 0;
  const base = `${t(okKey)}${isPlainObject(json?.report) ? ` ${reportLine(json.report)}.` : ""}`;
  toast(warns ? `${base} ${tp("report.warnCount", { n: warns })}` : base, warns ? "warn" : "ok");
}

async function refreshPrestiges() {
  const list = await getJson(`${API}/prestiges`);
  prestiges = (Array.isArray(list) ? list : []).slice().sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0));
}

async function refreshImages() {
  const list = await getJson(`${API}/images`);
  images = Array.isArray(list) ? list : [];
  imagesLoaded = true;
}

async function refreshBrand() {
  try {
    const data = await getJson(`${API}/overview`);
    overview = data;
    setBrand(data);
  } catch {
    /* brand info is cosmetic */
  }
}

function setBrand(data) {
  brand = { version: String(data.modVersion || "").split("+")[0], enabled: !!data.enabled };
  const meta = root?.querySelector(".brand-meta");
  if (meta) {
    meta.innerHTML = `<span class="dot ${brand.enabled ? "is-on" : "is-off"}" role="img"
      aria-label="${escapeHtml(brand.enabled ? t("enabled") : t("disabled"))}"></span>
      <span>${escapeHtml(brand.version ? `v${brand.version}` : t("brandSub"))}</span>`;
  }
}

/* ---------------------------------------------------------------- 7. icons */

const ICON_PATHS = {
  home: '<path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H10v-4H6v4H3a.5.5 0 0 1-.5-.5V7.2Z"/>',
  lock: '<rect x="3.2" y="7" width="9.6" height="6.8" rx="1.2"/><path d="M5.6 7V5.3a2.4 2.4 0 0 1 4.8 0V7"/>',
  gift: '<rect x="2.2" y="6" width="11.6" height="3" rx="0.8"/><path d="M3.2 9v4.4h9.6V9M8 6v7.4"/><path d="M8 6C6.2 6 5 5.2 5 4.1S6 2.4 7 3.2 8 6 8 6Zm0 0c1.8 0 3-.8 3-1.9S10 2.4 9 3.2 8 6 8 6Z"/>',
  list: '<path d="M5.6 4h8M5.6 8h8M5.6 12h8"/><circle cx="2.8" cy="4" r="0.7"/><circle cx="2.8" cy="8" r="0.7"/><circle cx="2.8" cy="12" r="0.7"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.6v1.8M8 12.6v1.8M1.6 8h1.8M12.6 8h1.8M3.5 3.5l1.3 1.3M11.2 11.2l1.3 1.3M12.5 3.5l-1.3 1.3M4.8 11.2l-1.3 1.3"/>',
  star: '<path d="M8 1.9l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.7 4.2 13.7l.7-4.3-3.1-3 4.3-.6L8 1.9Z"/>',
  close: '<path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8"/>',
  search: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2l3.4 3.4"/>',
  chevron: '<path d="M4 6.2l4 4 4-4"/>',
  up: '<path d="M4.4 10l3.6-3.6L11.6 10"/>',
  down: '<path d="M4.4 6l3.6 3.6L11.6 6"/>',
  check: '<path d="M3.4 8.4l3 3 6.2-6.8"/>',
  cube: '<path d="M8 1.8l5.6 3.1v6.2L8 14.2l-5.6-3.1V4.9L8 1.8Z"/><path d="M2.4 4.9L8 8l5.6-3.1M8 8v6.2"/>',
  github: '<circle cx="4.5" cy="3.8" r="1.5"/><circle cx="4.5" cy="12.2" r="1.5"/><circle cx="11.5" cy="6.2" r="1.5"/><path d="M4.5 5.3v5.4M11.5 7.7c0 2.6-3 2.4-7 3.6"/>',
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.4v1.6M8 13v1.6M1.4 8h1.6M13 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/>',
  moon: '<path d="M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6Z"/>',
  trash: '<path d="M3 4.6h10M6.2 4.6V3.2h3.6v1.4M4.4 4.6l.6 8.2h6l.6-8.2"/>',
  plus: '<path d="M8 3.4v9.2M3.4 8h9.2"/>',
  reload: '<path d="M13.4 8a5.4 5.4 0 1 1-1.9-4.1"/><path d="M13.6 2.2v3.2h-3.2"/>',
  image: '<rect x="2.2" y="3" width="11.6" height="10" rx="1.2"/><circle cx="5.8" cy="6.4" r="1.1"/><path d="M2.6 12l3.6-3.4 2.6 2.4 2-1.8 2.6 2.6"/>',
  copy: '<rect x="5.6" y="5.6" width="8" height="8" rx="1.2"/><path d="M10.4 5.6V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v5.4a1 1 0 0 0 1 1h1.6"/>',
  upload: '<path d="M8 10.4V2.8M4.9 5.8 8 2.7l3.1 3.1M3 10.8v2.4h10v-2.4"/>',
  activity: '<path d="M1.8 8.5h3L6.6 4l2.6 8 1.6-3.5h3.4"/>',
};

function icon(name, size = 16) {
  const d = ICON_PATHS[name] || ICON_PATHS.gear;
  return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
}

/* =========================================================================
 * 8. Dropdown, catalogs, picker overlay
 * ========================================================================= */

/* ---- custom dropdown (same widget as the other mods; a hidden <select> carries the value) ---- */

const DD_MAX_HEIGHT = 288;
const DD_GAP = 4;
const DD_EDGE = 8;

let ddSeq = 0;
let ddOpen = null;          // { btn, native, popup, active }
let ddBound = false;
let ddTypeBuf = "";
let ddTypeTimer = 0;

/** options: [{ value, label }]. attrs: raw attributes for the hidden <select> (data-path etc.). */
function dropdownHtml({ value, options, attrs = "", label }) {
  const cur = options.find((o) => o.value === value) || options[0];
  const id = `dd-${++ddSeq}`;
  const opts = options.map((o) =>
    `<option value="${escapeHtml(o.value)}"${o === cur ? " selected" : ""}>${escapeHtml(o.label)}</option>`).join("");
  return `<div class="dd" data-dd>
    <select hidden tabindex="-1" aria-hidden="true" ${attrs}>${opts}</select>
    <button type="button" class="dd-btn" role="combobox" aria-haspopup="listbox" aria-expanded="false"
            aria-controls="${id}" aria-label="${escapeHtml(`${label}: ${cur?.label ?? ""}`)}" data-dd-label="${escapeHtml(label)}">
      <span class="dd-val">${escapeHtml(cur?.label ?? "")}</span>${icon("chevron", 14)}
    </button>
  </div>`;
}

function ddOptionEls() {
  return ddOpen ? [...ddOpen.popup.children] : [];
}

function ddSetActive(i, scroll = true) {
  if (!ddOpen) return;
  const els = ddOptionEls();
  if (!els.length) return;
  const next = clamp(i, 0, els.length - 1);
  els[ddOpen.active]?.classList.remove("is-active");
  ddOpen.active = next;
  els[next].classList.add("is-active");
  ddOpen.btn.setAttribute("aria-activedescendant", els[next].id);
  if (scroll) els[next].scrollIntoView({ block: "nearest" });
}

/** Place the popup under the button, or above it when there is no room below. */
function ddPosition() {
  if (!ddOpen) return;
  const { btn, popup } = ddOpen;
  const r = btn.getBoundingClientRect();
  const below = window.innerHeight - r.bottom - DD_EDGE - DD_GAP;
  const above = r.top - DD_EDGE - DD_GAP;

  popup.style.minWidth = `${Math.round(r.width)}px`;
  popup.style.maxHeight = `${DD_MAX_HEIGHT}px`;
  const natural = Math.min(popup.scrollHeight, DD_MAX_HEIGHT);
  const flip = natural > below && above > below;
  const room = Math.max(80, flip ? above : below);
  popup.style.maxHeight = `${Math.min(DD_MAX_HEIGHT, room)}px`;

  const h = Math.min(natural, room);
  popup.style.top = `${Math.round(flip ? r.top - DD_GAP - h : r.bottom + DD_GAP)}px`;
  const w = popup.offsetWidth;
  popup.style.left = `${Math.round(clamp(r.left, DD_EDGE, Math.max(DD_EDGE, window.innerWidth - w - DD_EDGE)))}px`;
  popup.classList.toggle("is-flipped", flip);
}

function openDropdown(btn) {
  const native = btn.parentElement?.querySelector("select");
  if (!native || btn.disabled) return;
  closeDropdown();

  const popup = document.createElement("div");
  popup.className = "dd-popup";
  popup.id = btn.getAttribute("aria-controls") || "";
  popup.setAttribute("role", "listbox");
  popup.setAttribute("aria-label", btn.getAttribute("data-dd-label") || "");
  popup.innerHTML = [...native.options].map((o, i) =>
    `<div class="dd-opt" role="option" id="${escapeHtml(popup.id)}-o${i}" data-dd-i="${i}"
          aria-selected="${o.selected}">${escapeHtml(o.textContent)}</div>`).join("");
  document.body.appendChild(popup);

  ddOpen = { btn, native, popup, active: native.selectedIndex };
  btn.setAttribute("aria-expanded", "true");
  btn.parentElement.classList.add("is-open");
  ddPosition();
  ddSetActive(native.selectedIndex);
}

function closeDropdown(refocus = false) {
  if (!ddOpen) return;
  const { btn, popup } = ddOpen;
  ddOpen = null;
  popup.remove();
  btn.setAttribute("aria-expanded", "false");
  btn.removeAttribute("aria-activedescendant");
  btn.parentElement?.classList.remove("is-open");
  if (refocus && btn.isConnected) btn.focus();
}

/** Commit an option: update the hidden select and fire the events a native select would. */
function pickDropdown(i) {
  if (!ddOpen) return;
  const { btn, native } = ddOpen;
  const changed = native.selectedIndex !== i;
  if (changed) {
    native.selectedIndex = i;
    const text = native.options[i].textContent;
    btn.querySelector(".dd-val").textContent = text;
    btn.setAttribute("aria-label", `${btn.getAttribute("data-dd-label")}: ${text}`);
  }
  closeDropdown(true);
  if (changed) {
    native.dispatchEvent(new Event("input", { bubbles: true }));
    native.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/** Type-ahead like a native select: jump to the next option starting with what was typed. */
function ddTypeAhead(ch) {
  window.clearTimeout(ddTypeTimer);
  ddTypeTimer = window.setTimeout(() => { ddTypeBuf = ""; }, 700);
  ddTypeBuf += ch.toLowerCase();
  const els = ddOptionEls();
  const from = ddTypeBuf.length > 1 ? ddOpen.active : ddOpen.active + 1;
  for (let k = 0; k < els.length; k++) {
    const idx = (from + k) % els.length;
    if (els[idx].textContent.trim().toLowerCase().startsWith(ddTypeBuf)) { ddSetActive(idx); return; }
  }
}

function bindDropdowns() {
  if (ddBound) return;
  ddBound = true;

  document.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const btn = target?.closest(".dd-btn");
    if (btn) {
      if (ddOpen && ddOpen.btn === btn) closeDropdown();
      else openDropdown(btn);
      return;
    }
    const opt = target?.closest(".dd-opt");
    if (opt && ddOpen?.popup.contains(opt)) { pickDropdown(Number(opt.getAttribute("data-dd-i"))); return; }
    closeDropdown();
  });

  // Capture phase, and handled keys are stopped, so Esc or arrows on an open dropdown do not
  // also reach the picker overlay or its row navigation underneath.
  document.addEventListener("keydown", (e) => {
    const onBtn = e.target instanceof Element && e.target.closest(".dd-btn");
    if (!ddOpen && !onBtn) return;
    const eat = () => { e.preventDefault(); e.stopPropagation(); };

    if (!ddOpen) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") {
        eat();
        openDropdown(e.target.closest(".dd-btn"));
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        eat();
        openDropdown(e.target.closest(".dd-btn"));
        if (ddOpen) ddTypeAhead(e.key);
      }
      return;
    }

    switch (e.key) {
      case "ArrowDown": eat(); ddSetActive(ddOpen.active + 1); break;
      case "ArrowUp": eat(); ddSetActive(ddOpen.active - 1); break;
      case "Home": eat(); ddSetActive(0); break;
      case "End": eat(); ddSetActive(ddOptionEls().length - 1); break;
      case "Enter": eat(); pickDropdown(ddOpen.active); break;
      case " ":
        eat();
        if (ddTypeBuf) ddTypeAhead(" ");
        else pickDropdown(ddOpen.active);
        break;
      case "Escape": eat(); closeDropdown(true); break;
      case "Tab": closeDropdown(); break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { eat(); ddTypeAhead(e.key); }
    }
  }, true);

  // A fixed popup would drift from its button if the page moved under it, so just close.
  window.addEventListener("resize", () => closeDropdown());
  window.addEventListener("scroll", (e) => {
    if (ddOpen && !ddOpen.popup.contains(e.target)) closeDropdown();
  }, true);
}


/* ---- server catalogs ---------------------------------------------------- */

/** One entry per catalog key: { status: idle|loading|ok|error, rows, map, error, promise }. */
const cats = {};
for (const key of Object.keys(CAT_URLS)) {
  cats[key] = { status: "idle", rows: [], map: new Map(), error: "", promise: null };
}

/**
 * Normalise a catalog payload to rows { id, en, ru, shortEn, shortRu, subEn, subRu, catId, catEn, catRu, icon, hay }.
 * The server sends both languages (name / nameRu, ...); rowName() & co. pick one by the UI language.
 */
function indexCat(key, data) {
  const rows = [];
  for (const raw of Array.isArray(data) ? data : []) {
    if (!raw) continue;
    let r = null;
    if (key === "items") {
      if (typeof raw.tpl !== "string") continue;
      r = {
        id: raw.tpl, en: raw.name || raw.shortName || "", ru: raw.nameRu || "",
        shortEn: raw.shortName || "", shortRu: raw.shortNameRu || "",
        subEn: raw.parentName || "", subRu: raw.parentNameRu || "",
        catId: raw.parent || "", catEn: raw.parentName || raw.parent || "", catRu: raw.parentNameRu || "",
        icon: raw.icon !== false,
      };
    } else if (key === "customization") {
      if (raw.id == null) continue;
      const type = raw.type == null ? "" : String(raw.type);
      r = { id: String(raw.id), en: raw.name || "", ru: raw.nameRu || "", subEn: type, subRu: type, catId: type, catEn: type, catRu: type };
    } else if (key === "quests") {
      if (raw.id == null) continue;
      r = {
        id: String(raw.id), en: raw.name || "", ru: raw.nameRu || "",
        subEn: raw.traderName || "", subRu: raw.traderNameRu || "",
        catId: raw.traderId == null ? "" : String(raw.traderId), catEn: raw.traderName || "", catRu: raw.traderNameRu || "",
      };
    } else {
      if (raw.id == null) continue;
      r = { id: String(raw.id), en: raw.name || "", ru: raw.nameRu || "" };
    }
    r.shortEn = r.shortEn || "";
    r.shortRu = r.shortRu || "";
    r.subEn = r.subEn || "";
    r.subRu = r.subRu || "";
    r.catId = r.catId || "";
    r.catEn = r.catEn || "";
    r.catRu = r.catRu || "";
    r.icon = r.icon !== false;
    r.hay = pickNorm(`${r.id} ${r.en} ${r.ru} ${r.shortEn} ${r.shortRu} ${r.subEn} ${r.subRu}`);
    rows.push(r);
  }
  const c = cats[key];
  c.rows = rows;
  c.map = new Map(rows.map((r) => [r.id, r]));
}

const pickLang = (en, ru) => (lang === "ru" ? ru || en : en || ru) || "";
function rowName(r) { return pickLang(r.en, r.ru) || r.shortEn || r.id; }
/** Short name shown next to the id when it differs from the full name. */
function rowAlt(r) {
  const a = pickLang(r.shortEn, r.shortRu);
  return a && a !== rowName(r) ? a : "";
}
function rowSub(r) { return pickLang(r.subEn, r.subRu); }
function rowCat(r) { return pickLang(r.catEn, r.catRu) || r.catId; }

function loadCat(key) {
  const c = cats[key];
  if (c.status === "ok") return Promise.resolve();
  if (c.promise) return c.promise;
  c.status = "loading";
  c.promise = (async () => {
    try {
      indexCat(key, await getJson(CAT_URLS[key]));
      c.status = "ok";
    } catch (e) {
      // Retried on the next open; the picker shows the message meanwhile.
      c.status = "error";
      c.error = failText(e, t("picker.loadFailed"));
    } finally {
      c.promise = null;
    }
  })();
  return c.promise;
}

/** Readable name for an id, or "" when the catalog is not loaded or has no such entry. */
function nameOf(kind, id) {
  const key = String(id ?? "");
  if (!key) return "";
  const hit = cats[kind]?.map.get(key);
  return hit ? rowName(hit) : "";
}

/** Fill in names on the current page once a catalog is ready, without re-rendering anything. */
function refreshNames() {
  root?.querySelectorAll("[data-nm]").forEach((el) => {
    const name = nameOf(el.getAttribute("data-nm"), el.getAttribute("data-id"));
    if (name) el.textContent = name;
  });
  refreshIcons();
}

/** Add the item icons that were unknown at render time, once the item catalogue is loaded. */
function refreshIcons() {
  if (cats.items.status !== "ok") return;
  root?.querySelectorAll("[data-ico-tpl]").forEach((el) => {
    if (el.querySelector("img.real")) return;
    const row = cats.items.map.get(el.getAttribute("data-ico-tpl") || "");
    if (!row || !row.icon) return;
    const img = document.createElement("img");
    img.className = "real";
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.src = iconUrl(row.id);
    el.appendChild(img);
  });
}

/** URL of the cached PNG for a template id. */
function iconUrl(tpl) { return `${API}/items/${encodeURIComponent(tpl)}/icon`; }

/** Start loading catalogs in the background and fill names in when they arrive. */
function warmCats(keys, token) {
  for (const key of keys) {
    void loadCat(key).then(() => {
      if (token === loadToken && cats[key].status === "ok") refreshNames();
    });
  }
}

/* ---- overlay: reward type chooser, id picker, small forms ---------------- */

/** Open overlay session, null when closed. step: "type" | "pick" | "form" | "level" | "confirm". */
let ov = null;
let ovSeq = 0;
let ovHost = null;
let ovKeysBound = false;
let ovDebounce = 0;
const ovBound = new WeakSet();

function ovTitleKey() {
  if (!ov) return "";
  if (ov.step === "type") return "rw.chooseType";
  if (ov.step === "form") return "rw.formTitle";
  if (ov.step === "level") return "lv.formTitle";
  if (ov.step === "confirm") return "lv.confirmTitle";
  if (ov.step === "imgdel") return "img.delTitle";
  return `picker.title.${ov.kind}`;
}

function ensureOvHost() {
  if (!ovHost || !root?.contains(ovHost)) {
    ovHost = document.createElement("div");
    ovHost.setAttribute("data-ov-host", "");
    root?.appendChild(ovHost);
  }
  bindOverlay(ovHost);
  return ovHost;
}

function closeOverlay() {
  if (!ov) return;
  ov = null;
  window.clearTimeout(ovDebounce);
  paintOverlay();
}

function ovShell(title, inner, panelClass) {
  return `<div class="overlay" data-ov-backdrop>
    <div class="overlay-panel ${panelClass}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="overlay-head">
        <h2 class="card-title">${escapeHtml(title)}</h2>
        <button type="button" class="btn icon ghost" data-ov-act="close"
                aria-label="${escapeHtml(t("act.dismiss"))}" title="${escapeHtml(t("act.dismiss"))}">${icon("close", 14)}</button>
      </div>
      ${inner}
    </div>
  </div>`;
}

function typeRowHtml(type) {
  return `<div class="pick-row" role="button" tabindex="0" data-ov-type="${escapeHtml(type)}">
    <span class="ico ph-${pickHash(type, 5)}" aria-hidden="true"><span>${escapeHtml(pickInitials(type.replace(/([a-z])([A-Z])/g, "$1 $2")))}</span></span>
    <span class="pick-main">
      <span class="pick-name">${escapeHtml(t(`rtype.${type}`))}</span>
      <span class="pick-sub"><span class="mono">${escapeHtml(type)}</span> ${escapeHtml(t(`rtypeHint.${type}`))}</span>
    </span>
  </div>`;
}

function paintOverlay() {
  const host = ensureOvHost();
  if (!ov) { host.innerHTML = ""; return; }
  const title = t(ovTitleKey());

  if (ov.step === "type") {
    host.innerHTML = ovShell(title, `<div class="overlay-body picker-body">
      ${REWARD_TYPES_MAIN.map(typeRowHtml).join("")}
      <p class="note tight">${escapeHtml(t("rw.moreTypes"))}</p>
      ${REWARD_TYPES_MORE.map(typeRowHtml).join("")}
    </div>`, "picker");
    host.querySelector("[data-ov-type]")?.focus();
    return;
  }

  if (ov.step === "form") {
    host.innerHTML = ovShell(title, formBodyHtml(), "reset-panel");
    host.querySelector("input, button.dd-btn")?.focus();
    return;
  }

  if (ov.step === "level") {
    host.innerHTML = ovShell(title, lvFormHtml(), "reset-panel");
    host.querySelector("input")?.focus();
    return;
  }

  if (ov.step === "confirm") {
    host.innerHTML = ovShell(title, lvConfirmHtml(), "reset-panel");
    host.querySelector(".btn:not(.danger)")?.focus();
    return;
  }

  if (ov.step === "imgdel") {
    host.innerHTML = ovShell(title, imgDelConfirmHtml(), "reset-panel");
    host.querySelector(".btn:not(.danger)")?.focus();
    return;
  }

  const c = cats[ov.kind];
  let inner;
  if (c.status === "ok") {
    inner = `${pickerToolsHtml()}
      <div class="overlay-body picker-body" id="pick-list" data-ov-list role="listbox"></div>
      <div class="picker-foot" data-ov-foot></div>`;
  } else if (c.status === "error") {
    inner = `<div class="overlay-body"><div class="err-box">${escapeHtml(c.error)}</div></div>`;
  } else {
    inner = `<div class="overlay-body"><p class="note tight">${escapeHtml(t("picker.loading"))}</p></div>`;
  }
  host.innerHTML = ovShell(title, inner, "picker");
}

function pickerToolsHtml() {
  const q = escapeHtml(t("picker.search"));
  let filter = "";
  if (ov.kind === "items" || ov.kind === "customization" || ov.kind === "quests") {
    const seen = new Map();
    for (const r of cats[ov.kind].rows) if (r.catId && !seen.has(r.catId)) seen.set(r.catId, rowCat(r));
    const opts = [{ value: "all", label: t(`picker.all.${ov.kind}`) },
      ...[...seen].sort((a, b) => a[1].localeCompare(b[1], lang)).map(([value, label]) => ({ value, label }))];
    filter = dropdownHtml({ value: ov.cat, options: opts, attrs: "data-ov-cat", label: t(`picker.filter.${ov.kind}`) });
  }
  return `<div class="picker-tools">
    <input type="search" class="search" data-ov-q placeholder="${q}" aria-label="${q}" role="combobox"
           aria-controls="pick-list" aria-expanded="true" autocomplete="off" spellcheck="false" value="${escapeHtml(ov.query)}" />
    ${filter}
  </div>`;
}

function pickRowHtml(it, i) {
  const real = ov.kind === "items" && it.icon ? `${API}/items/${encodeURIComponent(it.id)}/icon` : null;
  const cls = ["pick-row", i === ov.active ? "is-active" : ""].filter(Boolean).join(" ");
  return `<div class="${cls}" id="pick-opt-${i}" role="option" aria-selected="false" data-pick-i="${i}">
    <span class="ico ph-${pickHash(it.catId || it.id, 5)}" aria-hidden="true"><span>${escapeHtml(pickInitials(rowAlt(it) || rowName(it)))}</span>${
      real ? `<img class="real" src="${escapeHtml(real)}" alt="" loading="lazy" decoding="async" />` : ""}</span>
    <span class="pick-main">
      <span class="pick-name">${escapeHtml(rowName(it))}</span>
      <span class="pick-sub"><span class="mono">${escapeHtml(it.id)}</span>${rowAlt(it) ? ` ${escapeHtml(rowAlt(it))}` : ""}${
        rowSub(it) ? ` ${escapeHtml(rowSub(it))}` : ""}</span>
    </span>
  </div>`;
}

function runPickerSearch() {
  if (!ov || ov.step !== "pick") return;
  // Every word must match somewhere in the haystack, in any order.
  const words = pickNorm(ov.query).split(/\s+/).filter(Boolean);
  const out = [];
  for (const it of cats[ov.kind].rows) {
    if (ov.exclude.has(it.id)) continue;
    if (ov.cat !== "all" && it.catId !== ov.cat) continue;
    let ok = true;
    for (const w of words) {
      if (!it.hay.includes(w)) { ok = false; break; }
    }
    if (ok) out.push(it);
  }
  ov.matches = out;
  ov.active = 0;
  renderPickerList();
  renderPickerFoot();
}

/** Only the first PICK_MAX matches are in the DOM; the footer says how many more there are. */
function renderPickerList() {
  const list = ovHost?.querySelector("[data-ov-list]");
  if (!list || !ov) return;
  const shown = ov.matches.slice(0, PICK_MAX);
  list.innerHTML = shown.length
    ? shown.map(pickRowHtml).join("")
    : `<div class="empty">${escapeHtml(t("picker.noMatches"))}</div>`;
  list.scrollTop = 0;
  ovHost.querySelector("[data-ov-q]")?.setAttribute("aria-activedescendant", shown.length ? `pick-opt-${ov.active}` : "");
}

function renderPickerFoot() {
  const foot = ovHost?.querySelector("[data-ov-foot]");
  if (!foot || !ov) return;
  const n = ov.matches.length;
  const count = n > PICK_MAX ? tp("picker.capped", { shown: PICK_MAX, n }) : tp("picker.count", { n });
  foot.innerHTML = `<div class="picker-foot-text"><span>${escapeHtml(count)}</span><span class="picker-hint">${escapeHtml(t("picker.keys"))}</span></div>`;
}

function movePickerActive(delta) {
  const list = ovHost?.querySelector("[data-ov-list]");
  const n = Math.min(ov?.matches.length || 0, PICK_MAX);
  if (!list || !n) return;
  ov.active = (ov.active + delta + n) % n;
  list.querySelector(".pick-row.is-active")?.classList.remove("is-active");
  const row = list.children[ov.active];
  row?.classList.add("is-active");
  row?.scrollIntoView({ block: "nearest" });
  ovHost.querySelector("[data-ov-q]")?.setAttribute("aria-activedescendant", `pick-opt-${ov.active}`);
}

function activatePickerRow(i) {
  const it = ov?.matches[i];
  if (!it) return;
  const done = ov.onPick;
  closeOverlay();
  done(it.id);
}

/**
 * Open the searchable picker for a catalog.
 * opts: { kind, exclude?: Set<string>, onPick(id) }
 */
async function openPicker(opts) {
  const seq = ++ovSeq;
  ov = {
    step: "pick", seq, kind: opts.kind, onPick: opts.onPick,
    exclude: opts.exclude || new Set(), query: "", cat: "all", matches: [], active: 0,
  };
  paintOverlay();

  await loadCat(opts.kind);
  if (!ov || ov.seq !== seq) return;
  paintOverlay();
  if (cats[opts.kind].status === "ok") {
    runPickerSearch();
    ovHost?.querySelector("[data-ov-q]")?.focus();
  }
}

/** Small form step for reward types with no catalog (Skill, Experience, StashRows, free-target types). */
async function openRewardForm(pid, type) {
  const seq = ++ovSeq;
  ov = { step: "form", seq, pid, type };
  paintOverlay();
  if (type === "Skill") {
    await loadCat("skills");
    if (!ov || ov.seq !== seq) return;
    paintOverlay();
  }
}

function formBodyHtml() {
  const type = ov.type;
  const field = (label, ctl) => `<div class="field"><div class="field-head"><span class="field-name">${escapeHtml(label)}</span></div><div class="field-ctl">${ctl}</div></div>`;
  let fields = "";

  if (type === "Skill") {
    const rows = cats.skills.rows;
    fields += field(t("rw.skill"), rows.length
      ? dropdownHtml({ value: rows[0].id, label: t("rw.skill"), attrs: 'data-ov-f="target"', options: rows.map((r) => ({ value: r.id, label: rowName(r) })) })
      : `<input type="text" class="mono" data-ov-f="target" aria-label="${escapeHtml(t("rw.skill"))}" />`);
  } else if (!NUMBER_TYPES.has(type)) {
    fields += field(t("rw.target"), `<input type="text" class="mono" data-ov-f="target" aria-label="${escapeHtml(t("rw.target"))}" />`);
  }
  fields += field(t("rw.value"), `<input type="number" step="1" value="1" data-ov-f="value" aria-label="${escapeHtml(t("rw.value"))}" />`);

  return `<div class="ov-form" data-ov-form>
    <p class="note tight">${escapeHtml(t(`rtypeHint.${type}`))}</p>
    ${fields}
    <div class="row-add">
      <span class="grow"></span>
      <button type="button" class="btn" data-ov-act="close">${escapeHtml(t("act.cancel"))}</button>
      <button type="button" class="btn primary" data-ov-act="form-ok">${icon("plus", 14)}${escapeHtml(t("act.add"))}</button>
    </div>
  </div>`;
}

function submitRewardForm() {
  if (!ov || ov.step !== "form") return;
  const read = (name) => ovHost.querySelector(`[data-ov-f="${name}"]`);
  const entry = { type: ov.type };
  const targetEl = read("target");
  if (targetEl) {
    const target = targetEl.value.trim();
    if (!target) { targetEl.setAttribute("aria-invalid", "true"); targetEl.focus(); return; }
    entry.target = target;
  }
  const value = numOrNull(read("value")?.value);
  if (value == null) { read("value")?.setAttribute("aria-invalid", "true"); read("value")?.focus(); return; }
  entry.value = value;
  const pid = ov.pid;
  closeOverlay();
  addReward(pid, entry);
}

function bindOverlay(host) {
  if (!ovKeysBound) {
    ovKeysBound = true;
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ov) closeOverlay();
    });
  }
  if (ovBound.has(host)) return;
  ovBound.add(host);

  host.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    if (target.hasAttribute("data-ov-backdrop")) { closeOverlay(); return; }
    const act = target.closest("[data-ov-act]");
    if (act) {
      if (act.getAttribute("data-ov-act") === "close") closeOverlay();
      else if (act.getAttribute("data-ov-act") === "form-ok") submitRewardForm();
      else if (act.getAttribute("data-ov-act") === "level-ok") submitLevelForm();
      else if (act.getAttribute("data-ov-act") === "imgdel-ok") {
        const name = ov?.name;
        closeOverlay();
        if (name) void imgDelete(name);
      } else if (act.getAttribute("data-ov-act") === "confirm-ok") {
        const pid = ov?.pid;
        closeOverlay();
        if (pid) lvConfirmRemove(pid);
      }
      return;
    }
    const type = target.closest("[data-ov-type]");
    if (type && ov?.step === "type") { chooseRewardType(ov.pid, type.getAttribute("data-ov-type")); return; }
    const row = target.closest("[data-pick-i]");
    if (row) activatePickerRow(Number(row.getAttribute("data-pick-i")));
  });

  host.addEventListener("input", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.hasAttribute("data-ov-q") || !ov) return;
    ov.query = el.value;
    window.clearTimeout(ovDebounce);
    ovDebounce = window.setTimeout(runPickerSearch, PICK_DEBOUNCE_MS);
  });

  host.addEventListener("change", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !ov || !el.hasAttribute("data-ov-cat")) return;
    ov.cat = el.value;
    runPickerSearch();
  });

  host.addEventListener("keydown", (e) => {
    if (!ov) return;
    const target = e.target instanceof Element ? e.target : null;
    if (ov.step === "type") {
      if ((e.key === "Enter" || e.key === " ") && target?.hasAttribute("data-ov-type")) {
        e.preventDefault();
        chooseRewardType(ov.pid, target.getAttribute("data-ov-type"));
      }
      return;
    }
    if (ov.step === "form") {
      if (e.key === "Enter" && target?.closest("input")) { e.preventDefault(); submitRewardForm(); }
      return;
    }
    if (ov.step === "level") {
      if (e.key === "Enter" && target?.closest("input")) { e.preventDefault(); submitLevelForm(); }
      return;
    }
    if (ov.step === "confirm" || ov.step === "imgdel") return;
    if (cats[ov.kind].status !== "ok") return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      movePickerActive(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      if (target?.closest("button, select")) return;
      e.preventDefault();
      activatePickerRow(ov.active);
    }
  });

  // Image errors do not bubble, so listen in the capture phase. A missing item icon (404) is
  // dropped, which reveals the initials underneath.
  host.addEventListener("error", (e) => {
    if (e.target instanceof HTMLImageElement) e.target.remove();
  }, true);
}

/* =========================================================================
 * 9. Config editor core: one config is edited at a time (ed), with an
 *    unsaved-changes savebar, save and discard.
 * ========================================================================= */

function syncDirty() {
  if (ed) ed.dirty = JSON.stringify(ed.draft) !== ed.baseline;
}

/** Recompute dirty and refresh the savebar after an edit that does not repaint the form. */
function touch() {
  syncDirty();
  syncSaveBar();
}

function saveBarHtml() {
  if (!ed?.dirty) return "";
  return `<div class="savebar" role="region" aria-label="${escapeHtml(t("unsaved"))}">
    <div class="savebar-text">
      <span class="dot is-on" aria-hidden="true"></span>
      <span>${escapeHtml(t("unsaved"))}</span>
    </div>
    <div class="savebar-actions">
      <button type="button" class="btn" data-act="cfg-discard">${escapeHtml(t("act.discard"))}</button>
      <button type="button" class="btn primary" data-act="cfg-save">${escapeHtml(t("act.save"))}</button>
    </div>
  </div>`;
}

function syncSaveBar() {
  const host = root?.querySelector("[data-savebar]");
  if (!host) return;
  host.innerHTML = saveBarHtml();
}

/** Clean the draft before it is validated and sent: no nulls, whole-number counts. */
function normalizeDraft() {
  if (!ed) return;
  if (ed.name === "conditions") {
    for (const e of Object.values(ed.draft)) {
      if (!isPlainObject(e)) continue;
      for (const k of ["level", "roubles"]) if (e[k] == null) delete e[k];
    }
  } else if (ed.name === "levels") {
    for (const a of ed.draft.add) {
      for (const k of Object.keys(a.name)) {
        a.name[k] = String(a.name[k] ?? "").trim();
        if (!a.name[k] && k !== "en") delete a.name[k];
      }
      for (const k of ["image", "bigImage"]) if (!a[k]) a[k] = null;
    }
  } else if (ed.name === "rewards") {
    for (const e of Object.values(ed.draft)) {
      if (!isPlainObject(e) || !Array.isArray(e.rewards)) continue;
      for (const r of e.rewards) {
        if (r.type === "Item" && Number.isFinite(r.count)) r.count = Math.round(r.count);
        for (const k of ["count", "value", "target", "tpl", "image", "bigImage", "isBigImage"]) if (r[k] == null || r[k] === "") delete r[k];
      }
    }
  }
}

/** Client-side mirror of the server checks, so the common mistakes are caught before the request. */
function validateDraft() {
  if (ed?.name === "levels") {
    for (let i = 0; i < ed.draft.add.length; i++) {
      const a = ed.draft.add[i];
      if (!String(a.name?.en ?? "").trim()) return tp("val.lvName", { n: i + 1 });
      if (!a.copyFrom) return tp("val.lvCopy", { n: i + 1 });
    }
    return "";
  }
  if (ed?.name !== "rewards") return "";
  for (const p of prestiges) {
    const e = ed.draft[p.id];
    if (!e?.override || !Array.isArray(e.rewards)) continue;
    for (const r of e.rewards) {
      if (r.type === "Item") {
        if (!r.tpl) return tp("val.itemTpl", { p: prestigeShort(p) });
        if (!(r.count >= 1)) return tp("val.count", { p: prestigeShort(p) });
      } else if (r.type === "CustomizationDirect" && !r.target) {
        return tp("val.customization", { p: prestigeShort(p) });
      }
    }
  }
  return "";
}

async function doSave() {
  if (!ed || !ed.dirty || busy) return;
  normalizeDraft();
  const problem = validateDraft();
  if (problem) { toast(problem, "err"); return; }

  const name = ed.name;
  setBusy(true);
  try {
    const { ok, json } = await postJson(`${API}/config/${encodeURIComponent(name)}`, ed.draft);
    if (!ok) { toast(localized(json.error) || t("toast.saveFailed"), "err"); return; }
    if (!ed || ed.name !== name) return;
    ed.baseline = JSON.stringify(ed.draft);
    ed.dirty = false;
    delete jsonCache[name];

    noteReport(json, "toast.saved");
    const warning = localized(json.warning);
    if (warning) toast(warning, "warn");
    else if (json.restartRecommended) toast(t("toast.restart"), "warn");

    // The live view changed with the apply, so refresh it before repainting.
    try { await refreshPrestiges(); } catch (e) { console.error(e); }
    void refreshBrand();
    paintSection(true);
  } catch (e) {
    toast(failText(e, t("toast.saveFailed")), "err");
  } finally {
    setBusy(false);
  }
}

function doDiscard() {
  if (!ed) return;
  ed.draft = JSON.parse(ed.baseline);
  ed.dirty = false;
  paintSection(true);
}

async function doApply() {
  if (busy) return;
  setBusy(true);
  try {
    const { ok, json } = await postJson(`${API}/apply`, {});
    if (!ok) { toast(localized(json.error) || t("toast.applyFailed"), "err"); return; }
    noteReport(json, "toast.applied");
    if (sectionId === "home") {
      const data = await getJson(`${API}/overview`);
      overview = data;
      setBrand(data);
    } else {
      try { await refreshPrestiges(); } catch (e) { console.error(e); }
      void refreshBrand();
    }
    paintSection(true);
  } catch (e) {
    toast(failText(e, t("toast.applyFailed")), "err");
  } finally {
    setBusy(false);
  }
}

async function doReloadDisk() {
  if (busy) return;
  if (isDirty() && !confirm(t("discard"))) return;
  setBusy(true);
  try {
    const { ok, json } = await postJson(`${API}/reload`, {});
    if (!ok) { toast(localized(json.error) || t("toast.reloadFailed"), "err"); return; }
    for (const k of Object.keys(jsonCache)) delete jsonCache[k];
    noteReport(json, "toast.reloaded");
  } catch (e) {
    toast(failText(e, t("toast.reloadFailed")), "err");
    return;
  } finally {
    setBusy(false);
  }
  // The files on disk are the truth now: reload the current section from the server.
  await loadSection({ silent: true });
}

/** Apply report card: shown on the overview and under the form after each save / apply / reload. */
function reportCardHtml(r, titleKey = "report.title") {
  if (!isPlainObject(r)) return "";
  const warns = (Array.isArray(r.warnings) ? r.warnings : []).map(localized).filter(Boolean);
  return `<section class="card">
    <div class="card-head"><h2 class="card-title">${escapeHtml(t(titleKey))}</h2>
      ${warns.length ? `<span class="pill warn">${escapeHtml(tp("report.warnCount", { n: warns.length }))}</span>` : `<span class="pill ok">${escapeHtml(t("report.clean"))}</span>`}</div>
    <dl class="kv">
      <dt>${escapeHtml(t("report.conditions"))}</dt><dd>${escapeHtml(fmtInt(r.conditionChanges ?? 0))}</dd>
      <dt>${escapeHtml(t("report.quests"))}</dt><dd>${escapeHtml(fmtInt(r.questChanges ?? 0))}</dd>
      <dt>${escapeHtml(t("report.rewards"))}</dt><dd>${escapeHtml(fmtInt(r.rewardChanges ?? 0))}</dd>
      <dt>${escapeHtml(t("report.levels"))}</dt><dd>${escapeHtml(fmtInt(r.levelChanges ?? 0))}</dd>
    </dl>
    ${warns.length ? `<div class="stack tight">${warns.map((w) => `<div class="warn-box">${icon("activity", 14)}<span>${escapeHtml(w)}</span></div>`).join("")}</div>` : ""}
  </section>`;
}

/** Slots shared by the editable sections. */
function slotsHtml() {
  return `<div data-report>${reportCardHtml(lastReport)}</div><div class="savebar-slot" data-savebar></div>`;
}

/* =========================================================================
 * 10. Sections
 * ========================================================================= */

/* ---- overview ----------------------------------------------------------- */

function kpiCard(label, value, hint) {
  return `<div class="card kpi">
    <span class="kpi-label">${escapeHtml(label)}</span>
    <span class="kpi-value">${escapeHtml(value)}</span>
    ${hint ? `<span class="kpi-hint">${escapeHtml(hint)}</span>` : ""}
  </div>`;
}

function renderOverview(d) {
  const r = isPlainObject(d.lastApply) ? d.lastApply : {};
  const warns = Array.isArray(r.warnings) ? r.warnings.length : 0;
  const total = (r.conditionChanges ?? 0) + (r.questChanges ?? 0) + (r.rewardChanges ?? 0) + (r.levelChanges ?? 0);
  const count = d.prestigeCount ?? 0;

  return `
    <div class="kpis">
      ${kpiCard(t("kpi.mod"), d.enabled ? t("enabled") : t("disabled"), "")}
      ${kpiCard(t("kpi.prestiges"), fmtInt(count), "")}
      ${kpiCard(t("kpi.overridden"), fmtInt(d.overriddenRewards ?? 0), tp("kpi.overriddenHint", { n: fmtInt(count) }))}
      ${kpiCard(t("kpi.changes"), fmtInt(total), reportLine(r))}
      ${kpiCard(t("kpi.warnings"), fmtInt(warns), "")}
    </div>

    <div class="chart-grid">
      <div class="col-6">${reportCardHtml(r, "report.last") || `<section class="card"><p class="note tight">${escapeHtml(t("report.none"))}</p></section>`}</div>
      <section class="card col-6">
        <div class="card-head"><h2 class="card-title">${escapeHtml(t("overview.system"))}</h2></div>
        <dl class="kv">
          <dt>${escapeHtml(t("overview.mod"))}</dt><dd>${escapeHtml(d.enabled ? t("on") : t("off"))}</dd>
          <dt>${escapeHtml(t("overview.modVersion"))}</dt><dd>${escapeHtml(String(d.modVersion || "-").split("+")[0])}</dd>
          <dt>${escapeHtml(t("overview.sptVersion"))}</dt><dd>${escapeHtml(String(d.sptVersion || "-"))}</dd>
          <dt>${escapeHtml(t("overview.webUi"))}</dt><dd class="mono">/prestigeoverride/app.html</dd>
        </dl>
        <p class="note tight">${escapeHtml(t("overview.hint"))}</p>
      </section>
    </div>`;
}

/* ---- conditions --------------------------------------------------------- */

/** Build a conditions entry from the live view, so "Customize" starts from what the game has. */
function conditionsFromLive(p) {
  const e = { skills: {}, hideout: {} };
  for (const c of p.conditions || []) {
    if (c.kind === "level" && c.value != null) e.level = c.value;
    else if (c.kind === "roubles" && c.value != null) e.roubles = c.value;
    else if (c.kind === "skill" && c.target != null) e.skills[String(c.target)] = c.value ?? 1;
    else if (c.kind === "hideout" && c.target != null) e.hideout[String(c.target)] = c.value ?? 1;
  }
  return e;
}

/** Name/value options for a skill or hideout key control; the current key always stays selectable. */
function keyOptions(catKey, current) {
  const opts = cats[catKey].rows.map((r) => ({ value: r.id, label: rowName(r) }));
  if (current && !opts.some((o) => o.value === current)) opts.unshift({ value: current, label: current });
  return opts;
}

/** Dropdown when the catalog is there, plain text input when it could not be loaded. */
function keyControlHtml(catKey, value, attrs, label) {
  const opts = keyOptions(catKey, value);
  if (opts.length) return dropdownHtml({ value, options: opts, attrs, label });
  return `<input type="text" class="mono" value="${escapeHtml(value)}" ${attrs} aria-label="${escapeHtml(label)}" />`;
}

function condMapHtml(p, e, kind) {
  const isSkill = kind === "skills";
  const catKey = isSkill ? "skills" : "hideout";
  const code = isSkill ? "skill" : "hide";
  const map = isPlainObject(e[kind]) ? e[kind] : {};
  const label = t(isSkill ? "cond.skill" : "cond.hideoutArea");
  const keys = Object.keys(map);

  const rows = keys.map((k) => `<div class="row-item">
      ${keyControlHtml(catKey, k, `data-cond="${code}-key" data-p="${escapeHtml(p.id)}" data-key="${escapeHtml(k)}"`, label)}
      <input type="number" min="0" step="1" value="${escapeHtml(String(map[k] ?? ""))}" data-cond="${code}-val"
             data-p="${escapeHtml(p.id)}" data-key="${escapeHtml(k)}" aria-label="${escapeHtml(t("cond.minLevel"))}" />
      <button type="button" class="x-btn" data-act="cond-rm" data-p="${escapeHtml(p.id)}" data-kind="${kind}" data-key="${escapeHtml(k)}"
              aria-label="${escapeHtml(t("act.remove"))}" title="${escapeHtml(t("act.remove"))}">${icon("trash", 14)}</button>
    </div>`).join("");

  const free = cats[catKey].rows.find((r) => !(r.id in map));
  return `<fieldset class="fset"><legend>${escapeHtml(t(isSkill ? "cond.skills" : "cond.hideout"))}
      <span class="card-sub">${escapeHtml(String(keys.length))}</span></legend>
    <div class="fset-body">
      <div class="rows">
        ${rows || `<div class="row-empty">${escapeHtml(t("cond.noneRemoved"))}</div>`}
        <div class="row-add">
          ${keyControlHtml(catKey, free ? free.id : "", `data-cond-new="${kind}"`, label)}
          <input type="number" min="0" step="1" value="1" data-cond-new-val="${kind}" aria-label="${escapeHtml(t("cond.minLevel"))}" />
          <button type="button" class="btn" data-act="cond-add" data-p="${escapeHtml(p.id)}" data-kind="${kind}">${icon("plus", 14)}${escapeHtml(t("act.add"))}</button>
        </div>
      </div>
    </div>
  </fieldset>`;
}

function condCardHtml(p) {
  const e = ed.draft[p.id];
  const head = `<div class="card-head">
      <h2 class="card-title">${escapeHtml(prestigeTitle(p))} <span class="key">${escapeHtml(p.id)}</span></h2>
      <span class="pill ${e ? "warn" : ""}">${escapeHtml(t(e ? "cond.custom" : "cond.game"))}</span>
    </div>`;

  if (!e) {
    return `<section class="card">${head}
      <p class="note tight">${escapeHtml(t("cond.gameNote"))}</p>
      <div class="row-add"><button type="button" class="btn" data-act="cond-customize" data-p="${escapeHtml(p.id)}">${escapeHtml(t("act.customize"))}</button></div>
    </section>`;
  }

  // Quest, item and any kind this UI does not know stay read-only.
  const quests = (p.conditions || []).filter((c) => !["level", "skill", "hideout", "roubles"].includes(c.kind));
  const questList = quests.length
    ? `<div class="stack tight">${quests.map((c) => `<div class="row"><span class="pill">${escapeHtml(hasT(`cond.kinds.${c.kind}`) ? t(`cond.kinds.${c.kind}`) : String(c.kind))}</span>
        <span>${escapeHtml(lname(c, "targetName") || (c.target == null ? "" : String(c.target)))}</span>${
          c.value != null ? `<span class="card-sub">${escapeHtml(fmtInt(c.value))}</span>` : ""}</div>`).join("")}</div>`
    : `<p class="note tight">${escapeHtml(t("cond.noQuests"))}</p>`;

  const num = (code, value, label) => `<div class="field"><div class="field-head"><span class="field-name">${escapeHtml(label)}</span></div>
      <div class="field-ctl"><input type="number" min="0" step="1" value="${value == null ? "" : escapeHtml(String(value))}"
        data-cond="${code}" data-p="${escapeHtml(p.id)}" placeholder="${escapeHtml(t("cond.keep"))}" aria-label="${escapeHtml(label)}" /></div></div>`;

  return `<section class="card"><div class="stack tight">${head}
    ${num("level", e.level, t("cond.level"))}
    ${num("roubles", e.roubles, t("cond.roubles"))}
    ${condMapHtml(p, e, "skills")}
    ${condMapHtml(p, e, "hideout")}
    <fieldset class="fset"><legend>${escapeHtml(t("cond.questsTitle"))} <span class="card-sub">${escapeHtml(String(quests.length))}</span></legend>
      <div class="fset-body">${questList}<p class="note tight">${escapeHtml(t("cond.questsNote"))}</p></div></fieldset>
    <div class="row-add"><button type="button" class="btn" data-act="cond-reset" data-p="${escapeHtml(p.id)}">${escapeHtml(t("act.resetGame"))}</button></div>
  </div></section>`;
}

function renderConditions() {
  return `<div class="stack">
    <p class="note tight">${escapeHtml(t("cond.intro"))}</p>
    ${prestiges.length ? prestiges.map(condCardHtml).join("") : `<div class="empty">${escapeHtml(t("noPrestiges"))}</div>`}
    ${slotsHtml()}
  </div>`;
}

/* ---- images ------------------------------------------------------------- */

/** Dashboard preview of an uploaded image. The stamp changes when the file is replaced. */
function imgRawUrl(i) {
  return `${API}/images/${encodeURIComponent(i.name)}/raw?v=${i.size}-${Date.parse(i.modified) || 0}`;
}

/** "/files/prestige/pco/foo.png" -> "foo"; "" for any other url. */
function imgNameOfUrl(url) {
  const u = String(url ?? "");
  if (!u.startsWith(IMG_PREFIX)) return "";
  return u.slice(IMG_PREFIX.length).replace(/\.png$/, "");
}

function imgFind(url) {
  const name = imgNameOfUrl(url);
  return name ? images.find((i) => i.name === name) || null : null;
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} ${t("img.mb")}`;
  return `${Math.max(1, Math.round(n / 1024))} ${t("img.kb")}`;
}

/** Small tile with the picked image, or an empty placeholder when it is unset or not an upload. */
function imgThumbHtml(url) {
  const found = imgFind(url);
  return `<span class="ico ph-2 img-thumb" aria-hidden="true"><span>${found ? "" : "–"}</span>${
    found ? `<img class="real" src="${escapeHtml(imgRawUrl(found))}" alt="" decoding="async" />` : ""}</span>`;
}

/** Picker over the uploaded images: an "unset" option first, then every upload, then a stale value. */
function imgPickerHtml({ value, attrs, label, emptyLabel }) {
  const current = String(value ?? "");
  const options = [{ value: "", label: emptyLabel }, ...images.map((i) => ({ value: `${IMG_PREFIX}${i.name}.png`, label: i.name }))];
  if (current && !options.some((o) => o.value === current)) {
    const name = imgNameOfUrl(current);
    options.push({ value: current, label: name ? tp("img.missing", { name }) : current });
  }
  return `<div class="img-pick">${imgThumbHtml(current)}${dropdownHtml({ value: current, options, attrs, label })}</div>`;
}

function renderImages() {
  if (!imagesLoaded) return `<p class="note">${escapeHtml(t("loading"))}</p>`;

  let upload;
  if (imgPending) {
    const p = imgPending;
    const taken = images.some((i) => i.name.toLowerCase() === p.name.toLowerCase());
    upload = `<div class="img-pending">
      <span class="ico ph-2 img-thumb img-thumb-lg" aria-hidden="true"><img class="real" src="${escapeHtml(p.preview)}" alt="" /></span>
      <div class="stack tight grow">
        <div class="field"><div class="field-head"><span class="field-name">${escapeHtml(t("img.name"))}</span></div>
          <div class="field-ctl"><input type="text" class="mono" maxlength="48" value="${escapeHtml(p.name)}" data-img="name"
            aria-label="${escapeHtml(t("img.name"))}" ${IMG_NAME_RE.test(p.name) ? "" : 'aria-invalid="true"'} /></div>
          <p class="field-help">${escapeHtml(t("img.nameHint"))} <span class="mono">${escapeHtml(IMG_PREFIX)}&lt;${escapeHtml(t("img.name").toLowerCase())}&gt;.png</span></p></div>
        <label class="opt" data-img-overwrite ${taken ? "" : "hidden"}><input type="checkbox" class="switch" role="switch" data-img="overwrite"
          aria-label="${escapeHtml(t("img.overwrite"))}" ${p.overwrite ? "checked" : ""} /><span>${escapeHtml(t("img.overwrite"))}</span></label>
        <div class="row-add">
          <button type="button" class="btn primary" data-act="img-upload">${icon("upload", 14)}${escapeHtml(t("img.upload"))}</button>
          <button type="button" class="btn" data-act="img-cancel">${escapeHtml(t("img.cancel"))}</button>
          <span class="card-sub">${escapeHtml(p.file.name)} · ${escapeHtml(fmtSize(p.file.size))}</span>
        </div>
      </div>
    </div>`;
  } else {
    upload = `<div class="img-drop" data-img-drop>
      ${icon("upload", 22)}
      <div class="img-drop-text"><strong>${escapeHtml(t("img.drop"))}</strong><span>${escapeHtml(t("img.dropHint"))}</span></div>
      <button type="button" class="btn" data-act="img-choose">${escapeHtml(t("img.choose"))}</button>
    </div>`;
  }

  const tiles = images.map((i) => `<div class="img-tile">
      <div class="img-tile-pic"><img src="${escapeHtml(imgRawUrl(i))}" alt="" loading="lazy" decoding="async" /></div>
      <div class="img-tile-meta"><span class="img-tile-name" title="${escapeHtml(i.name)}">${escapeHtml(i.name)}</span><span class="card-sub">${escapeHtml(fmtSize(i.size))}</span></div>
      <div class="img-tile-act">
        <button type="button" class="btn icon ghost" data-act="img-copy" data-p="${escapeHtml(i.name)}"
          aria-label="${escapeHtml(t("img.copyUrl"))}" title="${escapeHtml(t("img.copyUrl"))}">${icon("copy", 14)}</button>
        <button type="button" class="x-btn" data-act="img-del" data-p="${escapeHtml(i.name)}"
          aria-label="${escapeHtml(t("img.remove"))}" title="${escapeHtml(t("img.remove"))}">${icon("trash", 14)}</button>
      </div>
    </div>`).join("");

  return `<div class="stack">
    <p class="note tight">${escapeHtml(t("img.intro"))}</p>
    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("img.uploadTitle"))}</h2></div>
      <input type="file" accept="image/png" hidden data-img="file" />
      ${upload}
      <p class="note tight">${escapeHtml(t("img.note"))}</p>
    </section>
    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("img.listTitle"))}</h2><span class="card-sub">${escapeHtml(String(images.length))}</span></div>
      ${tiles ? `<div class="img-grid">${tiles}</div>` : `<div class="empty">${escapeHtml(t("img.empty"))}</div>`}
    </section>
  </div>`;
}

function imgDefaultName(fileName) {
  const base = String(fileName ?? "").replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return base.slice(0, 48) || "image";
}

/** Check a picked file in the browser (size, PNG signature) before it becomes the pending upload. */
async function imgStage(file) {
  if (!file) return;
  if (file.size > IMG_MAX_BYTES) { toast(t("img.tooBig"), "err"); return; }
  let head;
  try {
    head = new Uint8Array(await file.slice(0, PNG_MAGIC.length).arrayBuffer());
  } catch (e) {
    toast(failText(e, t("img.notPng")), "err");
    return;
  }
  if (head.length < PNG_MAGIC.length || !PNG_MAGIC.every((b, i) => head[i] === b)) { toast(t("img.notPng"), "err"); return; }
  if (imgPending) URL.revokeObjectURL(imgPending.preview);
  imgPending = { file, name: imgDefaultName(file.name), overwrite: false, preview: URL.createObjectURL(file) };
  paintSection(true);
}

function imgClearPending() {
  if (imgPending) URL.revokeObjectURL(imgPending.preview);
  imgPending = null;
}

async function imgUpload() {
  const p = imgPending;
  if (!p || busy) return;
  const name = p.name.trim();
  if (!IMG_NAME_RE.test(name)) { toast(t("img.badName"), "err"); return; }
  if (images.some((i) => i.name.toLowerCase() === name.toLowerCase()) && !p.overwrite) { toast(t("img.exists"), "warn"); return; }

  const form = new FormData();
  form.append("file", p.file, p.file.name);
  form.append("name", name);
  form.append("overwrite", p.overwrite ? "true" : "false");

  setBusy(true);
  try {
    const res = await fetch(`${API}/images`, { method: "POST", body: form });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { toast(localized(json.error) || t("img.uploadFailed"), "err"); return; }
    if (isPlainObject(json.report)) lastReport = json.report;
    imgClearPending();
    await refreshImages();
    toast(t("img.uploaded"), "ok");
    const warning = localized(json.warning);
    if (warning) toast(warning, "warn");
    if (currentSection().kind === "images") paintSection(true);
  } catch (e) {
    toast(failText(e, t("img.uploadFailed")), "err");
  } finally {
    setBusy(false);
  }
}

async function imgDelete(name) {
  if (busy) return;
  setBusy(true);
  try {
    const res = await fetch(`${API}/images/${encodeURIComponent(name)}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { toast(localized(json.error) || t("img.deleteFailed"), "err"); return; }
    if (isPlainObject(json.report)) lastReport = json.report;
    await refreshImages();
    toast(t("img.deleted"), "ok");
    if (currentSection().kind === "images") paintSection(true);
  } catch (e) {
    toast(failText(e, t("img.deleteFailed")), "err");
  } finally {
    setBusy(false);
  }
}

async function imgCopyUrl(name) {
  const url = `${IMG_PREFIX}${name}.png`;
  try {
    await navigator.clipboard.writeText(url);
    toast(t("img.copied"), "ok");
    return;
  } catch { /* not a secure context, or denied: fall through */ }
  const ta = document.createElement("textarea");
  ta.value = url;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* ignore */ }
  ta.remove();
  toast(ok ? t("img.copied") : t("img.copyFailed"), ok ? "ok" : "err");
}

function imgDelConfirmHtml() {
  return `<div class="ov-form" data-ov-form>
    <p class="note tight">${escapeHtml(tp("img.delText", { name: ov.name }))}</p>
    <div class="row-add">
      <span class="grow"></span>
      <button type="button" class="btn" data-ov-act="close">${escapeHtml(t("act.cancel"))}</button>
      <button type="button" class="btn danger" data-ov-act="imgdel-ok">${icon("trash", 14)}${escapeHtml(t("act.remove"))}</button>
    </div>
  </div>`;
}

/** A change in one of the image pickers / switches (Levels, Rewards, Images sections). */
function onImageChange(kind, el) {
  if (kind === "file") {
    const file = el.files && el.files[0];
    el.value = "";
    void imgStage(file);
    return;
  }
  if (kind === "overwrite") {
    if (imgPending && el instanceof HTMLInputElement) imgPending.overwrite = el.checked;
    return;
  }
  if (!ed) return;

  if (kind === "lv-image" || kind === "lv-bigImage") {
    const a = lvAddRow(el.getAttribute("data-p"));
    if (!a) return;
    a[kind === "lv-image" ? "image" : "bigImage"] = el.value || null;
    paintSection(true);
    return;
  }

  const entry = rewardEntryOf(el);
  if (!entry) return;
  if (kind === "rw-image" || kind === "rw-bigImage") {
    const key = kind === "rw-image" ? "image" : "bigImage";
    if (el.value) entry[key] = el.value;
    else delete entry[key];
    illOpen.add(entry);
    paintSection(true);
  } else if (kind === "rw-isBig" && el instanceof HTMLInputElement) {
    entry.isBigImage = el.checked;
    touch();
  }
}

/* ---- levels ------------------------------------------------------------- */

/** The draft's add row for an id, or null (stock prestiges and live levels not in the draft). */
function lvAddRow(id) {
  return ed.draft.add.find((a) => a.id === id) || null;
}

/** Display name of a prestige: the draft name for a level added here, the live name otherwise. */
function lvName(id) {
  const a = lvAddRow(id);
  if (a) return String(a.name?.[lang] || a.name?.en || "").trim() || id;
  const p = prestiges.find((x) => x.id === id);
  return p ? prestigeTitle(p) : id;
}

/** 24 hex chars, unique among every id this page knows. */
function newLevelId() {
  const known = new Set([...prestiges.map((p) => p.id), ...ed.draft.add.map((a) => a.id), ...ed.draft.remove]);
  for (;;) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    if (!known.has(id)) return id;
  }
}

/** Live order first, then removals that are already applied, then levels not saved yet. */
function lvRows() {
  const liveIds = new Set(prestiges.map((p) => p.id));
  const rows = prestiges.map((p) => ({ id: p.id, p, add: lvAddRow(p.id), removing: ed.draft.remove.includes(p.id) }));
  for (const id of ed.draft.remove) {
    if (!liveIds.has(id)) rows.push({ id, p: null, add: null, removing: true, gone: true });
  }
  for (const a of ed.draft.add) {
    if (!liveIds.has(a.id)) rows.push({ id: a.id, p: null, add: a, fresh: true });
  }
  return rows;
}

/** Templates a level may copy from: every prestige listed before it (all of them for a new one). */
function lvCopyOptions(beforeId, current) {
  const ids = prestiges.map((p) => p.id);
  for (const a of ed.draft.add) if (!ids.includes(a.id)) ids.push(a.id);
  const cut = beforeId ? ids.indexOf(beforeId) : ids.length;
  const opts = ids.slice(0, cut < 0 ? ids.length : cut).map((id) => ({ value: id, label: lvName(id) }));
  if (current && !opts.some((o) => o.value === current)) opts.unshift({ value: current, label: lvName(current) });
  return opts;
}

function lvRowHtml(r, ordinal) {
  const id = escapeHtml(r.id);
  const name = r.add ? lvName(r.id) : r.p ? prestigeTitle(r.p) : t("lv.removedName");
  const pills = [
    r.add ? `<span class="pill">${escapeHtml(t("lv.custom"))}</span>` : "",
    r.fresh ? `<span class="pill warn">${escapeHtml(t("lv.fresh"))}</span>` : "",
    r.removing ? `<span class="pill warn">${escapeHtml(t(r.gone ? "lv.removed" : "lv.pendingRemove"))}</span>` : "",
  ].join("");

  const action = r.removing
    ? `<button type="button" class="btn" data-act="lv-restore" data-p="${id}">${escapeHtml(t("lv.restore"))}</button>`
    : `<button type="button" class="x-btn" data-act="lv-rm" data-p="${id}"
              aria-label="${escapeHtml(t("lv.remove"))}" title="${escapeHtml(t("lv.remove"))}">${icon("trash", 14)}</button>`;

  let body = "";
  if (r.add && !r.removing) {
    const a = r.add;
    const field = (label, ctl, help = "") => `<div class="field"><div class="field-head"><span class="field-name">${escapeHtml(label)}</span></div>
        <div class="field-ctl">${ctl}</div>${help ? `<p class="field-help">${escapeHtml(help)}</p>` : ""}</div>`;
    const text = (key, label, help) => field(label, `<input type="text" value="${escapeHtml(a.name?.[key] ?? "")}" data-lv="name-${key}" data-p="${id}"
        aria-label="${escapeHtml(label)}" />`, help);
    body = `<div class="stack tight">
      ${text("en", t("lv.nameEn"), "")}
      ${text("ru", t("lv.nameRu"), t("lv.nameRuHint"))}
      ${field(t("lv.copyFrom"), dropdownHtml({
        value: a.copyFrom,
        options: lvCopyOptions(r.id, a.copyFrom),
        attrs: `data-lv="copyFrom" data-p="${id}"`,
        label: t("lv.copyFrom"),
      }), t("lv.copyFromHint"))}
      ${field(t("lv.image"), imgPickerHtml({
        value: a.image, attrs: `data-img="lv-image" data-p="${id}"`, label: t("lv.image"), emptyLabel: t("lv.fromTemplate"),
      }), t("lv.imageHint"))}
      ${field(t("lv.bigImage"), imgPickerHtml({
        value: a.bigImage, attrs: `data-img="lv-bigImage" data-p="${id}"`, label: t("lv.bigImage"), emptyLabel: t("lv.fromTemplate"),
      }), "")}
      <label class="opt"><input type="checkbox" class="switch" role="switch" data-lv="copyRewards" data-p="${id}"
        aria-label="${escapeHtml(t("lv.copyRewards"))}" ${a.copyRewards ? "checked" : ""} /><span>${escapeHtml(t("lv.copyRewards"))}</span></label>
    </div>`;
  }

  return `<div class="obj-card">
    <div class="obj-card-head">
      <div class="obj-card-title">${icon("star", 14)}<span class="card-sub">${escapeHtml(ordinal)}</span>
        <span data-lv-title="${id}">${escapeHtml(name)}</span><span class="key">${escapeHtml(r.id)}</span>${pills}</div>
      ${action}
    </div>
    ${body}
  </div>`;
}

function renderLevels() {
  const rows = lvRows();
  let next = prestiges.length;
  const cards = rows.map((r) => lvRowHtml(r, r.p ? `#${r.p.ordinal}` : r.fresh ? `#${++next}` : "–")).join("");
  return `<div class="stack">
    <p class="note tight">${escapeHtml(t("lv.intro"))}</p>
    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("lv.listTitle"))}</h2><span class="card-sub">${escapeHtml(String(prestiges.length))}</span></div>
      <p class="note tight">${escapeHtml(t("lv.note"))}</p>
      <div class="stack tight">
        ${cards || `<div class="empty">${escapeHtml(t("noPrestiges"))}</div>`}
        <div class="row-add"><button type="button" class="btn" data-act="lv-add">${icon("plus", 14)}${escapeHtml(t("lv.add"))}</button></div>
        <p class="note tight">${escapeHtml(t("lv.conditionsHint"))}</p>
      </div>
    </section>
    ${slotsHtml()}
  </div>`;
}

/** Drop a level added here; levels that copy from it inherit its own template. */
function lvDropAdd(id) {
  const i = ed.draft.add.findIndex((a) => a.id === id);
  if (i < 0) return;
  const [gone] = ed.draft.add.splice(i, 1);
  for (const a of ed.draft.add) if (a.copyFrom === id) a.copyFrom = gone.copyFrom;
  paintSection(true);
}

function lvConfirmRemove(id) {
  if (!ed || ed.draft.remove.includes(id)) return;
  ed.draft.remove.push(id);
  paintSection(true);
}

function lvFormHtml() {
  const field = (label, ctl, help = "") => `<div class="field"><div class="field-head"><span class="field-name">${escapeHtml(label)}</span></div>
    <div class="field-ctl">${ctl}</div>${help ? `<p class="field-help">${escapeHtml(help)}</p>` : ""}</div>`;
  const opts = lvCopyOptions(null, "");
  const last = opts.length ? opts[opts.length - 1].value : "";
  return `<div class="ov-form" data-ov-form>
    ${field(t("lv.nameEn"), `<input type="text" data-ov-f="nameEn" aria-label="${escapeHtml(t("lv.nameEn"))}" />`)}
    ${field(t("lv.nameRu"), `<input type="text" data-ov-f="nameRu" aria-label="${escapeHtml(t("lv.nameRu"))}" />`, t("lv.nameRuHint"))}
    ${field(t("lv.copyFrom"), dropdownHtml({ value: last, options: opts, attrs: 'data-ov-f="copyFrom"', label: t("lv.copyFrom") }), t("lv.copyFromHint"))}
    <div class="row-add">
      <span class="grow"></span>
      <button type="button" class="btn" data-ov-act="close">${escapeHtml(t("act.cancel"))}</button>
      <button type="button" class="btn primary" data-ov-act="level-ok">${icon("plus", 14)}${escapeHtml(t("act.add"))}</button>
    </div>
  </div>`;
}

function lvConfirmHtml() {
  return `<div class="ov-form" data-ov-form>
    <p class="note tight">${escapeHtml(tp("lv.confirmText", { name: lvName(ov.pid) }))}</p>
    <div class="row-add">
      <span class="grow"></span>
      <button type="button" class="btn" data-ov-act="close">${escapeHtml(t("act.cancel"))}</button>
      <button type="button" class="btn danger" data-ov-act="confirm-ok">${icon("trash", 14)}${escapeHtml(t("act.remove"))}</button>
    </div>
  </div>`;
}

function submitLevelForm() {
  if (!ov || ov.step !== "level" || !ed) return;
  const read = (name) => ovHost.querySelector(`[data-ov-f="${name}"]`);
  const en = read("nameEn");
  const nameEn = en.value.trim();
  if (!nameEn) { en.setAttribute("aria-invalid", "true"); en.focus(); return; }
  const copyFrom = read("copyFrom")?.value || "";
  if (!copyFrom) return;
  const name = { en: nameEn };
  const ru = read("nameRu")?.value.trim();
  if (ru) name.ru = ru;
  ed.draft.add.push({ id: newLevelId(), copyFrom, name, image: null, bigImage: null, copyRewards: true });
  closeOverlay();
  paintSection(true);
  const cards = root?.querySelectorAll(".obj-card");
  cards?.[cards.length - 1]?.scrollIntoView({ block: "nearest" });
  toast(t("lv.added"), "ok");
}

/* ---- rewards ------------------------------------------------------------ */

/** id -> live reward, rebuilt on every Rewards paint; supplies names for entries that keep a snapshot id. */
let liveById = new Map();

function entryFromLive(r) {
  const en = { type: r.type };
  if (r.id) en.id = r.id;
  if (r.type === "Item") {
    en.tpl = r.tpl;
    en.count = r.count ?? r.value ?? 1;
    en.findInRaid = !!r.findInRaid;
  } else if (r.type === "ExtraDailyQuest") {
    // The server fills in the fixed target; only the count travels.
    if (r.value != null) en.value = r.value;
  } else {
    if (r.target != null && r.target !== "") en.target = r.target;
    if (r.value != null) en.value = r.value;
  }
  return en;
}

function rwDisplay(en) {
  const type = String(en.type || "");
  const fb = lname(en, "name") || (en.id ? lname(liveById.get(en.id), "name") : "") || "";
  const tg = en.target == null ? "" : String(en.target);
  if (type === "Item") {
    const tpl = en.tpl || "";
    return { name: nameOf("items", tpl) || fb || tpl, nm: "items", nmId: tpl, sub: tpl, tpl };
  }
  if (type === "CustomizationDirect") {
    return { name: nameOf("customization", tg) || fb || tg, nm: "customization", nmId: tg, sub: tg, tpl: "" };
  }
  if (type === "Skill") return { name: nameOf("skills", tg) || tg, nm: "skills", nmId: tg, sub: tg, tpl: "" };
  if (TRADER_TYPES.has(type)) return { name: nameOf("traders", tg) || fb || tg, nm: "traders", nmId: tg, sub: tg, tpl: "" };
  if (type === "ExtraDailyQuest") return { name: t("rtype.ExtraDailyQuest"), nm: "", nmId: "", sub: "", tpl: "" };
  return { name: fb || t(`rtype.${type}`), nm: "", nmId: "", sub: tg, tpl: "" };
}

function rwIconHtml(d, type) {
  // Only ask for an icon the catalogue says exists. An unknown tpl means the catalogue has not
  // arrived yet: the row is tagged and refreshNames() fills the image in once it has.
  const row = d.tpl ? cats.items.map.get(d.tpl) : null;
  const real = row && row.icon ? iconUrl(d.tpl) : "";
  return `<span class="ico ph-${pickHash(d.tpl || d.nmId || type, 5)}"${
    d.tpl ? ` data-ico-tpl="${escapeHtml(d.tpl)}"` : ""} aria-hidden="true"><span>${escapeHtml(pickInitials(d.name || type))}</span>${
    real ? `<img class="real" src="${escapeHtml(real)}" alt="" loading="lazy" decoding="async" />` : ""}</span>`;
}

function rwControlsHtml(en) {
  const type = String(en.type || "");
  const val = (field, label, v) => `<input type="number" step="1" value="${v == null ? "" : escapeHtml(String(v))}"
      data-rw="${field}" aria-label="${escapeHtml(label)}" placeholder="${escapeHtml(label)}" />`;
  if (type === "Item") {
    return `${val("count", t("rw.countLabel"), en.count)}
      <label class="opt" title="${escapeHtml(t("rw.firHint"))}"><input type="checkbox" class="switch" role="switch" data-rw="fir"
        aria-label="${escapeHtml(t("rw.fir"))}" ${en.findInRaid ? "checked" : ""} /><span>${escapeHtml(t("rw.fir"))}</span></label>`;
  }
  if (type === "CustomizationDirect" || type === "Stub") return "";
  if (type === "Skill") {
    return `${keyControlHtml("skills", en.target == null ? "" : String(en.target), 'data-rw="target"', t("rw.skill"))}${val("value", t("rw.value"), en.value)}`;
  }
  if (TRADER_TYPES.has(type) || NUMBER_TYPES.has(type)) return val("value", t("rw.value"), en.value);
  return `<input type="text" class="mono" value="${escapeHtml(en.target == null ? "" : String(en.target))}" data-rw="target"
      aria-label="${escapeHtml(t("rw.target"))}" placeholder="${escapeHtml(t("rw.target"))}" />${val("value", t("rw.value"), en.value)}`;
}

/** True when the entry sets any illustration field. */
function rwHasIll(en) {
  return !!(en.image || en.bigImage || en.isBigImage != null);
}

/** The illustration panel of an editable reward row: small image, big image, big switch, clear. */
function rwIllHtml(en) {
  const live = en.id ? liveById.get(en.id) : null;
  const now = live && (live.image || live.bigImage)
    ? `<p class="field-help">${escapeHtml(tp("rw.illNow", { small: live.image || "–", big: live.bigImage || "–" }))}</p>` : "";
  const field = (label, ctl) => `<div class="field"><div class="field-head"><span class="field-name">${escapeHtml(label)}</span></div>
    <div class="field-ctl">${ctl}</div></div>`;
  return `<div class="rw-ill" data-rw-ill>
    ${field(t("rw.illSmall"), imgPickerHtml({ value: en.image, attrs: 'data-img="rw-image"', label: t("rw.illSmall"), emptyLabel: t("rw.illNone") }))}
    ${field(t("rw.illBig"), imgPickerHtml({ value: en.bigImage, attrs: 'data-img="rw-bigImage"', label: t("rw.illBig"), emptyLabel: t("rw.illNone") }))}
    <div class="row-add">
      <label class="opt"><input type="checkbox" class="switch" role="switch" data-img="rw-isBig"
        aria-label="${escapeHtml(t("rw.illIsBig"))}" ${en.isBigImage ? "checked" : ""} /><span>${escapeHtml(t("rw.illIsBig"))}</span></label>
      <button type="button" class="btn" data-act="rw-ill-clear">${escapeHtml(t("rw.illClear"))}</button>
    </div>
    <p class="field-help">${escapeHtml(t("rw.illHint"))}</p>${now}
  </div>`;
}

/** One reward row. `editable` rows carry reorder / delete and inline inputs; live rows are read-only. */
function rwRowHtml(en, i, n, pid, editable) {
  const type = String(en.type || "");
  const d = rwDisplay(en);
  const name = d.name || t("rw.unnamed");
  const nameAttrs = d.nm ? ` data-nm="${d.nm}" data-id="${escapeHtml(d.nmId)}"` : "";

  if (!editable) {
    const amount = type === "Item" ? `×${fmtInt(en.count ?? en.value ?? 1)}` : en.value != null ? fmtInt(en.value) : "";
    return `<div class="rw-row is-readonly">
      <span class="rw-idx">${i + 1}</span>
      ${rwIconHtml(d, type)}
      <div class="rw-main"><span class="rw-name" title="${escapeHtml(name)}">${escapeHtml(name)}</span><span class="rw-sub">${escapeHtml(d.sub)}</span></div>
      <span class="pill rw-type">${escapeHtml(t(`rtype.${type}`))}</span>
      <span class="rw-ctl card-sub">${escapeHtml(amount)}</span>
    </div>`;
  }

  const open = illOpen.has(en) || rwHasIll(en);
  return `<div class="rw-row${open ? " has-panel" : ""}" data-rw-row data-p="${escapeHtml(pid)}" data-i="${i}">
    <span class="rw-idx">${i + 1}</span>
    <div class="rw-order">
      <button type="button" class="x-btn" data-act="rw-up" ${i === 0 ? "disabled" : ""}
              aria-label="${escapeHtml(t("act.up"))}" title="${escapeHtml(t("act.up"))}">${icon("up", 10)}</button>
      <button type="button" class="x-btn" data-act="rw-down" ${i === n - 1 ? "disabled" : ""}
              aria-label="${escapeHtml(t("act.down"))}" title="${escapeHtml(t("act.down"))}">${icon("down", 10)}</button>
    </div>
    ${rwIconHtml(d, type)}
    <div class="rw-main"><span class="rw-name" title="${escapeHtml(name)}"${nameAttrs}>${escapeHtml(name)}</span><span class="rw-sub">${escapeHtml(d.sub)}</span></div>
    <span class="pill rw-type">${escapeHtml(t(`rtype.${type}`))}</span>
    <div class="rw-ctl">${rwControlsHtml(en)}</div>
    <button type="button" class="btn icon ghost${rwHasIll(en) ? " is-set" : ""}" data-act="rw-ill"
            aria-label="${escapeHtml(t("rw.illTip"))}" title="${escapeHtml(t("rw.illTip"))}" aria-expanded="${open ? "true" : "false"}">${icon("image", 14)}</button>
    <button type="button" class="x-btn" data-act="rw-del"
            aria-label="${escapeHtml(t("act.remove"))}" title="${escapeHtml(t("act.remove"))}">${icon("trash", 14)}</button>
    ${open ? rwIllHtml(en) : ""}
  </div>`;
}

function rewardsCardHtml(p) {
  const e = ed.draft[p.id];
  const on = !!(e && e.override);
  const list = on ? (Array.isArray(e.rewards) ? e.rewards : []) : null;

  const head = `<div class="card-head">
    <div class="rw-head-text">
      <h2 class="card-title">${escapeHtml(prestigeTitle(p))} <span class="key">${escapeHtml(p.id)}</span></h2>
      <span class="card-sub">${escapeHtml(tp("rw.count", { n: fmtInt(on ? list.length : (p.rewards || []).length) }))}</span>
    </div>
    <label class="opt"><input type="checkbox" class="switch" role="switch" data-act="rw-override" data-p="${escapeHtml(p.id)}"
      aria-label="${escapeHtml(t("rw.override"))}" ${on ? "checked" : ""} /><span>${escapeHtml(t("rw.override"))}</span></label>
  </div>`;

  if (!on) {
    const live = Array.isArray(p.rewards) ? p.rewards : [];
    return `<section class="card">${head}
      <p class="note tight">${escapeHtml(t("rw.offNote"))}</p>
      <div class="rows">${live.length ? live.map((r, i) => rwRowHtml(r, i, live.length, p.id, false)).join("") : `<div class="row-empty">${escapeHtml(t("rw.empty"))}</div>`}</div>
    </section>`;
  }

  return `<section class="card">${head}
    <div class="rows" data-rw-list="${escapeHtml(p.id)}">
      ${list.length ? list.map((r, i) => rwRowHtml(r, i, list.length, p.id, true)).join("") : `<div class="row-empty">${escapeHtml(t("rw.empty"))}</div>`}
      <div class="row-add"><button type="button" class="btn" data-act="rw-add" data-p="${escapeHtml(p.id)}">${icon("plus", 14)}${escapeHtml(t("rw.add"))}</button></div>
    </div>
  </section>`;
}

function renderRewards() {
  liveById = new Map();
  for (const p of prestiges) for (const r of p.rewards || []) if (r.id) liveById.set(r.id, r);
  return `<div class="stack">
    <p class="note tight">${escapeHtml(t("rw.intro"))}</p>
    <p class="note tight">${escapeHtml(t("rw.iconHint"))}</p>
    ${prestiges.length ? prestiges.map(rewardsCardHtml).join("") : `<div class="empty">${escapeHtml(t("noPrestiges"))}</div>`}
    ${slotsHtml()}
  </div>`;
}

function rewardEntryOf(el) {
  const row = el.closest("[data-rw-row]");
  const e = row ? ed.draft[row.getAttribute("data-p")] : null;
  return e && Array.isArray(e.rewards) ? e.rewards[Number(row.getAttribute("data-i"))] ?? null : null;
}

function setOverride(pid, on) {
  let e = ed.draft[pid];
  if (on) {
    if (!isPlainObject(e)) e = ed.draft[pid] = {};
    e.override = true;
    // First time on: start from the rewards that are really in the game.
    if (!Array.isArray(e.rewards)) {
      const p = prestiges.find((x) => x.id === pid);
      e.rewards = (p?.rewards || []).map(entryFromLive);
      toast(tp("rw.prefilled", { n: e.rewards.length }), "ok");
    }
  } else if (e) {
    e.override = false;
  }
  paintSection(true);
}

function chooseRewardType(pid, type) {
  const add = (entry) => (id) => addReward(pid, { type, ...entry(id) });
  if (type === "Item") {
    void openPicker({ kind: "items", onPick: add((id) => ({ tpl: id, count: 1, findInRaid: false })) });
  } else if (type === "CustomizationDirect") {
    void openPicker({ kind: "customization", onPick: add((id) => ({ target: id })) });
  } else if (TRADER_TYPES.has(type)) {
    void openPicker({ kind: "traders", onPick: add((id) => ({ target: id, value: 1 })) });
  } else if (type === "Stub") {
    closeOverlay();
    addReward(pid, { type });
  } else {
    void openRewardForm(pid, type);
  }
}

function addReward(pid, entry) {
  const e = ed?.draft[pid];
  if (!e) return;
  if (!Array.isArray(e.rewards)) e.rewards = [];
  e.rewards.push(entry);
  paintSection(true);
  const rows = root?.querySelectorAll(`[data-rw-list="${CSS.escape(pid)}"] [data-rw-row]`);
  rows?.[rows.length - 1]?.scrollIntoView({ block: "nearest" });
  toast(t("rw.added"), "ok");
}

/* ---- quests ------------------------------------------------------------- */

function questNameHtml(qid) {
  return `<span data-nm="quests" data-id="${escapeHtml(qid)}">${escapeHtml(nameOf("quests", qid) || qid)}</span>`;
}

function renderQuests() {
  const q = ed.draft;
  const blKeys = Object.keys(q.blacklist);
  const soKeys = Object.keys(q.startOverrides);

  const blCards = blKeys.map((qid) => {
    const removed = new Set((Array.isArray(q.blacklist[qid]) ? q.blacklist[qid] : []).map(String));
    const chips = prestiges.map((p) => `<label class="opt" title="${escapeHtml(prestigeTitle(p))}"><input type="checkbox" data-bl-p="${escapeHtml(p.id)}"
        data-q="${escapeHtml(qid)}" ${removed.has(p.id) ? "checked" : ""} aria-label="${escapeHtml(prestigeTitle(p))}" /><span>${escapeHtml(prestigeShort(p))}</span></label>`).join("");
    return `<div class="obj-card">
      <div class="obj-card-head">
        <div class="obj-card-title">${icon("list", 14)}<span>${questNameHtml(qid)}</span><span class="key">${escapeHtml(qid)}</span></div>
        <button type="button" class="x-btn" data-act="bl-rm" data-q="${escapeHtml(qid)}"
                aria-label="${escapeHtml(t("act.remove"))}" title="${escapeHtml(t("act.remove"))}">${icon("trash", 14)}</button>
      </div>
      <p class="note tight">${escapeHtml(t("quests.removedFrom"))}</p>
      <div class="chip-row">${chips}</div>
    </div>`;
  }).join("");

  const soRows = soKeys.map((qid) => {
    const o = isPlainObject(q.startOverrides[qid]) ? q.startOverrides[qid] : {};
    return `<div class="row-item">
      <div class="rw-main"><span class="rw-name">${questNameHtml(qid)}</span><span class="rw-sub">${escapeHtml(qid)}</span></div>
      <span class="card-sub">${escapeHtml(t("quests.level"))}</span>
      <input type="number" min="0" step="1" value="${o.level == null ? "" : escapeHtml(String(o.level))}" data-so="level" data-q="${escapeHtml(qid)}"
             aria-label="${escapeHtml(t("quests.level"))}" />
      <span class="card-sub">${escapeHtml(t("quests.prestigeLevel"))}</span>
      <input type="number" min="0" step="1" value="${o.prestigeLevel == null ? "" : escapeHtml(String(o.prestigeLevel))}" data-so="prestigeLevel" data-q="${escapeHtml(qid)}"
             aria-label="${escapeHtml(t("quests.prestigeLevel"))}" />
      <button type="button" class="x-btn" data-act="so-rm" data-q="${escapeHtml(qid)}"
              aria-label="${escapeHtml(t("act.remove"))}" title="${escapeHtml(t("act.remove"))}">${icon("trash", 14)}</button>
    </div>`;
  }).join("");

  return `<div class="stack">
    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("quests.blacklist"))}</h2><span class="card-sub">${escapeHtml(String(blKeys.length))}</span></div>
      <p class="note tight">${escapeHtml(t("quests.blacklistNote"))}</p>
      <div class="stack tight">
        ${blCards || `<div class="row-empty">${escapeHtml(t("quests.noneBlacklist"))}</div>`}
        <div class="row-add"><button type="button" class="btn" data-act="bl-add">${icon("plus", 14)}${escapeHtml(t("quests.addQuest"))}</button></div>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("quests.overrides"))}</h2><span class="card-sub">${escapeHtml(String(soKeys.length))}</span></div>
      <p class="note tight">${escapeHtml(t("quests.overridesNote"))}</p>
      <div class="rows">
        ${soRows || `<div class="row-empty">${escapeHtml(t("quests.noneOverrides"))}</div>`}
        <div class="row-add"><button type="button" class="btn" data-act="so-add">${icon("plus", 14)}${escapeHtml(t("quests.addQuest"))}</button></div>
      </div>
    </section>
    ${slotsHtml()}
  </div>`;
}

/* ---- settings ----------------------------------------------------------- */

const MOD_KEY_ORDER = ["enabled", "enableConditions", "enableLevels", "enableQuestPatches", "enableRewards", "verboseLogging"];

function renderSettings() {
  const keys = Object.keys(ed.draft).filter((k) => typeof ed.draft[k] === "boolean");
  keys.sort((a, b) => {
    const ia = MOD_KEY_ORDER.indexOf(a);
    const ib = MOD_KEY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  const switches = keys.map((k) => {
    const label = hasT(`mod.${k}`) ? t(`mod.${k}`) : humanKey(k);
    const on = ed.draft[k];
    return `<div class="field">
      <div class="field-head"><span class="field-name">${escapeHtml(label)}</span><span class="key">${escapeHtml(k)}</span></div>
      <div class="field-ctl"><input type="checkbox" class="switch" role="switch" data-mod="${escapeHtml(k)}" aria-label="${escapeHtml(label)}"
        aria-checked="${on ? "true" : "false"}" ${on ? "checked" : ""} /><span class="switch-text" data-switch-text>${escapeHtml(on ? t("on") : t("off"))}</span></div>
      ${hasT(`modHelp.${k}`) ? `<p class="field-help">${escapeHtml(t(`modHelp.${k}`))}</p>` : ""}
    </div>`;
  }).join("");

  const jsonText = jsonCache[jsonTab] ?? t("loading");
  const tabs = ["mod", "conditions", "levels", "quests", "rewards"].map((n) => `<button type="button" class="tab" role="tab" data-act="json-tab" data-name="${n}"
      aria-selected="${n === jsonTab}">${escapeHtml(`${n}.json`)}</button>`).join("");

  return `<div class="stack">
    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("settings.mod"))}</h2><span class="card-sub mono">config/mod.json</span></div>
      <div class="stack tight">${switches || `<div class="row-empty">${escapeHtml(t("none"))}</div>`}</div>
      <p class="note">${escapeHtml(t("settings.modNote"))}</p>
    </section>

    <section class="card narrow">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("settings.language"))}</h2></div>
      <div class="opt-row" role="radiogroup" aria-label="${escapeHtml(t("settings.language"))}">
        <label class="opt"><input type="radio" name="po-lang" value="en" ${lang === "en" ? "checked" : ""} /><span>${escapeHtml(t("settings.en"))}</span></label>
        <label class="opt"><input type="radio" name="po-lang" value="ru" ${lang === "ru" ? "checked" : ""} /><span>${escapeHtml(t("settings.ru"))}</span></label>
      </div>
      <p class="note">${escapeHtml(t("settings.languageHint"))}</p>
    </section>

    <section class="card narrow">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("theme.label"))}</h2></div>
      <div class="opt-row" role="radiogroup" aria-label="${escapeHtml(t("theme.label"))}">
        <label class="opt"><input type="radio" name="po-theme" value="dark" ${theme === "dark" ? "checked" : ""} />${icon("moon", 15)}<span>${escapeHtml(t("theme.dark"))}</span></label>
        <label class="opt"><input type="radio" name="po-theme" value="light" ${theme === "light" ? "checked" : ""} />${icon("sun", 15)}<span>${escapeHtml(t("theme.light"))}</span></label>
      </div>
      <p class="note">${escapeHtml(t("theme.hint"))}</p>
    </section>

    <section class="card narrow">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("settings.maintenance"))}</h2></div>
      <div class="row">
        <button type="button" class="btn" data-act="reload-disk">${icon("reload", 15)}${escapeHtml(t("act.reloadDisk"))}</button>
        <button type="button" class="btn primary" data-act="apply">${escapeHtml(t("act.apply"))}</button>
      </div>
      <p class="note">${escapeHtml(t("settings.maintenanceHint"))}</p>
    </section>

    <section class="card">
      <div class="card-head"><h2 class="card-title">${escapeHtml(t("settings.raw"))}</h2></div>
      <div class="stack tight">
        <div class="tabs" role="tablist" aria-label="${escapeHtml(t("settings.raw"))}">${tabs}</div>
        <div class="code-wrap"><textarea class="code compact" readonly spellcheck="false" data-json-text
          aria-label="${escapeHtml(`${jsonTab}.json`)}">${escapeHtml(jsonText)}</textarea></div>
        <p class="note tight">${escapeHtml(t("settings.rawNote"))}</p>
      </div>
    </section>

    ${slotsHtml()}
  </div>`;
}

async function loadJsonTab(name) {
  if (jsonCache[name] == null) {
    try {
      jsonCache[name] = JSON.stringify(await getJson(`${API}/config/${encodeURIComponent(name)}`), null, 2);
    } catch (e) {
      console.error(e);
      jsonCache[name] = t("toast.loadFailed");
    }
  }
  const el = root?.querySelector("[data-json-text]");
  if (el && jsonTab === name) el.value = jsonCache[name];
}

/* ---- section body: paint + delegated events ------------------------------ */

function paintSection(keepScroll = false) {
  const body = root?.querySelector("[data-body]");
  if (!body) return;
  const section = currentSection();
  const main = root.querySelector(".main");
  const winY = window.scrollY;
  const mainY = main ? main.scrollTop : 0;

  if (section.kind === "overview") {
    body.innerHTML = overview ? renderOverview(overview) : `<p class="note">${escapeHtml(t("loading"))}</p>`;
    return;
  }
  if (section.kind === "images") {
    body.innerHTML = renderImages();
    bindBody(body);
    if (keepScroll) {
      window.scrollTo(0, winY);
      if (main) main.scrollTop = mainY;
    }
    return;
  }
  if (!ed || ed.name !== section.name) {
    body.innerHTML = `<p class="note">${escapeHtml(t("loading"))}</p>`;
    return;
  }

  syncDirty();
  const render = { conditions: renderConditions, levels: renderLevels, rewards: renderRewards, quests: renderQuests, settings: renderSettings }[section.kind];
  body.innerHTML = render();
  bindBody(body);
  syncSaveBar();
  refreshNames();
  if (section.kind === "settings") void loadJsonTab(jsonTab);
  if (keepScroll) {
    window.scrollTo(0, winY);
    if (main) main.scrollTop = mainY;
  }
}

const bodyBound = new WeakSet();

function bindBody(body) {
  if (bodyBound.has(body)) return;
  bodyBound.add(body);
  body.addEventListener("click", onBodyClick);
  body.addEventListener("input", onBodyInput);
  body.addEventListener("change", onBodyChange);
  body.addEventListener("dragover", onBodyDrag);
  body.addEventListener("dragleave", onBodyDrag);
  body.addEventListener("drop", onBodyDrag);
}

/** Drag-and-drop of a PNG onto the drop zone of the Images section. */
function onBodyDrag(e) {
  const zone = e.target instanceof Element ? e.target.closest("[data-img-drop]") : null;
  if (!zone) return;
  e.preventDefault();
  if (e.type === "dragover") zone.classList.add("is-over");
  else zone.classList.remove("is-over");
  if (e.type === "drop") void imgStage(e.dataTransfer?.files?.[0]);
}

function onBodyClick(e) {
  const el = e.target instanceof Element ? e.target.closest("[data-act]") : null;
  if (!el || el.matches("input")) return;
  handleAct(el.getAttribute("data-act"), el);
}

/** Every button action: header, savebar and section bodies all land here. */
function handleAct(act, el) {
  const pid = el.getAttribute("data-p") || "";
  switch (act) {
    case "refresh":
      if (isDirty() && !confirm(t("discard"))) return;
      void loadSection();
      break;
    case "theme": setTheme(theme === "dark" ? "light" : "dark"); break;
    case "apply": void doApply(); break;
    case "reload-disk": void doReloadDisk(); break;
    case "cfg-save": void doSave(); break;
    case "cfg-discard": doDiscard(); break;

    case "json-tab":
      jsonTab = el.getAttribute("data-name") || "mod";
      paintSection(true);
      break;

    case "cond-customize": {
      const p = prestiges.find((x) => x.id === pid);
      if (p && ed) { ed.draft[pid] = conditionsFromLive(p); paintSection(true); }
      break;
    }
    case "cond-reset":
      if (ed) { delete ed.draft[pid]; paintSection(true); }
      break;
    case "cond-rm": {
      const m = ed?.draft[pid]?.[el.getAttribute("data-kind")];
      if (m) { delete m[el.getAttribute("data-key")]; paintSection(true); }
      break;
    }
    case "cond-add": {
      const kind = el.getAttribute("data-kind");
      const m = ed?.draft[pid]?.[kind];
      const card = el.closest(".fset");
      const key = card?.querySelector(`[data-cond-new="${kind}"]`)?.value.trim();
      const val = numOrNull(card?.querySelector(`[data-cond-new-val="${kind}"]`)?.value) ?? 1;
      if (!m || !key) return;
      if (key in m) { toast(t("cond.duplicate"), "warn"); return; }
      m[key] = val;
      paintSection(true);
      break;
    }

    case "lv-add":
      ov = { step: "level" };
      paintOverlay();
      break;
    case "lv-rm":
      if (lvAddRow(pid)) lvDropAdd(pid);
      else { ov = { step: "confirm", pid }; paintOverlay(); }
      break;
    case "lv-restore":
      if (ed) { ed.draft.remove = ed.draft.remove.filter((x) => x !== pid); paintSection(true); }
      break;

    case "rw-up":
    case "rw-down": {
      const row = el.closest("[data-rw-row]");
      const list = row ? ed.draft[row.getAttribute("data-p")]?.rewards : null;
      const i = Number(row?.getAttribute("data-i"));
      const j = act === "rw-up" ? i - 1 : i + 1;
      if (!list || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      paintSection(true);
      break;
    }
    case "rw-del": {
      const row = el.closest("[data-rw-row]");
      const list = row ? ed.draft[row.getAttribute("data-p")]?.rewards : null;
      if (!list) return;
      list.splice(Number(row.getAttribute("data-i")), 1);
      paintSection(true);
      break;
    }
    case "rw-ill": {
      const entry = rewardEntryOf(el);
      if (!entry) return;
      // An entry that already sets an illustration always shows its panel, so it only toggles for the unset ones.
      if (rwHasIll(entry)) break;
      if (illOpen.has(entry)) illOpen.delete(entry);
      else illOpen.add(entry);
      paintSection(true);
      break;
    }
    case "rw-ill-clear": {
      const entry = rewardEntryOf(el);
      if (!entry) return;
      delete entry.image;
      delete entry.bigImage;
      delete entry.isBigImage;
      illOpen.add(entry);
      paintSection(true);
      break;
    }
    case "rw-add":
      ov = { step: "type", pid };
      paintOverlay();
      break;

    case "img-choose":
      root?.querySelector('[data-img="file"]')?.click();
      break;
    case "img-upload": void imgUpload(); break;
    case "img-cancel":
      imgClearPending();
      paintSection(true);
      break;
    case "img-copy": void imgCopyUrl(pid); break;
    case "img-del":
      ov = { step: "imgdel", name: pid };
      paintOverlay();
      break;

    case "bl-add":
      void openPicker({
        kind: "quests",
        exclude: new Set(Object.keys(ed.draft.blacklist)),
        // A new blacklist entry starts as "removed from every prestige"; untick the ones to keep.
        onPick: (id) => { ed.draft.blacklist[id] = prestiges.map((p) => p.id); paintSection(true); },
      });
      break;
    case "bl-rm":
      delete ed.draft.blacklist[el.getAttribute("data-q")];
      paintSection(true);
      break;
    case "so-add":
      void openPicker({
        kind: "quests",
        exclude: new Set(Object.keys(ed.draft.startOverrides)),
        onPick: (id) => { ed.draft.startOverrides[id] = { level: 1, prestigeLevel: 0 }; paintSection(true); },
      });
      break;
    case "so-rm":
      delete ed.draft.startOverrides[el.getAttribute("data-q")];
      paintSection(true);
      break;
    default:
  }
}

/** Typing in number / text inputs: update the draft in place, no repaint (the caret must stay put). */
function onBodyInput(e) {
  const el = e.target;
  if (el instanceof HTMLInputElement && el.getAttribute("data-img") === "name" && imgPending) {
    imgPending.name = el.value;
    el.setAttribute("aria-invalid", IMG_NAME_RE.test(el.value.trim()) ? "false" : "true");
    const taken = images.some((i) => i.name.toLowerCase() === el.value.trim().toLowerCase());
    const box = root?.querySelector("[data-img-overwrite]");
    if (box) box.hidden = !taken;
    return;
  }
  if (!(el instanceof HTMLInputElement) || !ed || el.type === "checkbox" || el.type === "radio") return;
  const cond = el.getAttribute("data-cond");
  const rw = el.getAttribute("data-rw");
  const so = el.getAttribute("data-so");
  const lv = el.getAttribute("data-lv");

  if (lv === "name-en" || lv === "name-ru") {
    const a = lvAddRow(el.getAttribute("data-p"));
    if (!a) return;
    a.name[lv === "name-en" ? "en" : "ru"] = el.value;
    const title = root?.querySelector(`[data-lv-title="${CSS.escape(a.id)}"]`);
    if (title) title.textContent = lvName(a.id);
  } else if (cond === "level" || cond === "roubles") {
    const entry = ed.draft[el.getAttribute("data-p")];
    if (entry) entry[cond] = numOrNull(el.value);
  } else if (cond === "skill-val" || cond === "hide-val") {
    const entry = ed.draft[el.getAttribute("data-p")];
    const map = entry?.[cond === "skill-val" ? "skills" : "hideout"];
    if (map) map[el.getAttribute("data-key")] = numOrNull(el.value) ?? 0;
  } else if (rw) {
    const entry = rewardEntryOf(el);
    if (!entry) return;
    if (rw === "count") entry.count = numOrNull(el.value);
    else if (rw === "value") entry.value = numOrNull(el.value);
    else if (rw === "target") entry.target = el.value.trim();
    if (rw === "count") el.setAttribute("aria-invalid", entry.count >= 1 ? "false" : "true");
  } else if (so) {
    const o = ed.draft.startOverrides[el.getAttribute("data-q")];
    if (o) o[so] = numOrNull(el.value) ?? 0;
  } else {
    return;
  }
  touch();
}

/** Discrete controls: switches, checkboxes, dropdowns / key text boxes (commit on blur or pick). */
function onBodyChange(e) {
  const el = e.target;
  if (!(el instanceof HTMLElement)) return;

  if (el instanceof HTMLInputElement && el.type === "radio") {
    if (el.name === "po-lang") setLang(el.value);
    else if (el.name === "po-theme") setTheme(el.value);
    return;
  }
  const imgKind = el.getAttribute("data-img");
  if (imgKind) { onImageChange(imgKind, el); return; }
  if (!ed) return;

  const act = el.getAttribute("data-act");
  if (act === "rw-override" && el instanceof HTMLInputElement) {
    setOverride(el.getAttribute("data-p"), el.checked);
    return;
  }

  const mod = el.getAttribute("data-mod");
  if (mod && el instanceof HTMLInputElement) {
    ed.draft[mod] = el.checked;
    el.setAttribute("aria-checked", el.checked ? "true" : "false");
    const text = el.parentElement?.querySelector("[data-switch-text]");
    if (text) text.textContent = el.checked ? t("on") : t("off");
    touch();
    return;
  }

  const lv = el.getAttribute("data-lv");
  if (lv === "copyFrom" || lv === "copyRewards") {
    const a = lvAddRow(el.getAttribute("data-p"));
    if (!a) return;
    if (lv === "copyFrom" && el instanceof HTMLSelectElement) a.copyFrom = el.value;
    else if (lv === "copyRewards" && el instanceof HTMLInputElement) a.copyRewards = el.checked;
    touch();
    return;
  }

  const rw = el.getAttribute("data-rw");
  if (rw === "fir" && el instanceof HTMLInputElement) {
    const entry = rewardEntryOf(el);
    if (entry) { entry.findInRaid = el.checked; touch(); }
    return;
  }
  if (rw === "target" && el instanceof HTMLSelectElement) {
    const entry = rewardEntryOf(el);
    if (entry) { entry.target = el.value; touch(); }
    return;
  }

  const cond = el.getAttribute("data-cond");
  if (cond === "skill-key" || cond === "hide-key") {
    const pid = el.getAttribute("data-p");
    const old = el.getAttribute("data-key");
    const next = String(el.value).trim();
    const kind = cond === "skill-key" ? "skills" : "hideout";
    const map = ed.draft[pid]?.[kind];
    if (!map || !next || next === old) return;
    if (next in map) { toast(t("cond.duplicate"), "warn"); paintSection(true); return; }
    const rebuilt = {};
    for (const [k, v] of Object.entries(map)) rebuilt[k === old ? next : k] = v;
    ed.draft[pid][kind] = rebuilt;
    paintSection(true);
    return;
  }

  const blP = el.getAttribute("data-bl-p");
  if (blP && el instanceof HTMLInputElement) {
    const qid = el.getAttribute("data-q");
    const set = new Set((Array.isArray(ed.draft.blacklist[qid]) ? ed.draft.blacklist[qid] : []).map(String));
    if (el.checked) set.add(blP);
    else set.delete(blP);
    // Keep the file order stable: live prestige order first, then anything unknown.
    const order = prestiges.map((p) => p.id);
    ed.draft.blacklist[qid] = [...order.filter((id) => set.has(id)), ...[...set].filter((id) => !order.includes(id))];
    touch();
  }
}

/* =========================================================================
 * 11. Shell, router, mount
 * ========================================================================= */

/** Header actions, built synchronously so they never jump while loading. */
function actionsHtml(section) {
  const spin = `<span class="spinner" data-busy hidden aria-hidden="true"></span>`;
  const themeBtn = `<button type="button" class="btn icon ghost" data-act="theme"
    aria-label="${escapeHtml(t("theme.toggle"))}" title="${escapeHtml(t("theme.toggle"))}">${icon(theme === "dark" ? "sun" : "moon", 16)}</button>`;

  if (section.kind === "overview") {
    return `${spin}
      <button type="button" class="btn" data-act="reload-disk">${icon("reload", 15)}${escapeHtml(t("act.reloadDisk"))}</button>
      <button type="button" class="btn" data-act="apply">${escapeHtml(t("act.apply"))}</button>
      <button type="button" class="btn primary" data-act="refresh">${escapeHtml(t("act.refresh"))}</button>
      ${themeBtn}`;
  }
  if (section.kind === "settings") return `${spin}${themeBtn}`;
  return `${spin}<button type="button" class="btn" data-act="refresh">${escapeHtml(t("act.reload"))}</button>${themeBtn}`;
}

function navHtml(section) {
  const list = SECTIONS.map((s) => ({ ...s, label: t(`nav.${s.id}`) }));
  return GROUP_ORDER.map((group) => {
    const items = list.filter((s) => s.group === group);
    if (!items.length) return "";
    return `<div class="nav-group" role="group" aria-label="${escapeHtml(t(`navGroup.${group}`))}">
      <div class="nav-group-title">${escapeHtml(t(`navGroup.${group}`))}</div>
      ${items.map((s) => `<button type="button" class="nav-btn" data-nav="${escapeHtml(s.id)}"
        title="${escapeHtml(s.label)}" ${s.id === section.id ? 'aria-current="page"' : ""}>
        ${icon(s.icon)}<span>${escapeHtml(s.label)}</span></button>`).join("")}
    </div>`;
  }).join("");
}

function render() {
  if (!root) return;
  closeDropdown();
  // The overlay host lives inside root and is wiped with it.
  ov = null;
  ovHost = null;
  const section = currentSection();
  const dotClass = brand.enabled == null ? "" : brand.enabled ? "is-on" : "is-off";
  const dotLabel = brand.enabled == null ? "" : brand.enabled ? t("enabled") : t("disabled");

  root.innerHTML = `
    <div class="shell">
      <aside class="side">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">${icon("star", 18)}</span>
          <span class="brand-text">
            <span class="brand-name">Prestige Override</span>
            <span class="brand-meta">
              <span class="dot ${dotClass}" role="img" aria-label="${escapeHtml(dotLabel)}"></span>
              <span>${escapeHtml(brand.version ? `v${brand.version}` : t("brandSub"))}</span>
            </span>
          </span>
        </div>
        <nav aria-label="${escapeHtml(t("brandSub"))}">${navHtml(section)}</nav>
        <div class="side-links" role="group" aria-label="${escapeHtml(t("links.label"))}">
          ${SIDE_LINKS.map((l) => `<a class="side-link" href="${escapeHtml(l.href)}" target="_blank" rel="noopener noreferrer"
            title="${escapeHtml(t(`links.${l.id}Tip`))}" aria-label="${escapeHtml(t(`links.${l.id}Tip`))}">${icon(l.icon)}<span>${escapeHtml(l.label)}</span></a>`).join("")}
        </div>
      </aside>
      <main class="main">
        <header class="top">
          <div class="top-text">
            <h1>${escapeHtml(section.label)}</h1>
          </div>
          <div class="actions">${actionsHtml(section)}</div>
        </header>
        <div class="body" data-body></div>
      </main>
      <div class="toasts" data-toasts aria-live="polite" aria-atomic="false"></div>
    </div>
  `;

  bindShell();
}

function bindShell() {
  root.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.getAttribute("data-nav")));
  });

  root.querySelector(".actions")?.addEventListener("click", (e) => {
    const el = e.target instanceof Element ? e.target.closest("[data-act]") : null;
    if (el) handleAct(el.getAttribute("data-act"), el);
  });
}

/** Rebuild the shell and repaint the current section from memory (language / theme switch). */
function refreshAll() {
  render();
  setBusy(busy);
  paintSection(true);
}

function navigate(nextId) {
  if (!nextId || nextId === sectionId) return;
  if (isDirty() && !confirm(t("discard"))) return;
  ed = null;
  lastReport = null;
  sectionId = nextId;
  render();
  void loadSection();
}

function setBusy(on) {
  busy = on;
  const spinner = root?.querySelector("[data-busy]");
  if (spinner) spinner.hidden = !on;
  root?.querySelectorAll('.actions [data-act="refresh"]').forEach((b) => { b.disabled = on; });
  root?.querySelector("[data-body]")?.setAttribute("aria-busy", on ? "true" : "false");
}

function skeletonBody() {
  return `<div class="kpis">${Array.from({ length: 4 }, () =>
    `<div class="card kpi"><div class="skeleton" style="width:50%"></div><div class="skeleton" style="height:28px"></div></div>`).join("")}</div>
    <div class="chart-grid">
      <div class="card col-6"><div class="skeleton" style="height:140px"></div></div>
      <div class="card col-6"><div class="skeleton" style="height:140px"></div></div>
    </div>`;
}

/** Make the loaded config safe to edit: every container the form touches exists. */
function normalizeLoaded(name, data) {
  const obj = isPlainObject(data) ? data : {};
  if (name === "mod") {
    if (typeof obj.verboseLogging !== "boolean") obj.verboseLogging = false;
  } else if (name === "levels") {
    obj.remove = Array.isArray(obj.remove) ? obj.remove.map(String) : [];
    obj.add = (Array.isArray(obj.add) ? obj.add : []).filter(isPlainObject).map((a) => ({
      id: String(a.id ?? ""),
      copyFrom: String(a.copyFrom ?? ""),
      name: isPlainObject(a.name) ? a.name : {},
      image: a.image ?? null,
      bigImage: a.bigImage ?? null,
      copyRewards: a.copyRewards !== false,
    }));
  } else if (name === "quests") {
    obj.blacklist = isPlainObject(obj.blacklist) ? obj.blacklist : {};
    obj.startOverrides = isPlainObject(obj.startOverrides) ? obj.startOverrides : {};
    for (const k of Object.keys(obj.blacklist)) if (!Array.isArray(obj.blacklist[k])) obj.blacklist[k] = [];
    for (const k of Object.keys(obj.startOverrides)) if (!isPlainObject(obj.startOverrides[k])) obj.startOverrides[k] = {};
  } else if (name === "rewards" || name === "conditions") {
    for (const k of Object.keys(obj)) {
      if (!isPlainObject(obj[k])) { delete obj[k]; continue; }
      if (name === "rewards" && "rewards" in obj[k] && !Array.isArray(obj[k].rewards)) obj[k].rewards = [];
      if (name === "conditions") {
        if ("skills" in obj[k] && !isPlainObject(obj[k].skills)) obj[k].skills = {};
        if ("hideout" in obj[k] && !isPlainObject(obj[k].hideout)) obj[k].hideout = {};
      }
    }
  }
  return obj;
}

async function loadSection(opts = {}) {
  if (!root) return;
  const section = currentSection();
  const token = ++loadToken;
  setBusy(true);
  const bodyEl = () => root?.querySelector("[data-body]");
  if (!opts.silent && bodyEl()) {
    bodyEl().innerHTML = section.kind === "overview" ? skeletonBody() : `<p class="note">${escapeHtml(t("loading"))}</p>`;
  }

  try {
    if (section.kind === "overview") {
      const data = await getJson(`${API}/overview`);
      if (token !== loadToken) return;
      overview = data;
      setBrand(data);
      paintSection();
      return;
    }

    if (section.kind === "images") {
      await refreshImages();
      if (token !== loadToken) return;
      paintSection();
      return;
    }

    const needsLive = section.kind !== "settings";
    const [data] = await Promise.all([
      getJson(`${API}/config/${encodeURIComponent(section.name)}`),
      needsLive ? refreshPrestiges() : null,
      // The pickers need the uploads; a failure only leaves them empty.
      section.kind === "levels" || section.kind === "rewards" ? refreshImages().catch((err) => console.error(err)) : null,
      section.kind === "conditions" ? Promise.all([loadCat("skills"), loadCat("hideout")]) : null,
    ]);
    if (token !== loadToken) return;

    const draft = normalizeLoaded(section.name, data);
    ed = { name: section.name, draft, baseline: JSON.stringify(draft), dirty: false };
    paintSection();

    // Names for ids come from the catalogs; fetch them in the background and fill them in.
    if (section.kind === "rewards") warmCats(["items", "customization", "traders", "quests", "skills"], token);
    else if (section.kind === "quests") warmCats(["quests"], token);
  } catch (e) {
    if (token !== loadToken) return;
    const msg = failText(e, t("toast.loadFailed"));
    const body = bodyEl();
    if (body) body.innerHTML = `<div class="err-box">${escapeHtml(msg)}</div>`;
    toast(msg, "err");
  } finally {
    if (token === loadToken) setBusy(false);
  }
}

/* ---- unsaved-changes guard ---- */

function onBeforeUnload(e) {
  if (!isDirty()) return;
  e.preventDefault();
  e.returnValue = "";
}

/* ---- entry points ---- */

export function mount(rootId) {
  root = document.getElementById(rootId);
  if (!root) return;
  document.documentElement.lang = lang;
  applyTheme();
  bindDropdowns();
  window.addEventListener("beforeunload", onBeforeUnload);
  render();
  // A missing item icon (404) is dropped, which reveals the initials underneath.
  root.addEventListener("error", (e) => {
    if (e.target instanceof HTMLImageElement) e.target.remove();
  }, true);
  void loadSection();
  void refreshBrand();
}

export function unmount() {
  window.removeEventListener("beforeunload", onBeforeUnload);
  ed = null;
  overview = null;
  imgClearPending();
  if (root) root.innerHTML = "";
  root = null;
}

if (document.getElementById("po-root")) {
  mount("po-root");
}
