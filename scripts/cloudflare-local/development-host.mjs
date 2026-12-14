#!/usr/bin/env node

const host = process.env.MEDIAS_DEV_HOST?.trim() || "127.0.0.1";
if (
  host !== "127.0.0.1" &&
  host !== "localhost" &&
  !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(host)
) {
  throw new Error("MEDIAS_DEV_HOST must be a hostname, not a URL");
}
process.stdout.write(host);
