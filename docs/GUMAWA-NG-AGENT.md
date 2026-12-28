# Gumawa ng sarili mong agent

## Madaling paraan

Sa Claude Code, sa loob ng folder na ito:
```
/new-agent
```
Sabihin kung ano ang gusto mo, halimbawa: *"Gusto ko ng agent na si Luna, siya ang gagawa ng SEO blog para sa website ko."*
Siya na ang gagawa ng file at desk. Lalabas siya sa office sa loob ng ilang segundo.

## Manual na paraan

**1. Gawin ang agent:**
```
node office.js add-agent luna --name "Luna" --role "SEO writer" --dept creative --skin hazel
```

| Option | Puwedeng ilagay |
|---|---|
| `--role` (kailangan) | maikling trabaho, hal. "SEO writer" |
| `--name` | pangalan na lalabas sa office |
| `--dept` | `strategy`, `creative`, `social`, `data`, `lobby` (4 na desk bawat department; ang sobra ay sa lobby) |
| `--skin` | itsura. Libre pa: `bboy`, `meka`, `hazel`, `timo` |
| `--color` | hex, hal. `"#0369A1"` |
| `--emoji` | hal. `"🔎"` |

**2. Buksan ang `.claude/agents/luna.md`** at palitan ang lahat ng `PUNAN`:

```markdown
---
name: luna
description: "Luna, ang SEO writer. Gamitin para sa blog posts at website articles, o kapag tinawag si Luna."
model: sonnet
---
Ikaw si **Luna**, ang SEO writer ng AI team.

## Gawin
I-save sa `work/06-other/YYYY-MM-DD_<brand>_<title>.md` (format sa `CLAUDE.md`, `bot: luna`, `status: for-review`).
- 800 hanggang 1,200 words, may title, 4 hanggang 6 na heading at isang CTA sa dulo

## Rules
- Isang keyword bawat article, natural ang gamit
- Huwag mag-imbento ng facts, presyo o numero.
- Huwag mag-post, mag-message, magbayad o mag-approve. Sundin ang Hard rules sa `CLAUDE.md`.
```

**3. Subukan:** sa Claude Code, *"Luna, gawan mo ako ng blog tungkol sa..."*. Kung hindi siya makilala, magbukas ng bagong session.

## Tips

- **`description` ang pinakamahalaga.** Doon nakabase kung kailan siya tatawagin. Isulat kung para saan siya at ang pangalan niya.
- **Isang trabaho bawat agent.** Mas magaling ang espesyalista.
- **Sabihin ang eksaktong output**: ilang piraso, anong format, gaano kahaba.
- **Isulat ang bawal.** Panatilihin ang huling dalawang rule ng template.

## Baguhin o tanggalin

- **Pangalan, kulay o department:** sa `office.config.json`, sa ilalim ng `bots`.
- **Trabaho at rules:** sa `.claude/agents/<id>.md`.
- **I-off:** `node office.js remove-agent luna`. Puwede pa siyang ibalik mula sa `.claude/agents-off/`.
