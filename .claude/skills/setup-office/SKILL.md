---
description: Unang setup ng AI Office. Itatanong ang pangalan, brand at produkto ng user, tapos pupunan ang brand file. Gamitin kapag bago ang user, wala pang sariling brand, o sinabing "setup".
---
Gawin ang unang setup. Maiikling tanong, isang grupo bawat mensahe. Huwag humingi ng password o API key.

1. Patakbuhin ang `node office.js doctor`. Kung may AYUSIN, tulungan muna ang user.
2. Itanong: ano ang itatawag sa kanya, pangalan ng office, at pangalan ng brand.
   Pagkatapos: `node office.js set owner "..."`, `node office.js set name "..."`, `node office.js brand <brand-slug> "Brand Name"`.
   Ang slug ay maliliit na letra at gitling lang. Tanggalin ang `"`, `$`, backtick at `\` sa mga pangalan bago ilagay sa command.
3. Itanong ang laman ng brand file nang paunti-unti: produkto at presyo, customer at problema niya, boses, bawal sabihin, pages at dalas ng post.
   Isulat ang mga sagot sa `playbook/brands/<brand-slug>/brand.md`. Ang hindi niya alam ay "wala pa". Huwag mag-imbento.
4. Ibuod sa 5 linya at itanong kung tama.
5. Sabihin kung paano buksan ang dashboard (`start.bat` sa Windows, `start.command` sa Mac) at magmungkahi ng unang utos: "Bojo, gawan mo ako ng 3 captions para sa <brand>".
