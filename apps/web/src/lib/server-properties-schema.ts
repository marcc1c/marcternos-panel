export type PropertyFieldType = "boolean" | "number" | "text" | "select"

export interface PropertyFieldOption {
  value: string
  labelKey: string
}

export interface PropertyFieldDef {
  key: string
  type: PropertyFieldType
  labelKey: string
  hintKey?: string
  infoKey: string
  min?: number
  max?: number
  options?: PropertyFieldOption[]
}

export interface PropertySectionDef {
  id: string
  titleKey: string
  fields: PropertyFieldDef[]
}

/** Typed server.properties sections (Marcternos v1 spirit). Raw editor covers the rest. */
export const PROPERTY_SECTIONS: PropertySectionDef[] = [
  {
    id: "gameplay",
    titleKey: "properties.sectionGameplay",
    fields: [
      {
        key: "max-players",
        type: "number",
        labelKey: "properties.maxPlayers",
        infoKey: "properties.infoMaxPlayers",
        min: 1,
        max: 1000
      },
      {
        key: "view-distance",
        type: "number",
        labelKey: "properties.viewDistance",
        infoKey: "properties.infoViewDistance",
        min: 2,
        max: 32
      },
      {
        key: "simulation-distance",
        type: "number",
        labelKey: "properties.simulationDistance",
        infoKey: "properties.infoSimulationDistance",
        min: 2,
        max: 32
      },
      {
        key: "difficulty",
        type: "select",
        labelKey: "properties.difficulty",
        infoKey: "properties.infoDifficulty",
        options: [
          { value: "peaceful", labelKey: "properties.difficultyPeaceful" },
          { value: "easy", labelKey: "properties.difficultyEasy" },
          { value: "normal", labelKey: "properties.difficultyNormal" },
          { value: "hard", labelKey: "properties.difficultyHard" }
        ]
      },
      {
        key: "pvp",
        type: "boolean",
        labelKey: "properties.pvp",
        infoKey: "properties.infoPvp"
      },
      {
        key: "gamemode",
        type: "select",
        labelKey: "properties.gamemode",
        infoKey: "properties.infoGamemode",
        options: [
          { value: "survival", labelKey: "properties.gamemodeSurvival" },
          { value: "creative", labelKey: "properties.gamemodeCreative" },
          { value: "adventure", labelKey: "properties.gamemodeAdventure" },
          { value: "spectator", labelKey: "properties.gamemodeSpectator" }
        ]
      },
      {
        key: "force-gamemode",
        type: "boolean",
        labelKey: "properties.forceGamemode",
        infoKey: "properties.infoForceGamemode"
      },
      {
        key: "hardcore",
        type: "boolean",
        labelKey: "properties.hardcore",
        infoKey: "properties.infoHardcore"
      }
    ]
  },
  {
    id: "world",
    titleKey: "properties.sectionWorld",
    fields: [
      {
        key: "level-name",
        type: "text",
        labelKey: "properties.levelName",
        infoKey: "properties.infoLevelName"
      },
      {
        key: "level-seed",
        type: "text",
        labelKey: "properties.levelSeed",
        hintKey: "properties.levelSeedHint",
        infoKey: "properties.infoLevelSeed"
      },
      {
        key: "level-type",
        type: "select",
        labelKey: "properties.levelType",
        infoKey: "properties.infoLevelType",
        options: [
          { value: "default", labelKey: "properties.levelTypeDefault" },
          { value: "flat", labelKey: "properties.levelTypeFlat" },
          {
            value: "large_biomes",
            labelKey: "properties.levelTypeLargeBiomes"
          },
          { value: "amplified", labelKey: "properties.levelTypeAmplified" }
        ]
      },
      {
        key: "generate-structures",
        type: "boolean",
        labelKey: "properties.generateStructures",
        infoKey: "properties.infoGenerateStructures"
      },
      {
        key: "max-world-size",
        type: "number",
        labelKey: "properties.maxWorldSize",
        infoKey: "properties.infoMaxWorldSize",
        min: 1
      },
      {
        key: "spawn-protection",
        type: "number",
        labelKey: "properties.spawnProtection",
        infoKey: "properties.infoSpawnProtection",
        min: 0
      },
      {
        key: "spawn-monsters",
        type: "boolean",
        labelKey: "properties.spawnMonsters",
        infoKey: "properties.infoSpawnMonsters"
      },
      {
        key: "spawn-npcs",
        type: "boolean",
        labelKey: "properties.spawnNpcs",
        infoKey: "properties.infoSpawnNpcs"
      },
      {
        key: "spawn-animals",
        type: "boolean",
        labelKey: "properties.spawnAnimals",
        infoKey: "properties.infoSpawnAnimals"
      },
      {
        key: "allow-nether",
        type: "boolean",
        labelKey: "properties.allowNether",
        infoKey: "properties.infoAllowNether"
      }
    ]
  },
  {
    id: "network",
    titleKey: "properties.sectionNetwork",
    fields: [
      {
        key: "motd",
        type: "text",
        labelKey: "properties.motd",
        infoKey: "properties.infoMotd"
      },
      {
        key: "server-port",
        type: "number",
        labelKey: "properties.serverPort",
        hintKey: "properties.serverPortHint",
        infoKey: "properties.infoServerPort",
        min: 1,
        max: 65535
      },
      // Minecraft key is white-list (hyphen). Never write alias "whitelist".
      {
        key: "white-list",
        type: "boolean",
        labelKey: "properties.whitelist",
        hintKey: "properties.whitelistHint",
        infoKey: "properties.infoWhitelist"
      },
      {
        key: "enforce-whitelist",
        type: "boolean",
        labelKey: "properties.enforceWhitelist",
        hintKey: "properties.enforceWhitelistHint",
        infoKey: "properties.infoEnforceWhitelist"
      },
      {
        key: "online-mode",
        type: "boolean",
        labelKey: "properties.onlineMode",
        infoKey: "properties.infoOnlineMode"
      },
      {
        key: "enforce-secure-profile",
        type: "boolean",
        labelKey: "properties.enforceSecureProfile",
        infoKey: "properties.infoEnforceSecureProfile"
      },
      {
        key: "enable-command-block",
        type: "boolean",
        labelKey: "properties.enableCommandBlock",
        infoKey: "properties.infoEnableCommandBlock"
      },
      {
        key: "allow-flight",
        type: "boolean",
        labelKey: "properties.allowFlight",
        infoKey: "properties.infoAllowFlight"
      },
      {
        key: "max-tick-time",
        type: "number",
        labelKey: "properties.maxTickTime",
        infoKey: "properties.infoMaxTickTime"
      }
    ]
  }
]

export const TYPED_PROPERTY_KEYS = new Set(
  PROPERTY_SECTIONS.flatMap((section) => section.fields.map((field) => field.key))
)

export function serializePropertiesText(
  properties: Record<string, string>
): string {
  return Object.entries(properties)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n")
}

export function parsePropertiesText(text: string): Record<string, string> {
  const next: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) {
      continue
    }
    const eq = trimmed.indexOf("=")
    if (eq === -1) {
      continue
    }
    next[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1)
  }
  return next
}
