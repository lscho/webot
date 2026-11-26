---
kind: upgrade-guide
description: "The bundle lists and profile templates move from @webot/app-boot to @webot/official-bundles."
---

# Import bundle lists from `@webot/official-bundles`

English | [中文](guide.zh.md)

## Change

`@webot/app-boot` no longer exports `PROFILE_TEMPLATES`, `ProfileTemplate`, `DEFAULT_PROFILE_BUNDLES`, `OPTIONAL_BUNDLES`, `ON_DEMAND_BUNDLES`, `OFFICIAL_ON_DEMAND_CATALOG`, or `OfficialBundleCatalogEntry`. The new published package `@webot/official-bundles` exports them with unchanged values and types. Code that imports any of these names from `@webot/app-boot` fails to compile or load. The `webot` launcher, profiles, and bundle selection behave as before.

## Migration

1. Add `@webot/official-bundles` to the `dependencies` of each package that imports one of these names.
2. Change those imports from `@webot/app-boot` to `@webot/official-bundles`, for example `import { PROFILE_TEMPLATES } from '@webot/official-bundles'`. Keep importing every other name, such as `initProfile` or `loadProfile`, from `@webot/app-boot`.
3. Run your type check or build; it succeeds when no import of a moved name from `@webot/app-boot` remains. See the [package README](../../../../packages/util/official-bundles/README.md) for each list.
