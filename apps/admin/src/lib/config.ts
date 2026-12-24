/** Settings that differ per deployment, served by nginx. */
export const config = { ckeditor_license_key: "GPL", site_url: "" };

export async function loadConfig(): Promise<void> {
  try {
    const response = await fetch("/app-config.json");
    if (response.ok) Object.assign(config, await response.json());
  } catch {
    // The defaults keep the panel usable.
  }
}
