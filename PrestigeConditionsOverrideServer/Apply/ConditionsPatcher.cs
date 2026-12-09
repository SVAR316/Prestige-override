using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Eft.Common.Tables;
using SPTarkov.Server.Core.Models.Enums.Hideout;
using SPTarkov.Server.Core.Utils.Json;
using PrestigeConditionsOverrideServer.Config;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>
/// Level / skill / hideout / roubles requirements of prestige elements. Logic lifted from the
/// original OnLoad; every patch is a no-op when the (freshly restored) condition already matches,
/// so a restore + apply cycle reports no phantom changes.
/// </summary>
[Injectable(InjectionType.Singleton)]
public sealed class ConditionsPatcher
{
    internal static readonly MongoId RoublesItemId = new("5449016a4bdc2d6f028b456f");

    /// <summary>Returns the number of individual condition changes.</summary>
    public int Apply(ApplyContext ctx, IReadOnlyList<PrestigeElement> prestiges, ConditionsConfig config)
    {
        var changes = 0;

        foreach (var (prestigeId, cfg) in config)
        {
            var prestige = prestiges.FirstOrDefault(p => string.Equals(p.Id, prestigeId, StringComparison.Ordinal));
            if (prestige is null)
            {
                ctx.Warn(
                    $"Prestige id not found in database: {prestigeId}",
                    $"Престиж не найден в базе данных: {prestigeId}");
                continue;
            }

            ctx.Info(
                $"Config for {prestigeId}: level={cfg.Level}, roubles={cfg.Roubles}, skills={cfg.Skills?.Count ?? 0}, hideout={cfg.Hideout?.Count ?? 0}");
            changes += PatchNonQuestConditions(ctx, prestige, cfg);
        }

        return changes;
    }

    private static int PatchNonQuestConditions(ApplyContext ctx, PrestigeElement prestige, PrestigeNonQuestConfig config)
    {
        var changes = 0;

        if (config.Level > 0)
        {
            changes += PatchLevel(ctx, prestige, config.Level);
        }

        changes += PatchSkills(ctx, prestige, config.Skills);
        changes += PatchHideout(ctx, prestige, config.Hideout);

        if (config.Roubles > 0)
        {
            changes += PatchRoubles(ctx, prestige, config.Roubles);
        }

        return changes;
    }

    private static int PatchLevel(ApplyContext ctx, PrestigeElement prestige, int level)
    {
        var condition = prestige.Conditions.FirstOrDefault(c => c.ConditionType == "Level");
        if (condition is not null && MatchesIntValue(condition, level))
        {
            return 0;
        }

        if (condition is null)
        {
            prestige.Conditions.Add(CreateBaseCondition("Level", NextIndex(prestige), c =>
            {
                c.Value = level;
                c.CompareMethod = ">=";
            }));
            ctx.Info($"Added Level>={level} to prestige {prestige.Id}");
            return 1;
        }

        ctx.Info($"Prestige {prestige.Id} level {condition.Value} -> {level}");
        condition.Value = level;
        condition.CompareMethod = ">=";
        return 1;
    }

    private static int PatchSkills(ApplyContext ctx, PrestigeElement prestige, Dictionary<string, int>? skills)
    {
        var desired = skills ?? [];
        var changes = 0;
        var existing = prestige.Conditions.Where(c => c.ConditionType == "Skill").ToList();

        foreach (var condition in existing)
        {
            var skillName = GetTargetString(condition.Target);
            if (skillName is null || !desired.ContainsKey(skillName))
            {
                prestige.Conditions.Remove(condition);
                changes++;
                ctx.Info($"Removed skill '{skillName ?? "?"}' from prestige {prestige.Id}");
            }
        }

        foreach (var (skillName, value) in desired)
        {
            var condition = prestige.Conditions.FirstOrDefault(c =>
                c.ConditionType == "Skill" && GetTargetString(c.Target) == skillName
            );

            if (condition is not null && MatchesIntValue(condition, value))
            {
                continue;
            }

            changes++;
            if (condition is null)
            {
                prestige.Conditions.Add(CreateBaseCondition("Skill", NextIndex(prestige), c =>
                {
                    c.Target = new ListOrT<string>(null, skillName);
                    c.Value = value;
                    c.CompareMethod = ">=";
                }));
                ctx.Info($"Added Skill {skillName}>={value} to prestige {prestige.Id}");
                continue;
            }

            ctx.Info($"Prestige {prestige.Id} skill {skillName} {condition.Value} -> {value}");
            condition.Value = value;
            condition.CompareMethod = ">=";
        }

        return changes;
    }

