import { execFile } from "node:child_process";
import { promisify } from "node:util";

import pg from "pg";

const docker = promisify(execFile);

interface DockerPostgres {
  unavailable: Promise<string | undefined>;
  containers: Set<string>;
  start: (image: string) => Promise<pg.Pool>;
  stopAll: () => Promise<void>;
}

export const dockerPostgres: DockerPostgres = {
  unavailable: docker("docker", [
    "version",
    "--format",
    "{{.Server.Version}}",
  ]).then(
    () => undefined,
    (cause: unknown) => String(cause),
  ),
  containers: new Set<string>(),
  start: async (image: string): Promise<pg.Pool> => {
    const { stdout } = await docker("docker", [
      "run",
      "--detach",
      "--rm",
      "--env",
      "POSTGRES_PASSWORD=bettermemory",
      "--publish",
      "127.0.0.1::5432",
      image,
    ]);
    const container = stdout.trim();
    dockerPostgres.containers.add(container);
    const { stdout: published } = await docker("docker", [
      "port",
      container,
      "5432/tcp",
    ]);
    const port = published.trim().split(":").at(-1);
    const pool = new pg.Pool({
      connectionString: `postgres://postgres:bettermemory@127.0.0.1:${port}/postgres`,
    });
    pool.on("error", () => undefined);
    const deadline = Date.now() + 60_000;
    const ready = async (): Promise<pg.Pool> => {
      const answered = await pool.query("SELECT 1").then(
        () => true,
        () => false,
      );
      if (answered)
        return pool
          .query("CREATE EXTENSION IF NOT EXISTS pg_trgm")
          .then(() => pool);
      if (Date.now() > deadline)
        return Promise.reject(new Error(`${image} did not accept connections`));
      await new Promise((resolve) => setTimeout(resolve, 500));
      return ready();
    };
    return ready();
  },
  stopAll: async (): Promise<void> => {
    await Promise.all(
      [...dockerPostgres.containers].map((container) =>
        docker("docker", ["rm", "--force", container]),
      ),
    );
  },
};
