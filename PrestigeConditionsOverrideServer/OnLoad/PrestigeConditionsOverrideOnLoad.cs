using SPTarkov.Common.Models.Logging;
using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.DI;
using PrestigeConditionsOverrideServer.Apply;

namespace PrestigeConditionsOverrideServer.OnLoad;

// After WTT-ContentBackport (it adds prestige 5/6 at PostLoad), so those elements exist when we snapshot.
[Injectable(TypePriority = OnLoadOrder.PostLoad + 1000)]
public sealed class PrestigeConditionsOverrideOnLoad(
    ISptLogger<PrestigeConditionsOverrideOnLoad> logger,
    ConfigManager configManager,
    PrestigeApplyService applyService
) : IOnLoad
{
    public Task OnLoadAsync(CancellationToken cancellationToken)
    {
        try
        {
            configManager.Load();
            applyService.ApplyAll();
            logger.Info("[PrestigeConditionsOverride] Web UI: /prestigeoverride/app.html");
        }
        catch (Exception ex)
        {
            logger.Error($"[PrestigeConditionsOverride] Failed to apply the configuration: {ex.Message}", ex);
        }

        return Task.CompletedTask;
    }
}
