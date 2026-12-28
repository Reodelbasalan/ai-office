# AI Office 🏢

Sarili mong AI team na nakikita mo sa 3D office. Uutusan mo sila sa **Claude Code**, gagawa sila ng plan, script, edit at report,
tapos ikaw ang mag-a-approve sa dashboard. Nasa computer mo lahat ng files.

![AI Office](docs/office.jpg)

## Panoorin muna (mga 4 na minuto)

https://github.com/user-attachments/assets/b4bb3031-c8dc-419f-87de-252d57547d45

Mula install hanggang approve, kasama ang edit ni Kath. May captions at Taglish na voice over (AI ang boses).
Ayaw mag-play? [Panoorin sa Google Drive](https://drive.google.com/file/d/1S0Iz-i9-NKWPf0igwxpbORkuofm8TAzG/view).

## Ang basic team

| Bot | Trabaho | Subukan mong sabihin |
|---|---|---|
| 🗂️ **Ria** | Manager at executive assistant | "Ria, ano ang kailangan kong i-approve?" |
| 📅 **Zhenj** | Content planner | "Zhenj, gawan mo ako ng content plan this week" |
| 🎯 **Dell** | Creative strategist: angles, hooks, briefs | "Dell, 3 ad angles para sa produkto ko" |
| ✍️ **Bojo** | Copywriter: scripts, captions, ad copy | "Bojo, 5 captions para sa promo ko" |
| 🎬 **Kath** | AI video editor | "Kath, i-edit mo ang video sa inbox/raw-videos" |
| 📱 **Mina** | Poster: inaayos at pino-post ang approved | "Mina, ihanda mo ang mga approved" |
| 📊 **Chibu** | Ads at data report | "Chibu, kumusta ang ads ko?" |
| 💰 **Kevin** | Finance report | "Kevin, magkano ang kita ko this month?" |

Kulang? [Gumawa ng sarili mong agent](docs/GUMAWA-NG-AGENT.md). Magkakaroon din siya ng desk sa office.

## Kailangan mo

1. **Claude account na may Claude Code** (Pro, Max, Team o Enterprise, o Anthropic Console). Hindi kasama ang Claude Code sa free plan.
2. **Claude Code**: [paano i-install](https://code.claude.com/docs/en/setup)
3. **Node.js 18 pataas**: sa [nodejs.org/en/download](https://nodejs.org/en/download), piliin ang **Windows Installer (.msi)** o ang para sa Mac
4. Para kay Kath lang: **FFmpeg** (libre). Tutulungan ka niyang i-install.

## Simulan

**1. I-download.** Sa GitHub page na ito: **Code → Download ZIP**. Ilipat ang ZIP sa Documents, right-click → **Extract All**.
Buksan ang folder kung saan nakikita mo ang `start.bat`. Iyon ang folder na gagamitin sa lahat ng susunod na hakbang.

**2. Buksan ang dashboard.**
- **Windows:** i-double click ang `start.bat`. Kung may babala ang Windows, i-click ang **More info → Run anyway**. Gawin lang ito kung sa GitHub page na ito mo kinuha ang file.
- **Mac o Linux:** buksan ang Terminal sa folder, tapos i-type ang `sh start.command`.

Lalabas ang office sa browser mo. Huwag isara ang maliit na window habang ginagamit ito.

**3. Buksan ang Claude Code sa parehong folder.**
- **Claude desktop app** ([i-download](https://claude.com/download)): Code tab → **Local** → piliin ang folder na ito.
- **Terminal:** pumunta sa folder, tapos i-type ang `claude`.

Kapag nagtanong kung pinagkakatiwalaan mo ang folder, basahin muna at piliin ang trust. Kailangan ito para gumalaw ang status ng bots.

**4. I-setup ang brand mo.** I-type sa Claude Code:
```
/setup-office
```
Itatanong niya ang pangalan mo, produkto, customer at boses ng brand. Dito nakasalalay kung gaano kaganda ang gawa ng bots.

**5. Mag-utos.** Halimbawa: `Bojo, gawan mo ako ng 3 captions para sa promo ko`

## Araw-araw na gamit

1. **Mag-utos** sa Claude Code. Tawagin ang bot sa pangalan, o sabihin lang ang gusto mo at si Ria ang magpapasa.
2. **Mag-review** sa dashboard, sa **Review** tab: Approve, Revise (may note) o Reject.
3. **Sabihin ang "check dashboard"** sa Claude Code. Babasahin niya ang notes mo at ipapaayos ang mga ni-revise.
4. **Mag-post.** Sabihin kay Mina na ihanda ang approved. Magpo-post lang siya kapag nag-"go" ka sa chat.

> Hindi automatic na gumagalaw ang bots kapag nag-click ka sa dashboard. Kailangan mong sabihin ang "check dashboard" sa Claude Code.

### Saan ilalagay ang files mo
| Folder | Laman |
|---|---|
| `inbox/raw-videos/` | mga video na ipapa-edit kay Kath |
| `inbox/ads-data/` | export (CSV o Excel) mula sa Ads Manager, para kay Chibu |
| `inbox/finance/` | sheet ng benta at gastos, para kay Kevin |
| `playbook/brands/` | impormasyon ng brand mo |
| `work/` | lahat ng gawa ng bots |

### Paano ang posting
- **May Claude in Chrome ka:** kaya ni Mina na mag-post o mag-schedule sa Meta Business Suite o TikTok Studio na naka-login ka na.
- **Wala:** ibibigay niya ang caption, media at oras para ikaw ang mag-post.

Hindi siya nagla-login, nagbo-boost, nagme-message o gumagastos.

## Privacy at safety

- Sa computer mo lang bukas ang dashboard. Walang account at walang tracking.
- Ang binabasa ng bots ay dumadaan sa Claude, gaya ng kahit anong gamit mo sa Claude Code.
- Hindi sumasama sa Git ang `work/`, `inbox/`, brand files at settings mo. Ang ginawa mong agents sa `.claude/agents/` ay **sumasama** kapag nag-push ka.
- Kapag nabago ang text pagkatapos mong i-approve, babalik ito sa review.
- Huwag maglagay ng password, OTP o card number sa mga file.
- AI ang mga ito at puwedeng magkamali. Basahin muna bago i-approve, lalo na ang presyo, claims at numero.

## Kapag may problema

I-type muna ito sa Terminal sa loob ng folder:
```
node office.js doctor
```

| Problema | Gawin |
|---|---|
| "Kailangan muna ng Node.js" | I-install ang LTS mula sa nodejs.org, tapos buksan ulit ang `start.bat` |
| "Offline" ang dashboard | Naisara ang window ng office. Buksan ulit ang `start.bat` |
| Hindi kilala ang bot | Dapat nasa folder na ito ang Claude Code. Magbukas ng bagong session |
| Hindi gumagalaw ang status ng bots | I-trust ang folder sa Claude Code, tapos magbukas ng bagong session. Gagana pa rin ang Review kahit wala ito |
| Walang lumalabas sa Review | Dapat naka-save ang gawa sa `work/<folder>/` bilang `.md` file |
| May gumagamit na ng port | Kusa itong lilipat. O kaya: `node office.js --port 5000` |
| Mabagal ang 3D | Gamitin ang Review tab, o isara ang ibang tabs |

## Mag-update

I-download ang bagong ZIP sa **bagong folder**, tapos kopyahin mula sa luma: `work`, `inbox`, `data`, `playbook/brands`, `office.config.json`,
at ang mga ginawa mong file sa `.claude/agents`.

## Para sa developers

Walang npm packages. `node office.js help` para sa commands, `node test/run.js` para sa tests.
Kasama ang [three.js](https://threejs.org) r128 (MIT, tingnan ang `app/vendor/LICENSE-three.txt`). AI-generated ang mga larawan ng pets.
