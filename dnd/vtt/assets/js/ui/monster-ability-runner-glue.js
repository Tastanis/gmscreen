// Monster Ability Runner Glue
//
// Bridges the monster ability tray (Phase 5) to the ability automation runner
// (PC system at dnd/character_sheet/ability-automation/runner.js). Builds a
// monster-flavored context that reuses every VTT board callback the PC runner
// uses today.
//
// Public surface:
//   window.MonsterAbilityRunner.canRun(ability)        -> boolean
//   window.MonsterAbilityRunner.start(monster, ability, category, placement, options)
//
// Cross-module dependencies (consumed at call time, NOT at load time):
//   window.AbilityAutomationRunner   (runner.js)
//   window.VTTBoardCallbacks         (board-interactions.js, exported in Phase 9)
//   window.MaliceTracker             (board-interactions.js, exported in Phase 7)
//   window.dashboardChat             (chat sink — optional)
//
// Monster mechanic notes baked in here (matches Draw Steel rules):
//   - Monster numbers are static (no attribute math). Power rolls should use
//     `flatBonus` (already in the v3 schema) so this glue can safely return 0
//     from getAttributeBonus / getStrongestAttribute.
//   - Heroic resource and recoveries don't exist on monsters. spendResource
//     skips with a chat note.
//   - Any ability whose cost is a Malice cost deducts it from the encounter malice pool (actions and maneuvers
//     too); villain actions cost no Malice; a cost in anything else ("30 stamina") is not Malice.
//   - Triggered actions prompt the GM with a confirm dialog before firing.

