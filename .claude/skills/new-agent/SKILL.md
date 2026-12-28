---
description: Gumawa ng sariling AI agent na may sariling desk sa 3D office. Gamitin kapag gusto ng user ng bagong bot o agent, o i-type ang /new-agent.
---
Tulungan ang user na gumawa ng agent. Kung sinabi na niya ang sagot, huwag nang itanong ulit.

1. Alamin: pangalan, trabaho, ano mismo ang output, ano ang babasahin, at ano ang bawal. Kung sakop na ito ng existing na bot, sabihin muna.
2. Pumili ng id (maliliit na letra at gitling) at department: `strategy`, `creative`, `social`, `data` o `lobby`. Libreng itsura: `bboy`, `meka`, `hazel`, `timo`
   (tingnan ang `office.config.json` kung alin ang gamit na; kapag hindi nilagyan ng `--skin`, kusa itong pipili).
3. Patakbuhin (isang linya; tanggalin ang `"`, `$`, backtick at `\` sa mga sagot):
   `node office.js add-agent <id> --name "Name" --role "Role" --dept <dept> --skin <skin> --emoji "⭐"`
4. Buksan ang `.claude/agents/<id>.md` at palitan ang lahat ng PUNAN ng malinaw na trabaho, format at rules. Gawing tiyak ang `description`
   (kailan siya gagamitin), dahil doon nakabase kung kailan siya tatawagin. Panatilihin ang huling dalawang rule ng template.
5. Patakbuhin ang `node office.js doctor`. Itanong kung gusto ng user na subukan siya ngayon. Kapag oo, tawagin ang bagong agent sa maliit na trabaho
   at sabihing test lang ang nasa Review. Kapag hindi pa siya kilala ng Claude Code, sabihing magbukas ng bagong session. Huwag magpanggap na siya.
6. Sabihin sa user na lalabas ang desk sa dashboard sa loob ng ilang segundo. Kung hindi pa siya matawag, magbukas ng bagong Claude Code session.
