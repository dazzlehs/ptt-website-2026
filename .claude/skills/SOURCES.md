# Third-party skills

Copied as-is from upstream (MIT licensed). Claude Code loads every
`.claude/skills/<name>/SKILL.md` in this repo automatically.

| Skill | Source | Commit |
|---|---|---|
| ui-ux-pro-max | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill (`.claude/skills/ui-ux-pro-max`, tests left out) | `dfb47a4fd6861a50da10e1591ea78d74fe583e1b` |
| web-design-guidelines | https://github.com/vercel-labs/agent-skills (`skills/web-design-guidelines`) | `18e8440f8e9eebe072fe1617bf19af957e942a97` |
| astryx | https://github.com/meta/astryx (`plugins/astryx/skills/astryx`) | `be1323bb5e2c7700604a134e9f0811935cf07112` |

To update one, copy its folder again from upstream and change the commit here.

Note: astryx is a React design system. This site is plain HTML/CSS/JS, so the
skill itself says to keep the current stack unless Astryx is asked for.