(function () {
    'use strict';

    var TRIGGERED_CATEGORY = 'triggered_action';
    // Villain actions cost no Malice (Draw Steel); every other kind spends Malice when its cost says so.
    var VILLAIN_CATEGORY = 'villain_action';
    var MALICE_CATEGORY = 'malice';

    function canRun(ability) {
        if (!ability || typeof ability !== 'object') return false;
        var a = ability.automation;
        return !!(a && typeof a === 'object' && Object.keys(a).length > 0);
    }

    // The Malice a cost asks for: a number with the word Malice ("2 Malice", "3+ Malice", "Malice 2"), or, on a
    // Malice ability, a bare number ("3", "5+"). Any other cost ("30 stamina") is no Malice.
    function parseMaliceCost(resourceCost, category) {
        var text = typeof resourceCost === 'number' ? String(resourceCost) : typeof resourceCost === 'string' ? resourceCost : '';
        var match = text.match(/(\d+)\s*\+?\s*malice\b/i) || text.match(/\bmalice\s*:?\s*(\d+)/i)
            || (category === MALICE_CATEGORY ? text.match(/^\s*(\d+)\s*\+?\s*$/) : null);
        if (!match) return 0;
        var n = parseInt(match[1], 10);
        return Number.isFinite(n) && n > 0 ? n : 0;
    }

    function postChat(entry) {
        try {
            if (window.dashboardChat && typeof window.dashboardChat.sendMessage === 'function') {
                return window.dashboardChat.sendMessage({
                    message: entry.message || '',
                    type: entry.type || 'text',
                    payload: entry.payload || null
                });
            }
        } catch (e) {
            console.warn('[MonsterAbilityRunner] chat post failed', e);
        }
        return null;
    }

    function getBoardCallbacks() {
        return window.VTTBoardCallbacks || {};
    }

    // A token keeps its Stamina as hp: { current, max } (text). An unset value is not zero.
    function readStamina(value) {
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (typeof value !== 'string' || value.trim() === '') return null;
        var n = Number(value);
        return Number.isFinite(n) ? n : null;
    }

    // Winded: at or below half of maximum Stamina, rounded down. Read from the token as it is on
    // the board right now, not from the copy the tray was opened with.
    function isWindedFromPlacement(placement) {
        if (!placement) return false;
        var board = getBoardCallbacks();
        var live = null;
        if (placement.id && typeof board.getPlacementById === 'function') {
            try { live = board.getPlacementById(placement.id); } catch (e) { live = null; }
        }
        var source = live || placement;
        var hp = source.hp;
        var cur = hp && typeof hp === 'object' ? readStamina(hp.current) : readStamina(hp);
        var max = hp && typeof hp === 'object' ? readStamina(hp.max) : readStamina(source.maxHp);
        if (cur === null || max === null || max <= 0) return false;
        return cur <= Math.floor(max / 2);
    }

    function readMonsterNumber(value, fallback) {
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string') {
            var parsed = parseInt(value.replace(/[^\d-]/g, ''), 10);
            if (Number.isFinite(parsed)) return parsed;
        }
        return fallback;
    }

    function getMonsterStats(monster) {
        var source = monster && monster.attributes && typeof monster.attributes === 'object'
            ? monster.attributes
            : {};
        var stats = {};
        ['might', 'agility', 'reason', 'intuition', 'presence'].forEach(function (key) {
            stats[key] = readMonsterNumber(
                source[key] !== undefined ? source[key] : monster && monster[key],
                0
            );
        });
        return stats;
    }

    function getMonsterTraits(monster, placement) {
        var defenses = monster && monster.defenses && typeof monster.defenses === 'object'
            ? monster.defenses
            : {};
        return {
            size: (monster && (monster.size || monster.token_size || monster.tokenSize)) ||
                (placement && (placement.size || placement.sizeOverride)) ||
                '',
            stability: readMonsterNumber(
                monster && monster.stability !== undefined ? monster.stability : defenses.stability,
                ''
            )
        };
    }

    function getMonsterAttributeBonus(stats, attribute) {
        var key = String(attribute || '').trim().toLowerCase();
        var lookup = {
            m: 'might',
            might: 'might',
            a: 'agility',
            agility: 'agility',
            r: 'reason',
            reason: 'reason',
            i: 'intuition',
            intuition: 'intuition',
            p: 'presence',
            presence: 'presence'
        };
        return readMonsterNumber(stats[lookup[key] || key], 0);
    }

    function getStrongestMonsterAttribute(stats) {
        var entries = [
            { attribute: 'Might', key: 'might' },
            { attribute: 'Agility', key: 'agility' },
            { attribute: 'Reason', key: 'reason' },
            { attribute: 'Intuition', key: 'intuition' },
            { attribute: 'Presence', key: 'presence' }
        ];
        return entries.reduce(function (best, entry) {
            var bonus = readMonsterNumber(stats[entry.key], 0);
            return bonus > best.bonus ? { attribute: entry.attribute, bonus: bonus } : best;
        }, { attribute: 'Might', bonus: readMonsterNumber(stats.might, 0) });
    }

    // A minion whose squad has a living captain gains its "With Captain" line. The numbers the
    // app can apply (strike damage, distance) arrive from the board as a feature, the same
    // way a hero's kit bonus does. Speed is handled by the movement counter.
    function captainBonusFor(placement) {
        var board = getBoardCallbacks();
        if (!placement || !placement.id || typeof board.getCaptainBonus !== 'function') return null;
        try { return board.getCaptainBonus(placement.id) || null; } catch (e) { return null; }
    }

    function buildMonsterContext(monster, ability, category, placement) {
        var board = getBoardCallbacks();
        var stats = getMonsterStats(monster || {});
        var traits = getMonsterTraits(monster || {}, placement || null);
        var actionId = (placement && placement.id ? placement.id : 'monster') +
            ':' + category + ':' + (ability.name || 'ability');

        // Runner reads action.actionLabel to decide whether firing consumes the
        // one triggered action per round. Only real (non-free) triggered actions
        // get the consuming label; every other category stays unlabeled.
        var isFreeTriggered = String(ability.resource_cost || '').toLowerCase().indexOf('free') !== -1;
        var actionLabel = category === TRIGGERED_CATEGORY
            ? (isFreeTriggered ? 'Free Triggered Action' : 'Triggered Action')
            : '';

        var action = {
            id: actionId,
            universalId: ability.universal ? ability.id : undefined,
            name: ability.name || 'Ability',
            automation: ability.automation || null,
            keywords: typeof ability.keywords === 'string'
                ? ability.keywords.split(/[,;]+/).map(function (s) { return s.trim(); }).filter(Boolean)
                : [],
            description: ability.effect || '',
            range: ability.range || '',
            cost: ability.resource_cost || '',
            actionKind: ({ action: 'main', triggered_action: 'triggered', villain_action: 'villain' })[category] || category || '',
            actionLabel: actionLabel
        };

        var hero = {
            name: monster && monster.name ? monster.name : 'Monster',
            hp: placement ? placement.hp : null,
            maxHp: placement ? placement.maxHp : null,
            stamina: placement ? placement.hp : null,
            maxStamina: placement ? placement.maxHp : null,
            stats: stats,
            vitals: traits
        };

        // Monster-flavored spendResource: rejects PC-only resources with chat note.
        function spendResource(spec, context) {
            // The runner passes the ability itself for its initial cost. Malice
            // is already reserved by start(); only explicit spend effects belong here.
            if (context?.abilityCost || spec === action) return { skipped: true, reason: 'handled-ability-cost' };
            var resource = spec && spec.resource ? String(spec.resource).toLowerCase() : '';
            if (resource === 'heroic' || resource === 'recovery' || resource === 'recoveries') {
                postChat({
                    message: hero.name + ' has no ' + resource + ' resource — skipped (monsters do not use this).'
                });
                return { skipped: true, reason: 'monster' };
            }
            // Unknown resources also skip with note — monsters don't have arbitrary pools.
            postChat({
                message: hero.name + ' would spend ' + (spec && spec.amount ? spec.amount : 1) +
                    ' ' + (resource || 'resource') + ' — monster pools not tracked, skipping.'
            });
            return { skipped: true, reason: 'monster' };
        }

        return {
            action: action,
            hero: hero,
            automation: ability.automation || null,
            // Runner derives trigger-only behavior from actionType; the monster
            // category strings ('triggered_action', 'maneuver', ...) map cleanly.
            actionType: category || '',
            sourceToken: placement || null,
            sourcePlacement: placement || null,
            sourceTraits: traits,
            getFollowUpAbilities: function (keyword, actor) {
                var own = actor?.monster || monster;
                var alternatives = [];
                for (var group of ['action', 'maneuver', 'malice']) {
                    for (var a of own?.abilities?.[group] || []) {
                        if (!a?.automation?.cards?.length) continue;
                        var entry = buildMonsterContext(own, a, group, actor).action;
                        if (keyword && entry.keywords.concat(a.automation.keywords || []).some(k => String(k).toLowerCase() === keyword.toLowerCase())) {
                            alternatives.push({ ...entry, resource_cost: a.resource_cost, category: group });
                        }
                    }
                }
                return { flatStrike: true, alternatives: alternatives };
            },
            followUpCosts: {
                spendResource: async function (spec, request) {
                    if (!request?.abilityCost) return spendResource(spec, request);
                    var checked = await checkMalice(spec, spec.category);
                    if (!checked.proceed) return { canceled: true };
                    var paid = payMalice(monster, spec, placement, checked);
                    return { spent: paid.spent || 0, resource: 'malice' };
                },
                refundAbility: function (payload) {
                    if (payload?.resourceSpend?.spent > 0) window.MaliceTracker?.add(payload.resourceSpend.spent);
                }
            },
            getAttributeBonus: function (attribute) { return getMonsterAttributeBonus(stats, attribute); },
            getStrongestAttribute: function () { return getStrongestMonsterAttribute(stats); },
            getPotencyThreshold: function () { return 0; },
            getSkillBonus: function () { return 0; },
            isWinded: function () { return isWindedFromPlacement(placement); },
            postChat: postChat,
            spendResource: spendResource,
            payChoiceCost: async function (price) {
                if (String(price.resource).toLowerCase() !== 'malice') return null;
                var variant = { name: price.abilityName || ability.name, resource_cost: price.amount + ' Malice' };
                var checked = await checkMalice(variant, MALICE_CATEGORY);
                if (!checked.proceed) return { approved: false };
                if (checked.skippedSpend) return null;
                var paid = payMalice(monster, variant, placement, checked);
                return { approved: true, spent: paid.spent || 0, resource: 'malice', choiceCost: true };
            },
            // VTT board callbacks (provided by board-interactions.js, Phase 9).
            // We pass them through 1:1 so the runner sees the same surface PCs
            // see. If a callback is missing the runner will fall back to its
            // own internal no-op / chat-reminder paths.
            selectTarget: board.selectTarget,
            selectAreaTarget: board.selectAreaTarget,
            chooseDamageType: board.chooseDamageType,
            applyDamage: board.applyDamage,
            applyCondition: board.applyCondition,
            checkPotency: board.checkPotency,
            reducePotency: board.reducePotency,
            forceMove: board.forceMove,
            amendForcedMove: board.amendForcedMove,
            askTokenOwner: board.askTokenOwner,
            recordAbilityUse: board.recordAbilityUse,
            applyHeal: board.applyHeal,
            applyTemporaryStamina: board.applyTemporaryStamina,
            cancelTargetSelection: board.cancelTargetSelection,
            cancelAreaSelection: board.cancelAreaSelection,
            registerTrigger: board.registerTrigger,
            applyTeleport: board.applyTeleport,
            applySwap: board.applySwap,
            runFreeStrike: board.runFreeStrike,
            getRecoveryValueForTarget: board.getRecoveryValueForTarget,
            spendRecoveryForTarget: board.spendRecoveryForTarget,
            registerPersistentZone: board.registerPersistentZone,
            getPlacedArea: board.getPlacedArea,
            movePlacedArea: board.movePlacedArea,
            applyMark: board.applyMark,
            endMark: board.endMark,
            checkMark: board.checkMark,
            getMarkedTarget: board.getMarkedTarget,
            fireTriggerEvent: board.fireTriggerEvent,
            checkScopedFlag: board.checkScopedFlag,
            setScopedFlag: board.setScopedFlag,
            clearScopedFlag: board.clearScopedFlag,
            setAura: board.setAura,
            showFloatingText: board.showFloatingText,
            startTurn: board.startTurn,
            consumeTriggeredAction: board.consumeTriggeredAction,
            refundTriggeredAction: board.refundTriggeredAction,
            requestTest: board.requestTest,
            completeRequestedTests: board.completeRequestedTests,
            getPowerRollSuggestions: board.getPowerRollSuggestions,
            consumeRollRiders: board.consumeRollRiders,
            getPlacementById: board.getPlacementById,
            removeCondition: board.removeCondition,
            getActiveScenePlacements: board.getActiveScenePlacements,
            gainMalice: board.gainMalice,
            getCounter: board.getCounter,
            isHeroPlacement: board.isHeroPlacement,
            getTargetFacts: board.getTargetFacts,
            eligibleTurns: board.eligibleTurns,
            getAbility: board.getAbility,
            landToken: board.landToken,
            breakTerrain: board.breakTerrain,
            raiseTerrain: board.raiseTerrain,
            getSpeed: board.getSpeed,
            requestHeroMove: board.requestHeroMove,
            changeCounter: board.changeCounter,
            // A monster's ability can give heroes surges (retainers, "an ally gains 2 surges").
            applySurgeGain: board.applySurgeGain,
            getDistanceBetween: board.getDistanceBetween,
            getZoneTags: board.getZoneTags
        };
    }

    function confirmGmChoice(message, options) {
        if (window.UIKit && typeof window.UIKit.confirm === 'function') {
            return window.UIKit.confirm(Object.assign({ message: message }, options || {}));
        }
        return Promise.resolve(window.confirm(message));
    }

    function confirmTriggeredFire(ability) {
        var name = (ability && ability.name) || 'this triggered action';
        return confirmGmChoice("Fire triggered action '" + name + "' now?", {
            title: 'Triggered Action',
            confirmText: 'Fire'
        });
    }

    async function checkMalice(ability, category) {
        var cost = parseMaliceCost(ability.resource_cost, category);
        if (cost <= 0) {
            return { proceed: true, cost: 0 };
        }
        var tracker = window.MaliceTracker;
        if (!tracker || typeof tracker.get !== 'function' || typeof tracker.spend !== 'function') {
            console.warn('[MonsterAbilityRunner] MaliceTracker not available; skipping spend.');
            return { proceed: true, cost: cost, skippedSpend: true };
        }
        var current = tracker.get();
        if (current < cost) {
            var ok = await confirmGmChoice(
                'Not enough malice (current ' + current + ', need ' + cost + '). Spend anyway?',
                { title: 'Malice', confirmText: 'Spend anyway', danger: true }
            );
            if (!ok) return { proceed: false, cost: cost };
        }
        return { proceed: true, cost: cost };
    }

    function payMalice(monster, ability, placement, checked) {
        if (!checked.cost || checked.skippedSpend) return checked;
        var tracker = window.MaliceTracker;
        var current = tracker.get();
        var cost = checked.cost;
        // Said with the ability it pays for: the Null's Discipline comes from the Director using an ability that costs Malice.
        var debit = tracker.spend(cost, { sourceId: (placement && placement.id) || '', abilityName: ability.name || '' });
        // Spending below zero is explicitly allowed by the GM, but a later
        // cancellation must restore only the amount that was actually debited.
        var spent = debit && Number.isFinite(Number(debit.spent))
            ? Math.max(0, Math.min(cost, Number(debit.spent)))
            : Math.max(0, Math.min(cost, current - tracker.get()));
        postChat({
            message: (monster && monster.name ? monster.name : 'Monster') +
                ' spends ' + cost + ' malice → ' + (ability.name || 'ability')
        });
        return { proceed: true, cost: cost, spent: spent };
    }

    async function start(monster, ability, category, placement, options) {
        if (!canRun(ability)) {
            console.warn('[MonsterAbilityRunner] ability has no automation; aborting.');
            return { aborted: true, reason: 'no-automation' };
        }
        if (!window.AbilityAutomationRunner || typeof window.AbilityAutomationRunner.open !== 'function') {
            console.warn('[MonsterAbilityRunner] AbilityAutomationRunner not loaded.');
            return { aborted: true, reason: 'runner-missing' };
        }

        if (category === TRIGGERED_CATEGORY && !(options && options.skipTriggeredConfirm)) {
            if (!(await confirmTriggeredFire(ability))) {
                return { aborted: true, reason: 'triggered-cancelled' };
            }
        }

        var windedPrice = ability.automation?.windedMalice;
        var priced = Number.isInteger(windedPrice) && windedPrice > 0 && isWindedFromPlacement(placement)
            ? Object.assign({}, ability, { resource_cost: windedPrice + ' Malice' }) : ability;
        var checked = category === VILLAIN_CATEGORY ? { proceed: true, cost: 0 } : await checkMalice(priced, category);
        if (!checked.proceed) return { aborted: true, reason: 'malice-cancelled' };

        // A GM who cancels the confirmation leaves the offer intact. Only the winning tab can pay.
        if (options && options.claimReady) {
            var taken = await options.claimReady();
            if (!taken) return { aborted: true, reason: 'trigger-unavailable' };
            options = Object.assign({}, options, {
                suggestedTargetId: taken.sourceId || options.suggestedTargetId,
                triggerPayload: taken.snapshot?.payload || taken.snapshot
            });
            delete options.claimReady;
        }
        var run = function () { return launch(monster, ability, category, placement, options, checked); };
        return window.vttUndo?.group ? window.vttUndo.group(ability.name, run, options?.triggerPayload) : run();
    }

    async function launch(monster, ability, category, placement, options, checked) {
        var maliceResult = payMalice(monster, ability, placement, checked);
        var context = buildMonsterContext(monster, ability, category, placement);
        var captainBonus = captainBonusFor(placement);
        var feature = captainBonus && captainBonus.feature ? captainBonus.feature : null;
        if (feature) context.features = [feature];
        // Whatever the app cannot apply by itself (extra Stamina, a new ability) is said out loud.
        if (captainBonus && Array.isArray(captainBonus.byHand) && captainBonus.byHand.length) {
            postChat({
                message: (monster && monster.name ? monster.name : 'Minion') + ' - With Captain (' + captainBonus.captainName + '), apply by hand: ' +
                    captainBonus.byHand.join('; ')
            });
        }
        context.resourceReservation = {
            maliceSpent: maliceResult.spent || 0
        };
        context.refundAbility = async function (payload) {
            if (payload?.resourceSpend?.choiceCost && payload.resourceSpend.spent > 0) {
                window.MaliceTracker?.add(payload.resourceSpend.spent);
                payload.resourceSpend.spent = 0;
            }
            if (maliceResult.spent > 0 && window.MaliceTracker) {
                window.MaliceTracker.add(maliceResult.spent);
                postChat({
                    message: (ability.name || 'Ability') + ' was not used: ' + maliceResult.spent + ' malice returned.'
                });
                // Returned once; a second refund for the same use must not add it again.
                maliceResult.spent = 0;
            }
            if (payload && payload.triggeredActionSpend && payload.triggeredActionSpend.consumed && context.refundTriggeredAction) {
                await context.refundTriggeredAction({ placementId: payload.sourcePlacementId });
            }
            return { refunded: true };
        };
        if (options && typeof options === 'object') {
            for (var key in options) {
                if (Object.prototype.hasOwnProperty.call(options, key)) {
                    context[key] = options[key];
                }
            }
        }

        // Firing a triggered action without a captured trigger payload is a
        // manual resolution (the GM confirmed the trigger happened). Without
        // this flag the runner treats structured trigger blocks as arm-only:
        // it re-registers the listener and executes nothing — the "triggered
        // actions don't do anything" bug. Ready-trigger resolution from the
        // tray passes triggerPayload, which takes the resolving path anyway.
        if (category === TRIGGERED_CATEGORY && !context.triggerPayload) {
            context.manualTriggerResolution = true;
        }

        try {
            return await window.AbilityAutomationRunner.open(context);
        } catch (err) {
            console.error('[MonsterAbilityRunner] runner threw', err);
            return { aborted: true, reason: 'runner-error', error: err };
        }
    }

    window.MonsterAbilityRunner = {
        canRun: canRun,
        start: start,
        // Test surface — handy from the console.
        _parseMaliceCost: parseMaliceCost,
        _buildContext: buildMonsterContext,
        _isWinded: isWindedFromPlacement
    };
})();
