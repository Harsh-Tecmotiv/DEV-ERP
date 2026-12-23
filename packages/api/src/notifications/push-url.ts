export function isPublicHttpsUrl(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    return (
      protocol === "https:" &&
      hostname.includes(".") &&
      !/^[\d.]+$/.test(hostname) &&
      !hostname.startsWith("[") &&
      !/\.(local|internal|localhost)$/.test(hostname)
    );
  } catch {
    return false;
  }
}
