# ![Perfect Jewelers Orb](./renderer/public/images/jeweler.png) Exiled Exchange 2 Thai

An overlay that checks item prices in Path of Exile 2.

This is a fork of [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) by Kvan7. It adds Thai, a new price check window and a comparison with other sellers' items. It is not the official app. Report problems with this version here, not to the original project.

![Price check window comparing a seller's crossbow with yours](./docs/reference-images/PriceCompare.png)

## ภาษาไทย

แอปเช็คราคาไอเทมใน Path of Exile 2 ที่ใช้กับเกมภาษาไทยได้ และยังใช้กับเกมภาษาอื่นได้อีก 9 ภาษา

1. โหลดตัวติดตั้งจากหน้า [Releases](https://github.com/Sup-Film/Exiled-Exchange-2/releases) ที่นี่ที่เดียว
2. เปิดตัวติดตั้ง ถ้า Windows เตือนว่าไม่รู้จักผู้พัฒนา ให้กด **More info** แล้วกด **Run anyway** แอปนี้ยังไม่มีลายเซ็นดิจิทัล
3. เปิดเกมแบบ Windowed Fullscreen หรือ Windowed
4. ชี้ที่ไอเทมแล้วกด `Ctrl + D` เพื่อเช็คราคา

เลือกภาษาของเกมและภาษาของแอปแยกกันได้ในหน้าตั้งค่า

## Languages

The app reads items from the game in 10 languages: English, Thai, Russian, Portuguese, French, German, Spanish, Korean, Japanese and Traditional Chinese.

Menus are fully translated in English and Thai. The other languages are partly translated, and the new price check window shows its labels in English for them.

## What this fork adds

- Thai items, search and menus. You can also pick a menu language that differs from the game language.
- A price check window that puts the price first, with the cheapest sellers and the stats it searched below it. Listings far below the rest are marked as odd and left out of the price.
- A comparison when you hover over a seller's item. Green means their stat is better, red means yours is. A stat gets no number when the difference is not certain.
- The tier of each modifier, and how your roll compares with the best tier.
- Items, runes and base types that were missing from the data.

## Install

Download `Exiled-Exchange-2-Thai-Setup-1.0.105.exe` from [Releases](https://github.com/Sup-Film/Exiled-Exchange-2/releases). It is the only official download for this fork.

The installer is not signed, so Windows may warn you about an unknown publisher. Select **More info**, then **Run anyway**.

It installs next to the original app and does not replace it. Both apps use the same settings folder, `%APPDATA%\exiled-exchange-2`, so run one at a time. Updates come from this repository.

If you come from Awakened PoE Trade, follow [the steps to move your settings](./docs/download.md#moving-from-poe1awakened-poe-trade).

## Help

- [FAQ](./docs/faq.md)
- [Common issues](./docs/issues.md)
- [Report a bug](https://github.com/Sup-Film/Exiled-Exchange-2/issues)

To build the app yourself, see [DEVELOPING.md](./DEVELOPING.md).

## Credits

- [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2), the app this fork is based on
- [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade), the app Exiled Exchange 2 is based on
- [libuiohook](https://github.com/kwhat/libuiohook)
- [RePoE](https://github.com/brather1ng/RePoE)
- [poeprices.info](https://www.poeprices.info/)
- [poe.ninja](https://poe.ninja/)
