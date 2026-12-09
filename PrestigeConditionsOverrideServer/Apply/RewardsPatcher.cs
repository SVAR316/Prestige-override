using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Eft.Common.Tables;
using SPTarkov.Server.Core.Models.Enums;
using SPTarkov.Server.Core.Models.Spt.Tables;
using SPTarkov.Server.Core.Utils;
using PrestigeConditionsOverrideServer.Config;
using PrestigeConditionsOverrideServer.Web;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>Replaces the reward list of prestiges that opted in with <c>override: true</c>.</summary>
[Injectable(InjectionType.Singleton)]
public sealed class RewardsPatcher(
    TemplateTable templates,
    PrestigeSnapshotService snapshot,
    JsonUtil jsonUtil,
    ImageStoreService imageStore)
{
    /// <summary>Returns the number of rewards that differ from the pristine ones (ignoring Index).</summary>
    public int Apply(ApplyContext ctx, IReadOnlyList<PrestigeElement> prestiges, RewardsConfig config)
    {
        var changes = 0;

        foreach (var (prestigeId, cfg) in config)
        {
            if (!cfg.Override)
            {
                continue;
            }

            var prestige = prestiges.FirstOrDefault(p => string.Equals(p.Id, prestigeId, StringComparison.Ordinal));
            if (prestige is null)
            {
                ctx.Warn(
                    $"Prestige id not found in database: {prestigeId}",
                    $"Престиж не найден в базе данных: {prestigeId}");
                continue;
            }

            var pristine = snapshot.ClonePristineRewards(prestigeId);
            // Separate copies to mutate: `pristine` stays untouched for the difference count.
            var pristineById = snapshot.ClonePristineRewards(prestigeId)
                .GroupBy(r => r.Id.ToString(), StringComparer.Ordinal)
                .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
            var usedIds = new HashSet<string>(StringComparer.Ordinal);

            var built = new List<Reward>(cfg.Rewards.Count);
            for (var i = 0; i < cfg.Rewards.Count; i++)
            {
                var reward = BuildReward(ctx, prestigeId, i, cfg.Rewards[i], pristineById, usedIds);
                if (reward is null)
                {
                    continue;
                }

                reward.Index = built.Count;
                built.Add(reward);
            }

            var diff = CountDifferences(pristine, built);
            changes += diff;
            ctx.Info($"Prestige {prestigeId}: {built.Count} reward(s) written ({diff} differ from the database)");

            // In place: other services may hold this list.
            prestige.Rewards.Clear();
            prestige.Rewards.AddRange(built);
        }

        return changes;
    }

    private Reward? BuildReward(
        ApplyContext ctx,
        string prestigeId,
        int position,
        RewardEntry entry,
        Dictionary<string, Reward> pristineById,
        HashSet<string> usedIds)
    {
        var at = $"prestige {prestigeId}, reward #{position + 1}";

        if (!Enum.TryParse<RewardType>(entry.Type?.Trim(), true, out var type) || !Enum.IsDefined(type))
        {
            ctx.Warn($"Skipped {at}: unknown reward type '{entry.Type}'", $"Пропущена награда ({at}): неизвестный тип '{entry.Type}'");
            return null;
        }

        string? tpl = null;
        long count = 1;

        if (type == RewardType.Item)
        {
            tpl = entry.Tpl?.Trim();
            if (string.IsNullOrEmpty(tpl) || !MongoId.IsValidMongoId(tpl) || !templates.Items.ContainsKey(new MongoId(tpl)))
            {
                ctx.Warn($"Skipped {at}: item '{entry.Tpl}' not in the item database", $"Пропущена награда ({at}): предмета '{entry.Tpl}' нет в базе");
                return null;
            }

            count = entry.Count ?? (entry.Value.HasValue ? (long)entry.Value.Value : 1);
            if (count < 1)
            {
                ctx.Warn($"Skipped {at}: count must be at least 1", $"Пропущена награда ({at}): количество должно быть не меньше 1");
                return null;
            }
        }
        else if (type == RewardType.CustomizationDirect)
        {
            if (string.IsNullOrEmpty(entry.Target) || !MongoId.IsValidMongoId(entry.Target) || !templates.Customization.ContainsKey(new MongoId(entry.Target)))
            {
                ctx.Warn($"Skipped {at}: customization '{entry.Target}' not in the database", $"Пропущена награда ({at}): кастомизации '{entry.Target}' нет в базе");
                return null;
            }
        }

        // Existing id that is still in the snapshot: clone it so illustrationConfig, gameMode,
        // availableInGameEditions and the in-game icons survive. A repeated id gets a fresh clone.
        Reward? reward = null;
        var cloned = false;
        if (!string.IsNullOrEmpty(entry.Id) && pristineById.ContainsKey(entry.Id))
        {
            var first = usedIds.Add(entry.Id);
            reward = first
                ? pristineById[entry.Id]
                : snapshot.ClonePristineRewards(prestigeId).FirstOrDefault(r => r.Id.ToString() == entry.Id);
            cloned = reward is not null;
            if (reward is not null && !first)
            {
                reward.Id = new MongoId();
            }
        }

        if (reward is null)
        {
            reward = new Reward
            {
                Id = new MongoId(),
                Unknown = false,
                GameMode = ["regular", "pve"],
                AvailableInGameEditions = [],
                IsHidden = false,
            };
        }
        else if (reward.Type != type)
        {
            // Type changed on a cloned reward: drop the fields of the old type.
            reward.Target = null;
            reward.Value = null;
            reward.Items = null;
            reward.FindInRaid = null;
            reward.IsEncoded = null;
        }

        reward.Type = type;

        switch (type)
        {
            case RewardType.Item:
                ApplyItem(reward, tpl!, count, entry.FindInRaid ?? false);
                break;

            case RewardType.ExtraDailyQuest:
                // The client expects the fixed "Daily task" id here.
                reward.Target = string.IsNullOrWhiteSpace(entry.Target) ? ExtraDailyQuestTarget : entry.Target;
                reward.Value = entry.Value ?? reward.Value ?? 1;
                break;

            case RewardType.Stub:
                break;

            default:
                if (entry.Target is not null)
                {
                    reward.Target = entry.Target;
                }

                if (entry.Value.HasValue)
                {
                    reward.Value = entry.Value;
                }
                else if (!cloned && entry.Count.HasValue)
                {
                    reward.Value = entry.Count;
                }

                break;
        }

        ApplyIllustration(ctx, at, reward, entry);

        return reward;
    }

    /// <summary>
    /// Fills the reward's illustration from the entry's image fields. Fields the entry leaves unset, and the
    /// rest of the reward, stay as they were. An image that points at a deleted upload is skipped with a warning.
    /// </summary>
    private void ApplyIllustration(ApplyContext ctx, string at, Reward reward, RewardEntry entry)
    {
        var image = UsableImage(ctx, at, entry.Image);
        var bigImage = UsableImage(ctx, at, entry.BigImage);
        if (image is null && bigImage is null && !entry.IsBigImage.HasValue)
        {
            return;
        }

        reward.IllustrationConfig ??= new IllustrationConfig();
        if (image is not null)
        {
            reward.IllustrationConfig.Image = image;
        }

        if (bigImage is not null)
        {
            reward.IllustrationConfig.BigImage = bigImage;
        }

        if (entry.IsBigImage.HasValue)
        {
            reward.IllustrationConfig.IsBigImage = entry.IsBigImage.Value;
        }
    }

    private string? UsableImage(ApplyContext ctx, string at, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (imageStore.IsMissing(value))
        {
            ctx.Warn(
                $"Reward image {value} ({at}) is not in the images folder, the reward keeps its own illustration",
                $"Изображения {value} ({at}) нет в папке images, награда сохраняет свою иллюстрацию");
            return null;
        }

        return value;
    }

    internal const string ExtraDailyQuestTarget = "615ffc701c97c768137e719b";

    private static void ApplyItem(Reward reward, string tpl, long count, bool findInRaid)
    {
        // Reuse the existing stack when it is the same template, so an untouched reward stays identical.
        var item = reward.Items is { Count: 1 } list && string.Equals(list[0].Template.ToString(), tpl, StringComparison.Ordinal)
            ? list[0]
            : new Item { Id = new MongoId(), Template = new MongoId(tpl) };

        item.Upd ??= new Upd();
        item.Upd.StackObjectsCount = count;
        item.Upd.SpawnedInSession = findInRaid ? true : null;

        reward.Items = [item];
        reward.Value = count;
        reward.FindInRaid = findInRaid;
        reward.IsEncoded ??= false;
        // Vanilla item rewards point at the id of their first item.
        reward.Target = item.Id.ToString();
    }

    private int CountDifferences(List<Reward> pristine, List<Reward> built)
    {
        var diff = Math.Max(0, pristine.Count - built.Count);
        for (var i = 0; i < built.Count; i++)
        {
            if (i >= pristine.Count || Fingerprint(pristine[i]) != Fingerprint(built[i]))
            {
                diff++;
            }
        }

        return diff;
    }

    private string Fingerprint(Reward reward)
    {
        var index = reward.Index;
        reward.Index = null;
        try
        {
            return jsonUtil.Serialize(reward) ?? string.Empty;
        }
        finally
        {
            reward.Index = index;
        }
    }
}
