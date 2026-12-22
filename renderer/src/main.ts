import { createApp, watch } from "vue";
import App from "./web/App.vue";
import * as I18n from "./web/i18n";
import * as Data from "./assets/data";
import { initConfig, AppConfig } from "./web/Config";
import { Host } from "./web/background/IPC";
(async function () {
  await initConfig();
  const appLanguage = () => AppConfig().appLanguage ?? AppConfig().language;
  const i18nPlugin = await I18n.init(appLanguage());
  await Data.init(AppConfig().language);
  await Host.init();

  watch(
    () => AppConfig().language,
    (language) => Data.loadForLang(language),
  );
  watch(appLanguage, (language) => I18n.loadLang(language));

  const app = createApp(App);
  app.use(i18nPlugin);
  app.mount("#app");
  if (import.meta.env.DEV) {
    app.config.performance = true;
    console.error("DEV MODE");
  }
})();
