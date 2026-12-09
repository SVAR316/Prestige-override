using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Eft.Common.Tables;
using PrestigeConditionsOverrideServer.Config;
using PrestigeConditionsOverrideServer.Web;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>
/// Drops prestige levels and creates new ones. Runs first, so the ids it creates can be targeted by
/// the conditions, quest and reward configs in the same pass.
/// </summary>
[Injectable(InjectionType.Singleton)]
public sealed class LevelsPatcher(
    PrestigeSnapshotService snapshot,
    PrestigeLocaleService localeService,
    ImageStoreService imageStore)
{
    /// <summary>Returns the number of elements added plus removed.</summary>
    public int Apply(ApplyContext ctx, List<PrestigeElement> prestiges, LevelsConfig config)
    {
        var changes = 0;
        var names = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);

        foreach (var id in config.Remove ?? [])
        {
            var index = prestiges.FindIndex(p => string.Equals(p.Id, id, StringComparison.Ordinal));
            if (index < 0)
            {
                ctx.Warn(
                    $"Prestige to remove not found in the database: {id}",
                    $"Престиж для удаления не найден в базе данных: {id}");
                continue;
            }

            prestiges.RemoveAt(index);
            changes++;
            ctx.Info($"Prestige {id}: removed");
        }

        var pristineIds = snapshot.PristineIds().ToHashSet(StringComparer.Ordinal);
        var seen = new HashSet<string>(StringComparer.Ordinal);

        foreach (var add in config.Add ?? [])
        {
            var id = add.Id?.Trim() ?? string.Empty;

            if (string.IsNullOrEmpty(id) || !MongoId.IsValidMongoId(id))
            {
                ctx.Warn(
                    $"Skipped a new prestige: '{add.Id}' is not a valid id",
                    $"Пропущен новый престиж: '{add.Id}' не является корректным id");
                continue;
            }

            if (!seen.Add(id))
            {
                ctx.Warn(
                    $"Skipped a new prestige: id {id} is used more than once",
                    $"Пропущен новый престиж: id {id} встречается больше одного раза");
                continue;
            }

            if (pristineIds.Contains(id) || prestiges.Any(p => string.Equals(p.Id, id, StringComparison.Ordinal)))
            {
                ctx.Warn(
                    $"Skipped a new prestige: id {id} already exists in the database",
                    $"Пропущен новый престиж: id {id} уже есть в базе данных");
                continue;
            }

            var template = ResolveTemplate(add.CopyFrom, prestiges);
            if (template is null)
            {
                ctx.Warn(
                    $"Skipped new prestige {id}: copyFrom '{add.CopyFrom}' is not a known prestige",
                    $"Пропущен новый престиж {id}: copyFrom '{add.CopyFrom}' не является известным престижем");
                continue;
            }

            var rewards = add.CopyRewards ? template.Rewards ?? [] : [];
            foreach (var reward in rewards)
            {
                reward.Id = new MongoId();
            }

            prestiges.Add(new PrestigeElement
            {
                Id = id,
                Conditions = [],
                Rewards = rewards,
                TransferConfigs = template.TransferConfigs,
                Image = CheckedImage(ctx, id, add.Image) ?? template.Image,
                BigImage = CheckedImage(ctx, id, add.BigImage) ?? template.BigImage,
            });

            var text = (add.Name ?? new()).Where(kv => !string.IsNullOrWhiteSpace(kv.Value)).ToDictionary(kv => kv.Key, kv => kv.Value, StringComparer.Ordinal);
            if (!text.ContainsKey("en"))
            {
                ctx.Warn(
                    $"New prestige {id} has no English name, its id is used instead",
                    $"У нового престижа {id} нет английского названия, вместо него используется id");
                text["en"] = id;
            }

            names[id] = text;
            changes++;
            ctx.Info($"Prestige {id}: added (copy of {add.CopyFrom}, {rewards.Count} reward(s))");
        }

        localeService.Replace(names);
        return changes;
    }

    /// <summary>
    /// The configured image, or null when it should come from the template: nothing configured, or it points
    /// at an uploaded image that is no longer in the store.
    /// </summary>
    private string? CheckedImage(ApplyContext ctx, string id, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (imageStore.IsMissing(value))
        {
            ctx.Warn(
                $"New prestige {id}: image {value} is not in the images folder, the template's image is used",
                $"Новый престиж {id}: изображения {value} нет в папке images, используется изображение шаблона");
            return null;
        }

        return value;
    }

    /// <summary>A fresh copy of the template: a pristine element, or a level added earlier in this same pass.</summary>
    private PrestigeElement? ResolveTemplate(string? copyFrom, List<PrestigeElement> prestiges)
    {
        if (string.IsNullOrEmpty(copyFrom))
        {
            return null;
        }

        var pristine = snapshot.ClonePristineElement(copyFrom);
        if (pristine is not null)
        {
            return pristine;
        }

        var live = prestiges.FirstOrDefault(p => string.Equals(p.Id, copyFrom, StringComparison.Ordinal));
        return live is null ? null : snapshot.CloneElement(live);
    }
}
