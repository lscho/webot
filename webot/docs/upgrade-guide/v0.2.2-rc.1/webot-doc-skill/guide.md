---
kind: upgrade-guide
description: "Creator mode replaces its four skills with one `webot-doc` skill, and the repository documentation skill becomes `webot-doc-writing`."
---

# `webot-doc` replaces the Creator mode skills

English | [中文](guide.zh.md)

## Change

Creator mode offered four skills from `@webot/agent-preset`: `cordis-plugin-development`, `editing-cordis-compositions`, `cordis-composition-reference`, and `agent-experience`. It now offers one skill, `webot-doc`. Its former content is in files that `webot-doc` reads on demand, under `skills/webot-doc/references/` and `skills/webot-doc/templates/` of that package. The old skill names no longer appear in the skill catalog, and loading one by name fails.

In a Webot source checkout, the documentation-writing skill `.agents/skills/webot-doc` is now `.agents/skills/webot-doc-writing`, named `webot-doc-writing`.

This affects Creator mode users whose prompts, saved instructions, or own skills name an old skill, and compositions or scripts that read files at the old paths.

## Migration

1. Replace each old skill name in prompts, instructions, and skills with `webot-doc`; for the source checkout documentation skill, use `webot-doc-writing`.
2. Replace file paths under `@webot/agent-preset/skills/` as follows:

   | Old path | New path |
   |---|---|
   | `cordis-plugin-development/SKILL.md` | `webot-doc/references/plugin-development.md` |
   | `cordis-plugin-development/references/<file>` | `webot-doc/references/<file>` |
   | `cordis-plugin-development/templates/<name>/` | `webot-doc/templates/<name>/` |
   | `editing-cordis-compositions/SKILL.md` | `webot-doc/references/compositions.md` |
   | `cordis-composition-reference/SKILL.md` | `webot-doc/references/composition-reference.md` |
   | `cordis-composition-reference/references/packages.md` | `webot-doc/references/packages.md` |
   | `agent-experience/SKILL.md` | `webot-doc/references/tool-design.md` |

3. A composition that sets `customSkillDirs` to the package's `skills` directory needs no change.
4. Rename or remove a skill named `webot-doc` in a project's `.webot/skills/` or `.agents/skills/`: project skills take precedence and would hide the packaged one. In a Webot source checkout, update the checkout to a revision that contains this change, which renames the repository skill.
5. Start a new Creator mode session with an installation or revision that contains this change, and confirm that the skill catalog lists `webot-doc` and none of the four skills this package shipped before.
