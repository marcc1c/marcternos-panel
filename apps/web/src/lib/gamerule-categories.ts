export interface GameruleCategoryDef {
  id: string
  titleKey: string
  accentClass: string
  rules: string[]
}

/** Category layout inspired by Marcternos v1 gamerules page. */
export const GAMERULE_CATEGORIES: GameruleCategoryDef[] = [
  {
    id: "players",
    titleKey: "gamerules.catPlayers",
    accentClass: "text-violet-400",
    rules: [
      "keepInventory",
      "doImmediateRespawn",
      "playersSleepingPercentage",
      "showDeathMessages",
      "announceAdvancements"
    ]
  },
  {
    id: "combat",
    titleKey: "gamerules.catCombat",
    accentClass: "text-red-400",
    rules: [
      "pvp",
      "naturalRegeneration",
      "forgiveDeadPlayers",
      "universalAnger",
      "doInsomnia",
      "fallDamage",
      "fireDamage",
      "drowningDamage",
      "freezeDamage"
    ]
  },
  {
    id: "world",
    titleKey: "gamerules.catWorld",
    accentClass: "text-emerald-400",
    rules: [
      "doDaylightCycle",
      "doWeatherCycle",
      "doFireTick",
      "randomTickSpeed",
      "spawnRadius",
      "maxEntityCramming",
      "maxCommandChainLength",
      "commandBlockOutput",
      "sendCommandFeedback",
      "logAdminCommands"
    ]
  },
  {
    id: "mobs",
    titleKey: "gamerules.catMobs",
    accentClass: "text-amber-400",
    rules: [
      "doMobSpawning",
      "doMobLoot",
      "mobGriefing",
      "doEntityDrops",
      "doPatrolSpawning",
      "doTraderSpawning",
      "doWardenSpawning"
    ]
  },
  {
    id: "drops",
    titleKey: "gamerules.catDrops",
    accentClass: "text-sky-400",
    rules: ["doTileDrops", "doLimitedCrafting", "projectilesCanBreakBlocks"]
  }
]

export function isBooleanGameruleValue(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === "true" || normalized === "false"
}
