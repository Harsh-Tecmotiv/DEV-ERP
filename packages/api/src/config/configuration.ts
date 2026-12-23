export function validateConfig(config: Record<string, unknown>) {
  const errors: string[] = [];

  if (!config.DATABASE_URL) {
    errors.push("DATABASE_URL is required");
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed: ${errors.join(", ")}`);
  }

  return config;
}
