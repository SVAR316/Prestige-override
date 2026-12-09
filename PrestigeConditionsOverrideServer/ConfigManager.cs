using System.Reflection;
using System.Text.Json;
using SPTarkov.Common.Models.Logging;
using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Helpers.Server;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Enums;
using SPTarkov.Server.Core.Models.Enums.Hideout;
using SPTarkov.Server.Core.Models.Spt.Tables;
using PrestigeConditionsOverrideServer.Apply;
using PrestigeConditionsOverrideServer.Config;
using PrestigeConditionsOverrideServer.Util;
using PrestigeConditionsOverrideServer.Web;

namespace PrestigeConditionsOverrideServer;

[Injectable(InjectionType.Singleton)]
public class ConfigManager(
    ISptLogger<ConfigManager> logger,
    ModHelper modHelper,
    TemplateTable templates,
    PrestigeSnapshotService snapshot)
{
    /// <summary>
    /// One registry row per config file. Load, read, save, validate and the name list are all
    /// driven from <see cref="Slots"/>, so a new config only has to be added here.
    /// Validate runs strict (throws a <see cref="LocalizedException"/>) on save and lenient
    /// (normalise only) when the file is read from disk.
    /// </summary>
    private sealed record ConfigSlot(
        string Name,
        string FileName,
        bool RestartRecommended,
        Func<ConfigManager, object> Get,
        Action<ConfigManager, object> Set,
        Func<ConfigManager, object> ReadFile,
        Func<JsonElement, object> FromBody,
        Action<ConfigManager, object, bool> Validate);

    private static ConfigSlot Slot<T>(
        string name,
        string fileName,
        bool restartRecommended,
        Func<ConfigManager, T> get,
        Action<ConfigManager, T> set,
        Action<ConfigManager, T, bool>? validate = null)
        where T : class, new()
        => new(
            name,
            fileName,
            restartRecommended,
            m => get(m),
            (m, v) => set(m, (T)v),
            m => m.ReadConfigFile<T>(fileName),
            body => DeserializeBody<T>(body),
            (m, v, strict) => validate?.Invoke(m, (T)v, strict));

    private static readonly ConfigSlot[] Slots =
    [
        Slot<ModConfig>("mod", "config/mod.json", false,
            m => m.Mod, (m, v) => m.Mod = v),
        Slot<LevelsConfig>("levels", "config/levels.json", false,
            m => m.Levels, (m, v) => m.Levels = v, (m, v, strict) => m.ValidateLevels(v, strict)),
        Slot<ConditionsConfig>("conditions", "config/conditions.json", false,
            m => m.Conditions, (m, v) => m.Conditions = v, (m, v, strict) => m.ValidateConditions(v, strict)),
        Slot<QuestsConfig>("quests", "config/quests.json", false,
            m => m.Quests, (m, v) => m.Quests = v, (m, v, strict) => m.ValidateQuests(v, strict)),
        Slot<RewardsConfig>("rewards", "config/rewards.json", false,
            m => m.Rewards, (m, v) => m.Rewards = v, (m, v, strict) => m.ValidateRewards(v, strict)),
    ];

    // Publishing happens under this lock so two writers (web save vs. reload) never interleave.
    // The fields themselves are volatile: a reader always sees whole objects.
    private readonly object _publishGate = new();

    private volatile ModConfig _mod = new();
    private volatile LevelsConfig _levels = new();
    private volatile ConditionsConfig _conditions = new();
    private volatile QuestsConfig _quests = new();
    private volatile RewardsConfig _rewards = new();

    public ModConfig Mod { get => _mod; private set => _mod = value; }
    public LevelsConfig Levels { get => _levels; private set => _levels = value; }
    public ConditionsConfig Conditions { get => _conditions; private set => _conditions = value; }
    public QuestsConfig Quests { get => _quests; private set => _quests = value; }
    public RewardsConfig Rewards { get => _rewards; private set => _rewards = value; }

    public string ModPath { get; private set; } = string.Empty;

    public string[] ConfigNames { get; } = Slots.Select(s => s.Name).ToArray();

    public void Load()
    {
        ModPath = modHelper.GetAbsolutePathToModFolder(Assembly.GetExecutingAssembly());
        LoadAllFromDisk();
    }

    public void ReloadFromDisk()
    {
        if (string.IsNullOrEmpty(ModPath))
        {
            Load();
            return;
        }

        LoadAllFromDisk();
    }

    public object GetConfigObject(string name)
    {
        var slot = FindSlot(name) ?? throw new ArgumentException($"Unknown config '{name}'");
        return slot.Get(this);
    }

    public bool TrySaveConfig(string name, JsonElement body, out LocalizedText? error, out bool restartRecommended)
    {
        error = null;
        restartRecommended = false;

        var slot = FindSlot(name);
        if (slot is null)
        {
            error = new LocalizedText($"Unknown config '{name}'", $"Неизвестный конфиг '{name}'");
            return false;
        }

        restartRecommended = slot.RestartRecommended;

        if (string.IsNullOrEmpty(ModPath))
        {
            error = new LocalizedText(
                "Mod path is not known yet, config was not loaded",
                "Путь к моду ещё неизвестен, конфиг не загружен");
            logger.Error($"[PrestigeConditionsOverride] Refusing to save {slot.FileName}: mod path is not known yet.");
            return false;
        }

        object staged;
        try
        {
            // Build and validate a fresh instance; the live config stays untouched until the
            // file on disk is actually written.
            staged = slot.FromBody(body);
            slot.Validate(this, staged, true);
        }
        catch (LocalizedException ex)
        {
            error = ex.Text;
            logger.Warning($"[PrestigeConditionsOverride] Rejected payload for {slot.FileName}: {ex.Message}");
            return false;
        }
        catch (Exception ex)
        {
            error = new LocalizedText($"Invalid payload: {ex.Message}", $"Некорректные данные: {ex.Message}");
            logger.Error($"[PrestigeConditionsOverride] Invalid payload for {slot.FileName}: {ex.Message}", ex);
            return false;
        }

        if (!JsonFileStore.WriteAtomic(
                Path.Combine(ModPath, slot.FileName),
                staged,
                JsonFileStore.Config,
                logger,
                slot.FileName,
                out var writeError))
        {
            error = new LocalizedText($"Could not write {slot.FileName}: {writeError}", $"Не удалось записать {slot.FileName}: {writeError}");
            return false;
        }

        lock (_publishGate)
        {
            slot.Set(this, staged);
        }

        logger.Success($"[PrestigeConditionsOverride] Saved {slot.FileName}");
        return true;
    }

    private void LoadAllFromDisk()
    {
        var staged = new Dictionary<string, object>(Slots.Length, StringComparer.Ordinal);

        foreach (var slot in Slots)
        {
            var value = slot.ReadFile(this);
            slot.Validate(this, value, false);
            staged[slot.Name] = value;
        }

        lock (_publishGate)
        {
            foreach (var slot in Slots)
            {
                slot.Set(this, staged[slot.Name]);
            }
        }
    }

    private static ConfigSlot? FindSlot(string name) =>
        Slots.FirstOrDefault(s => string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase));

    private T ReadConfigFile<T>(string relativeFile) where T : class, new() =>
        JsonFileStore.ReadOrDefault<T, ConfigManager>(
            Path.Combine(ModPath, relativeFile),
            JsonFileStore.Config,
            logger,
            relativeFile) ?? new T();

    private static T DeserializeBody<T>(JsonElement body)
    {
        var value = body.Deserialize<T>(JsonFileStore.Config);
        return value ?? throw new InvalidOperationException("Empty JSON body");
    }

    // ---- validation -------------------------------------------------------------------------

    private static LocalizedException Fail(string en, string ru) => new(new LocalizedText(en, ru));

    private static bool IsId(string? value) => !string.IsNullOrEmpty(value) && MongoId.IsValidMongoId(value);

    private void ValidateLevels(LevelsConfig levels, bool strict)
    {
        levels.Remove ??= [];
        levels.Add ??= [];
        foreach (var add in levels.Add)
        {
            add.Name = add.Name is null
                ? new(StringComparer.Ordinal)
                : new Dictionary<string, string>(add.Name, StringComparer.Ordinal);
        }

        if (!strict)
        {
            return;
        }

        foreach (var id in levels.Remove)
        {
            if (!IsId(id))
            {
                throw Fail($"'{id}' is not a valid prestige id.", $"'{id}' не является корректным id престижа.");
            }
        }

        // Ids the game (and other mods) already use. The live list is no reference: it holds the
        // levels this mod created on a previous save, which keep their id.
        var existing = snapshot.PristineIds().ToHashSet(StringComparer.Ordinal);
        var earlier = new HashSet<string>(StringComparer.Ordinal);

        for (var i = 0; i < levels.Add.Count; i++)
        {
            var add = levels.Add[i];
            var at = $"New prestige #{i + 1}";
            var atRu = $"Новый престиж #{i + 1}";

            if (!IsId(add.Id))
            {
                throw Fail($"{at}: '{add.Id}' is not a valid id.", $"{atRu}: '{add.Id}' не является корректным id.");
            }

            if (existing.Contains(add.Id))
            {
                throw Fail($"{at}: id {add.Id} already exists in the database.", $"{atRu}: id {add.Id} уже есть в базе данных.");
            }

            if (!earlier.Add(add.Id))
            {
                throw Fail($"{at}: id {add.Id} is used more than once.", $"{atRu}: id {add.Id} встречается больше одного раза.");
            }

            if (!add.Name.TryGetValue("en", out var en) || string.IsNullOrWhiteSpace(en))
            {
                throw Fail($"{at}: the English name is required.", $"{atRu}: английское название обязательно.");
            }

            // A template is an existing prestige, or a level added above it in this same list.
            var known = existing.Contains(add.CopyFrom) || levels.Add.Take(i).Any(a => a.Id == add.CopyFrom);
            if (!IsId(add.CopyFrom) || !known)
            {
                throw Fail($"{at}: copyFrom '{add.CopyFrom}' is not an existing prestige.", $"{atRu}: copyFrom '{add.CopyFrom}' не является существующим престижем.");
            }
        }
    }

    private void ValidateConditions(ConditionsConfig conditions, bool strict)
    {
        foreach (var (prestigeId, cfg) in conditions)
        {
            if (!strict)
            {
                continue;
            }

            if (!IsId(prestigeId))
            {
                throw Fail($"'{prestigeId}' is not a valid prestige id.", $"'{prestigeId}' не является корректным id престижа.");
            }

            if (cfg.Level is < 0 or > 100)
            {
                throw Fail($"Prestige {prestigeId}: level must be 0..100.", $"Престиж {prestigeId}: уровень должен быть 0..100.");
            }

            if (cfg.Roubles < 0)
            {
                throw Fail($"Prestige {prestigeId}: roubles must not be negative.", $"Престиж {prestigeId}: рубли не могут быть отрицательными.");
            }

            foreach (var (skill, level) in cfg.Skills ?? [])
            {
                if (string.IsNullOrWhiteSpace(skill))
                {
                    throw Fail($"Prestige {prestigeId}: empty skill name.", $"Престиж {prestigeId}: пустое имя навыка.");
                }

                if (level is < 0 or > 100)
                {
                    throw Fail($"Prestige {prestigeId}: skill '{skill}' level must be 0..100.", $"Престиж {prestigeId}: уровень навыка '{skill}' должен быть 0..100.");
                }
            }

            foreach (var (area, level) in cfg.Hideout ?? [])
            {
                if (!int.TryParse(area, out var areaInt) || areaInt < 0 || !Enum.IsDefined(typeof(HideoutAreas), areaInt))
                {
                    throw Fail($"Prestige {prestigeId}: unknown hideout area '{area}'.", $"Престиж {prestigeId}: неизвестная зона убежища '{area}'.");
                }

                if (level is < 0 or > 10)
                {
                    throw Fail($"Prestige {prestigeId}: hideout area '{area}' level must be 0..10.", $"Престиж {prestigeId}: уровень зоны '{area}' должен быть 0..10.");
                }
            }
        }
    }

    private void ValidateQuests(QuestsConfig quests, bool strict)
    {
        quests.Blacklist ??= new(StringComparer.Ordinal);
        quests.StartOverrides ??= new(StringComparer.Ordinal);

        if (!strict)
        {
            return;
        }

        foreach (var (questId, prestigeIds) in quests.Blacklist)
        {
            if (!IsId(questId))
            {
                throw Fail($"'{questId}' is not a valid quest id.", $"'{questId}' не является корректным id квеста.");
            }

            foreach (var id in prestigeIds ?? [])
            {
                if (!IsId(id))
                {
                    throw Fail($"'{id}' is not a valid prestige id.", $"'{id}' не является корректным id престижа.");
                }
            }
        }

        foreach (var (questId, start) in quests.StartOverrides)
        {
            if (!IsId(questId))
            {
                throw Fail($"'{questId}' is not a valid quest id.", $"'{questId}' не является корректным id квеста.");
            }

            if (start.Level is < 1 or > 100)
            {
                throw Fail($"Quest {questId}: start level must be 1..100.", $"Квест {questId}: стартовый уровень должен быть 1..100.");
            }

            if (start.PrestigeLevel is < 0)
            {
                throw Fail($"Quest {questId}: prestige level must not be negative.", $"Квест {questId}: уровень престижа не может быть отрицательным.");
            }
        }
    }

    private void ValidateRewards(RewardsConfig rewards, bool strict)
    {
        foreach (var (prestigeId, cfg) in rewards)
        {
            cfg.Rewards ??= [];

            // Canonicalise the type name so the stored file always holds the enum spelling.
            foreach (var entry in cfg.Rewards)
            {
                if (Enum.TryParse<RewardType>(entry.Type?.Trim(), true, out var parsed) && Enum.IsDefined(parsed))
                {
                    entry.Type = parsed.ToString();
                }
            }

            if (!strict)
            {
                continue;
            }

            if (!IsId(prestigeId))
            {
                throw Fail($"'{prestigeId}' is not a valid prestige id.", $"'{prestigeId}' не является корректным id престижа.");
            }

            for (var i = 0; i < cfg.Rewards.Count; i++)
            {
                var entry = cfg.Rewards[i];
                var at = $"Prestige {prestigeId}, reward #{i + 1}";
                var atRu = $"Престиж {prestigeId}, награда #{i + 1}";

                if (!Enum.TryParse<RewardType>(entry.Type?.Trim(), true, out var type) || !Enum.IsDefined(type))
                {
                    throw Fail($"{at}: unknown reward type '{entry.Type}'.", $"{atRu}: неизвестный тип награды '{entry.Type}'.");
                }

                if (entry.Count is < 1)
                {
                    throw Fail($"{at}: count must be at least 1.", $"{atRu}: количество должно быть не меньше 1.");
                }

                if (type == RewardType.Item)
                {
                    if (!IsId(entry.Tpl) || !templates.Items.ContainsKey(new MongoId(entry.Tpl)))
                    {
                        throw Fail($"{at}: item '{entry.Tpl}' does not exist in the item database.", $"{atRu}: предмет '{entry.Tpl}' отсутствует в базе предметов.");
                    }
                }
                else if (type == RewardType.CustomizationDirect)
                {
                    if (!IsId(entry.Target) || !templates.Customization.ContainsKey(new MongoId(entry.Target)))
                    {
                        throw Fail($"{at}: customization '{entry.Target}' does not exist in the database.", $"{atRu}: кастомизация '{entry.Target}' отсутствует в базе.");
                    }
                }
                else if (type == RewardType.Skill && string.IsNullOrWhiteSpace(entry.Target))
                {
                    throw Fail($"{at}: skill reward needs a skill name.", $"{atRu}: для награды-навыка нужно имя навыка.");
                }
            }
        }
    }
}