    private static int PatchHideout(ApplyContext ctx, PrestigeElement prestige, Dictionary<string, int>? hideout)
    {
        var desired = hideout ?? [];
        var changes = 0;
        var existing = prestige.Conditions.Where(c => c.ConditionType == "HideoutArea").ToList();

        foreach (var condition in existing)
        {
            var areaKey = condition.AreaType.HasValue ? ((int)condition.AreaType.Value).ToString() : null;
            if (areaKey is null || !desired.ContainsKey(areaKey))
            {
                prestige.Conditions.Remove(condition);
                changes++;
                ctx.Info($"Removed hideout area '{areaKey ?? "?"}' from prestige {prestige.Id}");
            }
        }

        foreach (var (areaKey, value) in desired)
        {
            if (!int.TryParse(areaKey, out var areaTypeInt) || !Enum.IsDefined(typeof(HideoutAreas), areaTypeInt))
            {
                ctx.Warn(
                    $"Unknown hideout area key '{areaKey}' for prestige {prestige.Id}",
                    $"Неизвестная зона убежища '{areaKey}' для престижа {prestige.Id}");
                continue;
            }

            var areaType = (HideoutAreas)areaTypeInt;

            var condition = prestige.Conditions.FirstOrDefault(c =>
                c.ConditionType == "HideoutArea" && c.AreaType == areaType
            );

            if (condition is not null && MatchesIntValue(condition, value))
            {
                continue;
            }

            changes++;
            if (condition is null)
            {
                prestige.Conditions.Add(CreateBaseCondition("HideoutArea", NextIndex(prestige), c =>
                {
                    c.AreaType = areaType;
                    c.Value = value;
                    c.CompareMethod = ">=";
                }));
                ctx.Info($"Added HideoutArea {areaType}>={value} to prestige {prestige.Id}");
                continue;
            }

            ctx.Info($"Prestige {prestige.Id} hideout {areaType} {condition.Value} -> {value}");
            condition.Value = value;
            condition.CompareMethod = ">=";
        }

        return changes;
    }

    private static int PatchRoubles(ApplyContext ctx, PrestigeElement prestige, long roubles)
    {
        var condition = prestige.Conditions.FirstOrDefault(c =>
            c.ConditionType is "HasItem" or "Item"
            && c.Target is not null
            && TargetIncludesItem(c.Target, RoublesItemId)
        );

        if (condition is not null && MatchesNumericValue(condition, roubles))
        {
            return 0;
        }

        if (condition is null)
        {
            prestige.Conditions.Add(CreateBaseCondition("HasItem", NextIndex(prestige), c =>
            {
                c.Target = new ListOrT<string>([RoublesItemId.ToString()], null);
                c.Value = roubles;
                c.CompareMethod = ">=";
                c.MinDurability = 0;
                c.MaxDurability = 100;
                c.DogtagLevel = 0;
                c.OnlyFoundInRaid = false;
                c.IsEncoded = false;
            }));
            ctx.Info($"Added roubles>={roubles} to prestige {prestige.Id}");
            return 1;
        }

        ctx.Info($"Prestige {prestige.Id} roubles {condition.Value} -> {roubles}");
        condition.ConditionType = "HasItem";
        condition.Value = roubles;
        condition.CompareMethod = ">=";
        return 1;
    }

    // ---- shared helpers (also used by QuestPatcher) -------------------------------------------

    internal static bool MatchesIntValue(QuestCondition condition, int expected, string compareMethod = ">=")
    {
        return MatchesNumericValue(condition, expected, compareMethod);
    }

    internal static bool MatchesNumericValue(QuestCondition condition, long expected, string compareMethod = ">=")
    {
        return ValuesEqual(condition.Value, expected)
            && CompareMethodsEqual(condition.CompareMethod, compareMethod);
    }

    private static bool ValuesEqual(double? actual, long expected)
    {
        if (!actual.HasValue)
        {
            return false;
        }

        return Math.Abs(actual.Value - expected) < 0.001;
    }

    /// <summary>SPT/WTT may use "&gt;=" or "GreaterOrEqual" — treat as equivalent when checking.</summary>
    private static bool CompareMethodsEqual(string? actual, string expected)
    {
        return string.Equals(NormalizeCompareMethod(actual), NormalizeCompareMethod(expected), StringComparison.Ordinal);
    }

    internal static string NormalizeCompareMethod(string? method)
    {
        if (string.IsNullOrWhiteSpace(method))
        {
            return string.Empty;
        }

        return method.Trim().ToLowerInvariant() switch
        {
            ">=" or "ge" or "greaterorequal" or "greater or equal" => ">=",
            "==" or "eq" or "equal" or "equals" => "==",
            ">" or "gt" or "greater" => ">",
            "<=" or "le" or "lessorequal" or "less or equal" => "<=",
            "<" or "lt" or "less" => "<",
            "!=" or "ne" or "notequal" or "not equal" => "!=",
            _ => method.Trim(),
        };
    }

    internal static bool TargetIncludesItem(ListOrT<string> target, MongoId itemId)
    {
        var itemIdString = itemId.ToString();

        if (target.IsItem && string.Equals(target.Item, itemIdString, StringComparison.Ordinal))
        {
            return true;
        }

        return target.List is not null && target.List.Any(id => string.Equals(id, itemIdString, StringComparison.Ordinal));
    }

    internal static string? GetTargetString(ListOrT<string>? target)
    {
        if (target is null)
        {
            return null;
        }

        if (target.IsItem)
        {
            return target.Item;
        }

        return target.List?.FirstOrDefault();
    }

    private static int NextIndex(PrestigeElement prestige)
    {
        if (prestige.Conditions.Count == 0)
        {
            return 0;
        }

        return prestige.Conditions.Max(c => c.Index ?? 0) + 1;
    }

    private static QuestCondition CreateBaseCondition(
        string conditionType,
        int index,
        Action<QuestCondition> configure
    )
    {
        var condition = new QuestCondition
        {
            Id = new MongoId(),
            Index = index,
            DynamicLocale = false,
            VisibilityConditions = [],
            GlobalQuestCounterId = string.Empty,
            ParentId = string.Empty,
            ConditionType = conditionType,
            CompareMethod = ">=",
        };

        configure(condition);
        return condition;
    }
}
