using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using SPTarkov.Common.Models.Logging;
using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Enums.Hideout;
using SPTarkov.Server.Core.Models.Spt.Tables;
using SPTarkov.Server.Core.Services.Locales;

namespace PrestigeConditionsOverrideServer.Web;

/// <summary>Item picker row. <c>*Ru</c> and <c>icon</c> are extras on top of the spec'd shape.</summary>
public sealed record ItemRow(
    string Tpl,
    string Name,
    string NameRu,
    string ShortName,
    string ShortNameRu,
    string Parent,
    string ParentName,
    string ParentNameRu,
    bool Icon);

public sealed record CustomizationRow(string Id, string Name, string NameRu, string Type);
public sealed record TraderRow(string Id, string Name, string NameRu);
public sealed record QuestRow(string Id, string Name, string NameRu, string TraderId, string TraderName, string TraderNameRu);
public sealed record NamedRow(string Id, string Name, string NameRu);

/// <summary>Serialised catalogue, ready to send. Immutable; one instance per process.</summary>
public sealed record CatalogBlob(byte[] Json, byte[] Gzip, string ETag);

/// <summary>
/// Pickers and name lookups backed by the server's own database and locales. Everything is built
/// lazily on first use (the first Russian locale load is large) and kept for the process lifetime.
/// </summary>
[Injectable(InjectionType.Singleton)]
public sealed class CatalogService(
    ISptLogger<CatalogService> logger,
    ConfigManager configManager,
    TemplateTable templates,
    TradersTable traders,
    LocaleService locales)
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false,
    };

    // Skill ids the UI offers besides those found in conditions; kept only when the locale knows them.
    private static readonly string[] CommonSkills =
    [
        "Endurance", "Strength", "Vitality", "Health", "StressResistance", "Metabolism", "Immunity",
        "Perception", "Intellect", "Attention", "Charisma", "Memory", "CovertMovement", "Search",
        "MagDrills", "Recoil", "Sniper", "Pistol", "Revolver", "SMG", "Assault", "Shotgun", "LMG",
        "HMG", "DMR", "Throwing", "Melee", "AimDrills", "Troubleshooting", "TroubleShooting",
        "Surgery", "FirstAid", "Crafting", "HideoutManagement", "WeaponTreatment", "Lockpicking",
    ];

    private readonly object _gate = new();
    private volatile CatalogBlob? _items;
    private volatile IReadOnlyDictionary<string, string> _icons = new Dictionary<string, string>();
    private volatile IReadOnlyList<CustomizationRow>? _customization;
    private volatile IReadOnlyList<TraderRow>? _traders;
    private volatile IReadOnlyList<QuestRow>? _quests;
    private volatile IReadOnlyList<NamedRow>? _skills;
    private volatile IReadOnlyList<NamedRow>? _hideout;

    // ---- locale helpers -------------------------------------------------------------------------

    private Dictionary<string, string> En => locales.GetLocaleDb("en");
    private Dictionary<string, string> Ru => locales.GetLocaleDb("ru");

    private static string? Pick(Dictionary<string, string> db, string key) =>
        db.TryGetValue(key, out var v) && !string.IsNullOrWhiteSpace(v) ? v : null;

    private LocalizedText Localized(string key, string fallback)
    {
        var en = Pick(En, key) ?? fallback;
        return new LocalizedText(en, Pick(Ru, key) ?? en);
    }

    public LocalizedText ItemName(string tpl)
    {
        var fallback = MongoId.IsValidMongoId(tpl) && templates.Items.TryGetValue(new MongoId(tpl), out var t) && !string.IsNullOrWhiteSpace(t.Name)
            ? t.Name
            : tpl;
        return Localized($"{tpl} Name", fallback);
    }

    public LocalizedText CustomizationName(string id)
    {
        var fallback = MongoId.IsValidMongoId(id) && templates.Customization.TryGetValue(new MongoId(id), out var c) && !string.IsNullOrWhiteSpace(c.Name)
            ? c.Name
            : id;
        return Localized($"{id} Name", fallback);
    }

    public LocalizedText QuestName(string id)
    {
        var en = Pick(En, $"{id} name") ?? Pick(En, $"{id} Name");
        if (en is null)
        {
            var fallback = MongoId.IsValidMongoId(id) && templates.Quests.TryGetValue(new MongoId(id), out var q)
                ? (string.IsNullOrWhiteSpace(q.QuestName) ? q.Name : q.QuestName)
                : null;
            en = string.IsNullOrWhiteSpace(fallback) ? id : fallback;
        }

        var ru = Pick(Ru, $"{id} name") ?? Pick(Ru, $"{id} Name") ?? en;
        return new LocalizedText(en, ru);
    }

    /// <summary>Plain '{id} Name' locale lookup, falling back to the id.</summary>
    public LocalizedText LocaleName(string id) => Localized($"{id} Name", id);

    public LocalizedText TraderName(string id) => Localized($"{id} Nickname", id);

    public LocalizedText SkillName(string id) => Localized(id, id);

    public LocalizedText HideoutName(int area) =>
        Localized($"hideout_area_{area}_name", Enum.IsDefined(typeof(HideoutAreas), area) ? ((HideoutAreas)area).ToString() : area.ToString());

    // ---- item catalogue (gzip + ETag) -----------------------------------------------------------

    public CatalogBlob GetItems()
    {
        var existing = _items;
        if (existing is not null)
        {
            return existing;
        }

        lock (_gate)
        {
            // A failed build leaves _items null, so the next request tries again.
            return _items ??= BuildItems();
        }
    }

    /// <summary>
    /// The cached PNG for a template id, only ever from the precomputed map. The request value is a
    /// dictionary key and is never used to build a path.
    /// </summary>
    public bool TryGetIcon(string tpl, out string path)
    {
        GetItems();
        return _icons.TryGetValue(tpl, out path!);
    }

    private CatalogBlob BuildItems()
    {
        var items = templates.Items;
        var en = En;
        var ru = Ru;

        var icons = ClientIconIndex.Build(
            configManager.ModPath,
            items.Where(kv => kv.Value.Type == "Item").Select(kv => kv.Key.ToString()),
            logger);

        var rows = new List<ItemRow>(items.Count);
        foreach (var (tpl, item) in items.OrderBy(kv => kv.Key.ToString(), StringComparer.Ordinal))
        {
            if (item.Type != "Item")
            {
                continue;
            }

            var id = tpl.ToString();
            var nameEn = Pick(en, $"{id} Name") ?? (string.IsNullOrWhiteSpace(item.Name) ? id : item.Name);
            var nameRu = Pick(ru, $"{id} Name") ?? nameEn;
            var shortEn = Pick(en, $"{id} ShortName") ?? nameEn;
            var shortRu = Pick(ru, $"{id} ShortName") ?? shortEn;

            var parentId = item.Parent.ToString();
            var parentFallback = items.TryGetValue(item.Parent, out var node) && !string.IsNullOrWhiteSpace(node.Name) ? node.Name : parentId;
            var parentEn = Pick(en, $"{parentId} Name") ?? parentFallback;
            var parentRu = Pick(ru, $"{parentId} Name") ?? parentEn;

            rows.Add(new ItemRow(id, nameEn, nameRu, shortEn, shortRu, parentId, parentEn, parentRu, icons.ContainsKey(id)));
        }

        _icons = icons;
        var json = JsonSerializer.SerializeToUtf8Bytes(rows, JsonOptions);
        var gzip = Compress(json);
        var etag = "\"" + Convert.ToHexString(SHA256.HashData(json))[..24].ToLowerInvariant() + "\"";

        logger.Info(
            $"[PrestigeConditionsOverride] Item catalogue built: {rows.Count} items, {json.Length / 1024} KB ({gzip.Length / 1024} KB gzip), item icons from the game cache: {icons.Count}/{rows.Count}.");

        return new CatalogBlob(json, gzip, etag);
    }

    // ---- small catalogues -----------------------------------------------------------------------

    public IReadOnlyList<CustomizationRow> GetCustomization()
    {
        lock (_gate)
        {
            return _customization ??= templates.Customization
                .Where(kv => string.Equals(kv.Value.Type, "Item", StringComparison.Ordinal))
                .Select(kv =>
                {
                    var id = kv.Key.ToString();
                    var name = CustomizationName(id);
                    // The parent node's name is the slot kind (Body, Feet, Floor, Wall, ...).
                    var type = !string.IsNullOrEmpty(kv.Value.Parent)
                        && MongoId.IsValidMongoId(kv.Value.Parent)
                        && templates.Customization.TryGetValue(new MongoId(kv.Value.Parent), out var parent)
                        && !string.IsNullOrWhiteSpace(parent.Name)
                            ? parent.Name
                            : kv.Value.Parent ?? string.Empty;
                    return new CustomizationRow(id, name.En, name.Ru, type);
                })
                .OrderBy(r => r.Type, StringComparer.Ordinal)
                .ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
    }

    public IReadOnlyList<TraderRow> GetTraders()
    {
        lock (_gate)
        {
            return _traders ??= BuildTraders();
        }
    }

    private List<TraderRow> BuildTraders()
    {
        var rows = new List<TraderRow>();
        foreach (var key in traders.ExtensionData?.Keys.ToList() ?? [])
        {
            if (string.IsNullOrEmpty(key) || !MongoId.IsValidMongoId(key))
            {
                continue;
            }

            try
            {
                var trader = traders.GetTrader(new MongoId(key));
                var fallback = trader?.Base?.Nickname;
                var name = Localized($"{key} Nickname", string.IsNullOrWhiteSpace(fallback) ? key : fallback);
                rows.Add(new TraderRow(key, name.En, name.Ru));
            }
            catch (Exception ex)
            {
                logger.Debug($"[PrestigeConditionsOverride] Skipping trader {key}: {ex.Message}");
            }
        }

        return rows.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    public IReadOnlyList<QuestRow> GetQuests()
    {
        lock (_gate)
        {
            return _quests ??= templates.Quests
                .Select(kv =>
                {
                    var id = kv.Key.ToString();
                    var name = QuestName(id);
                    var traderId = kv.Value.TraderId.ToString();
                    var trader = TraderName(traderId);
                    return new QuestRow(id, name.En, name.Ru, traderId, trader.En, trader.Ru);
                })
                .OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
    }

    public IReadOnlyList<NamedRow> GetSkills()
    {
        lock (_gate)
        {
            return _skills ??= BuildSkills();
        }
    }

    private List<NamedRow> BuildSkills()
    {
        var ids = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        void Add(string? id)
        {
            if (!string.IsNullOrWhiteSpace(id) && seen.Add(id))
            {
                ids.Add(id);
            }
        }

        foreach (var element in templates.Prestige?.Elements ?? [])
        {
            foreach (var c in element.Conditions.Where(c => c.ConditionType == "Skill"))
            {
                Add(Apply.ConditionsPatcher.GetTargetString(c.Target));
            }
        }

        foreach (var quest in templates.Quests.Values)
        {
            foreach (var list in new[] { quest.Conditions?.AvailableForStart, quest.Conditions?.AvailableForFinish })
            {
                foreach (var c in list?.Where(c => c.ConditionType == "Skill") ?? [])
                {
                    Add(Apply.ConditionsPatcher.GetTargetString(c.Target));
                }
            }
        }

        var en = En;
        foreach (var skill in CommonSkills)
        {
            if (en.ContainsKey(skill))
            {
                Add(skill);
            }
        }

        return ids
            .Select(id =>
            {
                var name = SkillName(id);
                return new NamedRow(id, name.En, name.Ru);
            })
            .OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public IReadOnlyList<NamedRow> GetHideout()
    {
        lock (_gate)
        {
            return _hideout ??= Enum.GetValues<HideoutAreas>()
                .Where(a => a != HideoutAreas.NotSet)
                .Select(a =>
                {
                    var name = HideoutName((int)a);
                    return new NamedRow(((int)a).ToString(), name.En, name.Ru);
                })
                .ToList();
        }
    }

    private static byte[] Compress(byte[] data)
    {
        using var output = new MemoryStream();
        using (var gz = new GZipStream(output, CompressionLevel.Optimal))
        {
            gz.Write(data);
        }

        return output.ToArray();
    }
}
