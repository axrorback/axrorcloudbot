/** Settings that differ per deployment. nginx serves them, so one image fits every environment. */
interface AppConfig {
  bot_username: string;
  attachment_max_mb: number;
}

export const config: AppConfig = {
  bot_username: import.meta.env.VITE_BOT_USERNAME ?? "",
  attachment_max_mb: 15,
};

export async function loadConfig(): Promise<void> {
  try {
    const response = await fetch("/app-config.json");
    if (response.ok) Object.assign(config, await response.json());
  } catch {
    // The defaults above still give a working site, only without the login button.
  }
}
