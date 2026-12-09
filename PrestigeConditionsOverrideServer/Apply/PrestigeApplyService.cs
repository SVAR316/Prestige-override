using SPTarkov.Common.Models.Logging;
using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Spt.Tables;
using SPTarkov.Server.Core.Routers;
using PrestigeConditionsOverrideServer.Web;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>Restore the pristine snapshot, then apply the whole config again.</summary>
[Injectable(InjectionType.Singleton)]
public sealed class PrestigeApplyService(
    ISptLogger<PrestigeApplyService> logger,
    TemplateTable templates,
    ConfigManager configManager,
    PrestigeSnapshotService snapshot,
    PrestigeLocaleService localeService,
    ImageStoreService imageStore,
    ImageRouter imageRouter,
    LevelsPatcher levelsPatcher,
    ConditionsPatcher conditionsPatcher,
    QuestPatcher questPatcher,
    RewardsPatcher rewardsPatcher)
{
    private readonly object _applyGate = new();
    private volatile ApplyReport _last = ApplyReport.Empty;

    /// <summary>Report of the most recent apply pass (empty before the first one).</summary>
    public ApplyReport LastReport => _last;

    public ApplyReport ApplyAll()
    {
        lock (_applyGate)
        {
            var mod = configManager.Mod;
            var ctx = new ApplyContext(mod.VerboseLogging, message => logger.Info(message));

            snapshot.Capture();
            snapshot.RestoreAll();
            // Names of levels added by an earlier pass go away with the levels themselves.
            localeService.Replace(new Dictionary<string, IReadOnlyDictionary<string, string>>());

            if (!mod.Enabled)
            {
                logger.Info("[PrestigeConditionsOverride] Disabled via config, database left in its original state.");
                return _last = ApplyReport.Empty;
            }

            // Before the patchers: every uploaded image is reachable by the time a level or reward points at it.
            imageStore.RegisterRoutes(imageRouter);

            var prestiges = templates.Prestige?.Elements ?? [];
            // First: the levels it creates are targets for the three patchers below.
            var levelChanges = mod.EnableLevels ? levelsPatcher.Apply(ctx, prestiges, configManager.Levels) : 0;
            var conditionChanges = mod.EnableConditions ? conditionsPatcher.Apply(ctx, prestiges, configManager.Conditions) : 0;
            var questChanges = mod.EnableQuestPatches ? questPatcher.Apply(ctx, prestiges, configManager.Quests) : 0;
            var rewardChanges = mod.EnableRewards ? rewardsPatcher.Apply(ctx, prestiges, configManager.Rewards) : 0;

            var report = new ApplyReport(conditionChanges, questChanges, rewardChanges, levelChanges, ctx.Warnings.ToList());

            logger.Success(
                $"[PrestigeConditionsOverride] Applied: {conditionChanges} condition change(s), {questChanges} quest change(s), {rewardChanges} reward change(s), {levelChanges} level change(s), {report.Warnings.Count} warning(s).");
            foreach (var warning in report.Warnings)
            {
                logger.Warning($"[PrestigeConditionsOverride] {warning.En}");
            }

            return _last = report;
        }
    }
}
