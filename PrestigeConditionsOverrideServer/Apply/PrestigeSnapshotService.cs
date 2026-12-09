using SPTarkov.Common.Models.Logging;
using SPTarkov.DI.Annotations;
using SPTarkov.Server.Core.Models.Common;
using SPTarkov.Server.Core.Models.Eft.Common.Tables;
using SPTarkov.Server.Core.Models.Spt.Tables;
using SPTarkov.Server.Core.Utils;

namespace PrestigeConditionsOverrideServer.Apply;

/// <summary>
/// Pristine copies of everything the mod edits. Records clone shallowly, so copies are made with
/// a JSON round trip and kept as text: every restore deserialises fresh objects, so a patched
/// object can never leak back into the snapshot.
/// </summary>
[Injectable(InjectionType.Singleton)]
public sealed class PrestigeSnapshotService(
    ISptLogger<PrestigeSnapshotService> logger,
    TemplateTable templates,
    JsonUtil jsonUtil)
{
    private sealed record ElementSnapshot(string ConditionsJson, string RewardsJson);

    private readonly object _gate = new();
    private readonly Dictionary<string, ElementSnapshot> _elements = new(StringComparer.Ordinal);

    // List membership: the pristine ids in order, the original live instances (so a removed element
    // comes back as the same object other services may still hold) and the full element json
    // (template source for new levels, independent of later edits to the live objects).
    private readonly List<string> _order = [];
    private readonly Dictionary<string, PrestigeElement> _instances = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _elementJson = new(StringComparer.Ordinal);
    private readonly Dictionary<MongoId, string> _questStarts = new();
    private bool _captured;

    public bool IsCaptured => _captured;

    /// <summary>Takes the prestige snapshot once, before the first patch. Later calls do nothing.</summary>
    public void Capture()
    {
        lock (_gate)
        {
            if (_captured)
            {
                return;
            }

            foreach (var element in templates.Prestige?.Elements ?? [])
            {
                _order.Add(element.Id);
                _instances[element.Id] = element;
                _elementJson[element.Id] = jsonUtil.Serialize(element) ?? "{}";
                _elements[element.Id] = new ElementSnapshot(
                    jsonUtil.Serialize(element.Conditions ?? []) ?? "[]",
                    jsonUtil.Serialize(element.Rewards ?? []) ?? "[]");
            }

            _captured = true;
            logger.Debug($"[PrestigeConditionsOverride] Snapshot taken for {_elements.Count} prestige element(s).");
        }
    }

    /// <summary>
    /// Snapshot of a quest's start conditions, taken the first time the mod is about to touch it.
    /// Must be called before the quest is modified.
    /// </summary>
    public void EnsureQuestSnapshot(MongoId questId, Quest quest)
    {
        lock (_gate)
        {
            if (_questStarts.ContainsKey(questId))
            {
                return;
            }

            _questStarts[questId] = jsonUtil.Serialize(quest.Conditions?.AvailableForStart ?? []) ?? "[]";
        }
    }

    /// <summary>
    /// Puts the pristine list membership, conditions and rewards back into the live objects, in place:
    /// removed elements return, elements added by the mod disappear.
    /// </summary>
    public void RestoreAll()
    {
        lock (_gate)
        {
            if (_captured && templates.Prestige?.Elements is { } live)
            {
                // Same List instance: other services may hold it.
                live.Clear();
                live.AddRange(_order.Select(id => _instances[id]));
            }

            foreach (var element in templates.Prestige?.Elements ?? [])
            {
                if (!_elements.TryGetValue(element.Id, out var snap))
                {
                    continue;
                }

                element.Conditions ??= [];
                Refill(element.Conditions, jsonUtil.Deserialize<List<QuestCondition>>(snap.ConditionsJson));

                element.Rewards ??= [];
                Refill(element.Rewards, jsonUtil.Deserialize<List<Reward>>(snap.RewardsJson));
            }

            foreach (var (questId, json) in _questStarts)
            {
                if (templates.Quests.TryGetValue(questId, out var quest) && quest.Conditions?.AvailableForStart is { } start)
                {
                    Refill(start, jsonUtil.Deserialize<List<QuestCondition>>(json));
                }
            }
        }
    }

    /// <summary>Ids of the prestiges the game (and other mods) shipped, in order. Falls back to the live list before the first capture.</summary>
    public IReadOnlyList<string> PristineIds()
    {
        lock (_gate)
        {
            return _captured
                ? _order.ToList()
                : (templates.Prestige?.Elements ?? []).Select(e => e.Id).ToList();
        }
    }

    /// <summary>A fresh copy of the pristine element (null when the id is not a pristine one).</summary>
    public PrestigeElement? ClonePristineElement(string prestigeId)
    {
        lock (_gate)
        {
            return _elementJson.TryGetValue(prestigeId, out var json)
                ? jsonUtil.Deserialize<PrestigeElement>(json)
                : null;
        }
    }

    /// <summary>JSON round-trip copy of any element (shallow record clones would share lists).</summary>
    public PrestigeElement? CloneElement(PrestigeElement element) =>
        jsonUtil.Deserialize<PrestigeElement>(jsonUtil.Serialize(element) ?? "{}");

    /// <summary>Fresh copies of the pristine rewards of a prestige (empty when unknown).</summary>
    public List<Reward> ClonePristineRewards(string prestigeId)
    {
        lock (_gate)
        {
            return _elements.TryGetValue(prestigeId, out var snap)
                ? jsonUtil.Deserialize<List<Reward>>(snap.RewardsJson) ?? []
                : [];
        }
    }

    /// <summary>Ids of the pristine rewards of a prestige.</summary>
    public HashSet<string> PristineRewardIds(string prestigeId) =>
        ClonePristineRewards(prestigeId).Select(r => r.Id.ToString()).ToHashSet(StringComparer.Ordinal);

    // Clear + refill: other services may hold these List instances.
    private static void Refill<T>(List<T> target, List<T>? source)
    {
        target.Clear();
        if (source is not null)
        {
            target.AddRange(source);
        }
    }
}
