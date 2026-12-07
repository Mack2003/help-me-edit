/**
 * Tracks browser object URLs created via URL.createObjectURL so every temporary
 * preview or download URL can be deterministically revoked without leaks.
 */
export class ObjectUrlRegistry {
  private readonly activeUrls = new Set<string>();

  create(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.activeUrls.add(url);
    return url;
  }

  revoke(url: string | undefined): void {
    if (!url) return;
    if (this.activeUrls.has(url)) {
      URL.revokeObjectURL(url);
      this.activeUrls.delete(url);
    }
  }

  revokeAll(): void {
    for (const url of this.activeUrls) {
      URL.revokeObjectURL(url);
    }
    this.activeUrls.clear();
  }

  get size(): number {
    return this.activeUrls.size;
  }
}
