---
title: Download
---

Download the Windows installer from [Releases](https://github.com/Sup-Film/Exiled-Exchange-2/releases). It needs Windows 10 or later and updates itself. This is the only official download for this fork.

*The app is unsigned, which means you'll have to bypass security
warnings on Windows to open it.{:.text-sm}


---

### Requirements

- PoE display mode
  - ✔ Windowed Fullscreen, Windowed
  - ❌ Fullscreen
- PoE language
  - ✔ English, Russian, Portuguese, French, German, Spanish, Korean, Traditional Chinese, Japanese, Thai
  - ❌ Simplified Chinese, Turkish

No Administrator rights required, but\
⚠ **If you run PoE client as Admin, OS security boundaries take effect.
In order for Exiled Exchange 2 Plus to have access to the PoE window, it must be started with Administrator rights.**

❌ **Not compatible with "GeForce Now" or any other cloud gaming service that do not forward clipboard data.**

---

### Moving from POE1/Awakened PoE Trade

**IMPORTANT:** If you are following this, all steps are required. Most problems occur with not doing step 7.

1. Download latest release from above
2. Run installer
3. Run Exiled Exchange 2 Plus
4. Launch PoE2 to generate correct files
5. Quit PoE2 and EE2 after seeing the banner popup that EE2 loaded
6. Copy `apt-data` from `%APPDATA%\awakened-poe-trade` to `%APPDATA%\exiled-exchange-2` to copy your previous settings
  - Resulting directory structure should look like this:
  - `%APPDATA%\exiled-exchange-2\apt-data\`
    - `config.json`
7. **IMPORTANT:** Edit `config.json` and change the value of "windowTitle": "Path of Exile" to instead be "Path of Exile 2", otherwise it will open only for poe1
8. Start Exiled Exchange 2 Plus and PoE2
