using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Eft.Common.Tables;
using SPTarkov.Server.Core.Models.Spt.Tables;
using PrestigeConditionsOverrideServer.Config;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>Quest blacklist (removes "complete quest X" from prestige elements) and quest start overrides.</summary>
[Injectable(InjectionType.Singleton)]
public sealed class QuestPatcher(TemplateTable templates, PrestigeSnapshotService snapshot)
{
    /// <summary>Returns the number of individual quest-related changes.</summary>
    public int Apply(ApplyContext ctx, IReadOnlyList<PrestigeElement> prestiges, QuestsConfig config)
    {
        var changes = 0;

        foreach (var (questId, prestigeIds) in config.Blacklist)
        {
            foreach (var prestigeId in prestigeIds.Distinct(StringComparer.Ordinal))
            {
                var prestige = prestiges.FirstOrDefault(p => string.Equals(p.Id, prestigeId, StringComparison.Ordinal));
                if (prestige is null)
                {
                    ctx.Warn(
                        $"Prestige id not found in database: {prestigeId} (quest blacklist for {questId})",
                        $"Престиж не найден в базе данных: {prestigeId} (чёрный список квеста {questId})");
                    continue;
                }

                changes += RemoveBlacklistedQuest(ctx, prestige, questId);
            }
        }

        changes += PatchQuestStartConditions(ctx, config.StartOverrides);
        return changes;
    }

    private static int RemoveBlacklistedQuest(ApplyContext ctx, PrestigeElement prestige, string questId)
    {
        var toRemove = prestige
            .Conditions.Where(c =>
                c.ConditionType == "Quest"
                && c.Target is not null
                && c.Target.IsItem
                && string.Equals(c.Target.Item, questId, StringComparison.Ordinal)
            )
            .ToList();

        foreach (var condition in toRemove)
        {
            prestige.Conditions.Remove(condition);
            ctx.Info($"Removed quest {questId} from prestige {prestige.Id} (condition {condition.Id})");
        }

        return toRemove.Count;
    }

    private int PatchQuestStartConditions(ApplyContext ctx, Dictionary<string, QuestStartOverrideConfig> overrides)
    {
        var quests = templates.Quests;
        var changesApplied = 0;

        foreach (var (questId, config) in overrides)
        {
            if (config.Level <= 0)
            {
                ctx.Warn(
                    $"Invalid start level for quest {questId} — skipping (level must be > 0)",
                    $"Некорректный стартовый уровень квеста {questId} — пропуск (уровень должен быть > 0)");
                continue;
            }

            if (!MongoId.IsValidMongoId(questId) || !quests.TryGetValue(new MongoId(questId), out var quest))
            {
                ctx.Warn($"Quest not found in database: {questId}", $"Квест не найден в базе данных: {questId}");
                continue;
            }

            var startConditions = quest.Conditions?.AvailableForStart;
            if (startConditions is null || startConditions.Count == 0)
            {
                ctx.Warn(
                    $"Quest {questId} has no AvailableForStart conditions — skipping",
                    $"У квеста {questId} нет условий AvailableForStart — пропуск");
                continue;
            }

            var levelCondition = startConditions.FirstOrDefault(c => c.ConditionType == "Level");
            if (levelCondition is null)
            {
                ctx.Warn(
                    $"Quest {questId} has no Level start condition — skipping",
                    $"У квеста {questId} нет стартового условия Level — пропуск");
                continue;
            }

            var prestigeCondition = startConditions.FirstOrDefault(c => c.ConditionType == "PrestigeLevel");
            if (QuestStartAlreadyMatches(levelCondition, prestigeCondition, config))
            {
                continue;
            }

            // The quest is about to change: keep its pristine start conditions first.
            snapshot.EnsureQuestSnapshot(new MongoId(questId), quest);

            var previousLevel = levelCondition.Value;
            levelCondition.Value = config.Level;
            levelCondition.CompareMethod = ">=";

            var prestigePatched = false;
            if (config.PrestigeLevel.HasValue && prestigeCondition is not null)
            {
                prestigeCondition.Value = config.PrestigeLevel.Value;
                prestigeCondition.CompareMethod = "==";
                prestigePatched = true;
            }

            changesApplied++;
            ctx.Info(
                $"Quest {questId} start level {previousLevel} -> {config.Level}"
                + (prestigePatched ? $", prestigeLevel=={config.PrestigeLevel!.Value}" : ""));
        }

        return changesApplied;
    }

    private static bool QuestStartAlreadyMatches(
        QuestCondition levelCondition,
        QuestCondition? prestigeCondition,
        QuestStartOverrideConfig config
    )
    {
        if (!ConditionsPatcher.MatchesIntValue(levelCondition, config.Level))
        {
            return false;
        }

        // Without a PrestigeLevel condition on the quest there is nothing to patch on that side.
        if (!config.PrestigeLevel.HasValue || prestigeCondition is null)
        {
            return true;
        }

        return ConditionsPatcher.MatchesIntValue(prestigeCondition, config.PrestigeLevel.Value, "==");
    }
}
