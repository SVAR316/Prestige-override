using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Eft.Common.Tables;
using SPTarkov.Server.Core.Models.Enums;
using SPTarkov.Server.Core.Models.Spt.Tables;
using PrestigeConditionsOverrideServer.Apply;

namespace PrestigeConditionsOverrideServer.Web;

/// <summary><c>targetNameRu</c> is an extra on top of the spec'd shape.</summary>
public sealed record ConditionView(
    string Kind,
    string? Target,
    string? TargetName,
    string? TargetNameRu,
    double? Value);

/// <summary><c>nameRu</c>, <c>findInRaid</c>, <c>image</c> and <c>bigImage</c> (the illustration) are extras on top of the spec'd shape.</summary>
public sealed record RewardView(
    string Id,
    string Type,
    string? Tpl,
    string? Name,
    string? NameRu,
    long? Count,
    double? Value,
    string? Target,
    bool? FindInRaid,
    bool FromDb,
    string? Image,
    string? BigImage);

/// <summary><c>custom</c>: created by this mod (not a pristine element). <c>removable</c> is always true; the UI decides what it warns about.</summary>
public sealed record PrestigeView(
    string Id,
    int Ordinal,
    string Name,
    string NameRu,
    string? Image,
    string? BigImage,
    bool RewardsOverridden,
    IReadOnlyList<ConditionView> Conditions,
    IReadOnlyList<RewardView> Rewards,
    bool Custom,
    bool Removable);

/// <summary>Live view of the prestige elements, i.e. what the game will actually serve right now.</summary>
[Injectable(InjectionType.Singleton)]
public sealed class PrestigeViewService(
    TemplateTable templates,
    ConfigManager configManager,
    PrestigeSnapshotService snapshot,
    CatalogService catalog)
{
    public IReadOnlyList<PrestigeView> Build()
    {
        var result = new List<PrestigeView>();
        var elements = templates.Prestige?.Elements ?? [];
        var rewardConfig = configManager.Rewards;
        var pristine = snapshot.PristineIds().ToHashSet(StringComparer.Ordinal);

        for (var i = 0; i < elements.Count; i++)
        {
            var element = elements[i];
            var overridden = rewardConfig.TryGetValue(element.Id, out var cfg) && cfg.Override;
            var pristineIds = snapshot.PristineRewardIds(element.Id);

            result.Add(new PrestigeView(
                element.Id,
                i + 1,
                $"Prestige {i + 1}",
                $"Престиж {i + 1}",
                element.Image,
                element.BigImage,
                overridden,
                (element.Conditions ?? []).Select(ToView).ToList(),
                (element.Rewards ?? []).Select(r => ToView(r, pristineIds)).ToList(),
                !pristine.Contains(element.Id),
                true));
        }

        return result;
    }

    private ConditionView ToView(QuestCondition c)
    {
        switch (c.ConditionType)
        {
            case "Level":
                return new ConditionView("level", null, null, null, c.Value);

            case "Skill":
            {
                var skill = ConditionsPatcher.GetTargetString(c.Target) ?? string.Empty;
                var name = catalog.SkillName(skill);
                return new ConditionView("skill", skill, name.En, name.Ru, c.Value);
            }

            case "HideoutArea":
            {
                var area = c.AreaType.HasValue ? (int)c.AreaType.Value : -1;
                var name = catalog.HideoutName(area);
                return new ConditionView("hideout", area.ToString(), name.En, name.Ru, c.Value);
            }

            case "HasItem" or "Item" when c.Target is not null && ConditionsPatcher.TargetIncludesItem(c.Target, ConditionsPatcher.RoublesItemId):
                return new ConditionView("roubles", null, null, null, c.Value);

            case "HasItem" or "Item":
            {
                var tpl = ConditionsPatcher.GetTargetString(c.Target) ?? string.Empty;
                var name = catalog.ItemName(tpl);
                return new ConditionView("item", tpl, name.En, name.Ru, c.Value);
            }

            case "Quest":
            {
                var quest = ConditionsPatcher.GetTargetString(c.Target) ?? string.Empty;
                var name = catalog.QuestName(quest);
                return new ConditionView("quest", quest, name.En, name.Ru, null);
            }

            default:
                return new ConditionView((c.ConditionType ?? "unknown").ToLowerInvariant(), ConditionsPatcher.GetTargetString(c.Target), null, null, c.Value);
        }
    }

    private RewardView ToView(Reward r, HashSet<string> pristineIds)
    {
        var id = r.Id.ToString();
        var type = r.Type?.ToString() ?? "Unknown";
        var fromDb = pristineIds.Contains(id);
        var img = r.IllustrationConfig?.Image;
        var big = r.IllustrationConfig?.BigImage;

        switch (r.Type)
        {
            case RewardType.Item:
            {
                var item = r.Items?.FirstOrDefault();
                var tpl = item?.Template.ToString();
                var count = item?.Upd?.StackObjectsCount ?? r.Value;
                var name = tpl is null ? null : catalog.ItemName(tpl);
                return new RewardView(id, type, tpl, name?.En, name?.Ru, count.HasValue ? (long)count.Value : null, r.Value, r.Target, r.FindInRaid, fromDb, img, big);
            }

            case RewardType.CustomizationDirect or RewardType.Customization or RewardType.CustomizationOffer:
            {
                var name = r.Target is null ? null : catalog.CustomizationName(r.Target);
                return new RewardView(id, type, null, name?.En, name?.Ru, null, r.Value, r.Target, null, fromDb, img, big);
            }

            case RewardType.Skill:
            {
                var name = r.Target is null ? null : catalog.SkillName(r.Target);
                return new RewardView(id, type, null, name?.En, name?.Ru, null, r.Value, r.Target, null, fromDb, img, big);
            }

            case RewardType.ExtraDailyQuest:
            {
                // The target is the fixed "Daily task" locale id, not a trader.
                var name = r.Target is null ? null : catalog.LocaleName(r.Target);
                return new RewardView(id, type, null, name?.En, name?.Ru, null, r.Value, r.Target, null, fromDb, img, big);
            }

            default:
                return new RewardView(id, type, null, null, null, null, r.Value, r.Target, null, fromDb, img, big);
        }
    }
}
