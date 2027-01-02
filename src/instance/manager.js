// Owner: Time And Time Studio
// Date: 2026-10-01 19:50 +0700

import fsp from 'node:fs/promises';
import {
  CorruptDataError,
  InstanceError,
  NotFoundError,
  ValidationError,
} from '../core/errors.js';
import { pathExists, readJson, removePath, writeJson } from '../core/filesystem.js';
import { generateInstanceId, createInstance } from './create.js';
import { resolveInstancePaths } from './isolation.js';
import { resolveLaunchVersion } from './launch.js';
import { resolveDefaultUserJvmArgs } from '../minecraft/launch.js';
import { validateInstanceMeta, validateInstanceName, validateInstanceId } from './validate.js';

const CONSOLE_MAX_LINES = 2000;

// A game can hang inside its own shutdown hook. Minecraft has been seen stuck
// after "Stopping!" for hours with its CPU still busy, and `handle.exited` then
// never settles: the stop request never answers, the UI button stays disabled
// for good and the process can only be removed by SIGKILL. Bound every wait and
// escalate so stop always returns. Overridable for tests.
const STOP_TERM_MS = 15_000;
const STOP_KILL_MS = 5_000;
const PLAYTIME_DRAIN_MS = 5_000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function raceWithTimeout(promise, ms) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function notFound(id) {
  return new NotFoundError(`Instance not found: ${id}`, {
    code: 'INSTANCE_NOT_FOUND',
    details: { id },
  });
}

const PATCHABLE_FIELDS = Object.freeze([
  'name',
  'java',
  'memory',
  'extraJvmArgs',
  'extraGameArgs',
  'minecraftVersion',
  'port',
  'eulaAccepted',
]);

export function createInstanceManager(options = {}) {
  const config = options.config ?? null;
  const instancesDir = options.instancesDir ?? config?.paths?.instancesDir ?? null;
  if (typeof instancesDir !== 'string' || instancesDir === '') {
    throw new ValidationError('"instancesDir" must be a non-empty path', {
      code: 'INVALID_INSTANCES_DIR',
    });
  }
  const logger = options.logger ?? null;
  const installer = options.installer ?? null;
  const launcher = options.launcher ?? null;
  const fabric = options.fabric ?? null;

  const running = new Map();
  const runningSince = new Map();
  const launchProgress = new Map();
  const consoles = new Map();
  const consoleGenerations = new Map();
  const defaultJvmArgsCache = new Map();
  let playtimeQueue = Promise.resolve();
  const stopTermMs = Number.isFinite(options.stopTermMs) ? options.stopTermMs : STOP_TERM_MS;
  const stopKillMs = Number.isFinite(options.stopKillMs) ? options.stopKillMs : STOP_KILL_MS;

  function consoleFor(id) {
    let entry = consoles.get(id);
    if (!entry) {
      entry = { lines: [], seq: 0, generation: consoleGenerations.get(id) ?? 0 };
      consoles.set(id, entry);
    }
    return entry;
  }

  function pushConsoleLine(id, text, stream = 'stdout') {
    const entry = consoleFor(id);
    entry.seq += 1;
    entry.lines.push({ seq: entry.seq, text: String(text), stream });
    if (entry.lines.length > CONSOLE_MAX_LINES) entry.lines.splice(0, entry.lines.length - CONSOLE_MAX_LINES);
  }

  function resetConsole(id) {
    const generation = (consoleGenerations.get(id) ?? 0) + 1;
    consoleGenerations.set(id, generation);
    consoles.set(id, { lines: [], seq: 0, generation });
  }

  function paths(id) {
    return resolveInstancePaths(instancesDir, id);
  }

  async function readMeta(id) {
    validateInstanceId(id);
    const { metaFile } = paths(id);
    if (!(await pathExists(metaFile))) throw notFound(id);
    let raw;
    try {
      raw = await readJson(metaFile);
    } catch (err) {
      if (err instanceof CorruptDataError) {
        throw new InstanceError(`Instance metadata is corrupt: ${id}`, {
          code: 'INSTANCE_CORRUPT',
          cause: err,
          details: { stage: 'read', id, file: metaFile },
        });
      }
      throw err;
    }
    try {
      return validateInstanceMeta(raw);
    } catch (err) {
      throw new InstanceError(`Instance metadata is invalid: ${id}`, {
        code: 'INSTANCE_INVALID',
        cause: err,
        details: { stage: 'read', id, file: metaFile },
      });
    }
  }

  async function create(createOptions) {
    const meta = await createInstance({ instancesDir, ...createOptions });
    logger?.info('instance created', { id: meta.id, name: meta.name });
    return meta;
  }

  async function get(id) {
    return readMeta(id);
  }

  async function list() {
    let entries;
    try {
      entries = await fsp.readdir(instancesDir, { withFileTypes: true });
    } catch (err) {
      if (err?.code === 'ENOENT') return [];
      throw err;
    }

    const metas = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        metas.push(await readMeta(entry.name));
      } catch (err) {
        logger?.warn('skipping invalid instance', { id: entry.name, code: err.code ?? null });
      }
    }
    metas.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    return metas;
  }

  async function rename(id, newName) {
    const meta = await readMeta(id);
    const name = validateInstanceName(newName);
    if (name === meta.name) return meta;
    const updated = validateInstanceMeta({ ...meta, name });
    await writeJson(paths(id).metaFile, updated);
    logger?.debug('instance renamed', { id, name });
    return updated;
  }

  async function update(id, patch) {
    const meta = await readMeta(id);
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new ValidationError('Instance settings patch must be an object', {
        code: 'INVALID_INSTANCE_PATCH',
        details: { received: Array.isArray(patch) ? 'array' : typeof patch },
      });
    }
    const unknown = Object.keys(patch).filter((key) => !PATCHABLE_FIELDS.includes(key));
    if (unknown.length > 0) {
      throw new ValidationError(`Field ${JSON.stringify(unknown[0])} cannot be updated`, {
        code: 'FIELD_NOT_ALLOWED',
        details: { field: unknown[0], allowed: [...PATCHABLE_FIELDS] },
      });
    }
    const next = { ...meta };
    if (patch.name !== undefined) next.name = patch.name;
    if (patch.java !== undefined) next.java = patch.java;
    if (patch.memory !== undefined) next.memory = patch.memory;
    if (patch.extraJvmArgs !== undefined) {
      next.extraJvmArgs = patch.extraJvmArgs;
      next.extraJvmArgsConfigured = true;
    }
    if (patch.extraGameArgs !== undefined) next.extraGameArgs = patch.extraGameArgs;
    if (patch.port !== undefined) next.port = patch.port;
    if (patch.eulaAccepted !== undefined) next.eulaAccepted = patch.eulaAccepted;
    if (patch.minecraftVersion !== undefined) {
      // เปลี่ยนเวอร์ชั่น → จำเวอร์ชั่นก่อนหน้าไว้ให้ UI ย้อนกลับได้ (previousMinecraftVersion ไม่ใช่ field ที่ client ส่งเอง)
      if (patch.minecraftVersion !== meta.minecraftVersion) {
        next.previousMinecraftVersion = meta.minecraftVersion;
      }
      next.minecraftVersion = patch.minecraftVersion;
    }
    const updated = validateInstanceMeta(next);
    const changed =
      updated.name !== meta.name ||
      updated.java !== meta.java ||
      updated.minecraftVersion !== meta.minecraftVersion ||
      updated.previousMinecraftVersion !== (meta.previousMinecraftVersion ?? null) ||
      updated.port !== meta.port ||
      updated.eulaAccepted !== meta.eulaAccepted ||
      JSON.stringify(updated.memory) !== JSON.stringify(meta.memory) ||
      JSON.stringify(updated.extraJvmArgs) !== JSON.stringify(meta.extraJvmArgs ?? []) ||
      updated.extraJvmArgsConfigured !== (meta.extraJvmArgsConfigured === true) ||
      JSON.stringify(updated.extraGameArgs) !== JSON.stringify(meta.extraGameArgs ?? []);
    if (!changed) return meta;
    await writeJson(paths(id).metaFile, updated);
    logger?.debug('instance settings updated', { id, fields: Object.keys(patch) });
    return updated;
  }

  async function duplicate(id, options = {}) {
    const meta = await readMeta(id);
    const newId = options.id ?? generateInstanceId();
    validateInstanceId(newId);

    const src = paths(id);
    const dst = paths(newId);
    if (await pathExists(dst.dir)) {
      throw new InstanceError(`Instance already exists: ${newId}`, {
        code: 'INSTANCE_EXISTS',
        status: 409,
        details: { stage: 'duplicate', id: newId },
      });
    }

    const fallbackCopyName =
      meta.name.length + 7 <= 80 ? `${meta.name} (copy)` : `${meta.name.slice(0, 73)} (copy)`;
    const name = options.name === undefined ? fallbackCopyName : validateInstanceName(options.name);
    const newMeta = validateInstanceMeta({ ...meta, id: newId, name });

    await fsp.mkdir(dst.dir, { recursive: true });
    try {
      await fsp.cp(src.gameDir, dst.gameDir, { recursive: true, dereference: true, force: false, errorOnExist: true });
      await writeJson(dst.metaFile, newMeta);
    } catch (err) {
      await removePath(dst.dir).catch(() => {});
      throw err;
    }

    logger?.info('instance duplicated', { from: meta.id, id: newId });
    return newMeta;
  }

  async function remove(id) {
    validateInstanceId(id);
    if (running.has(id)) {
      throw new InstanceError(`Instance is running: ${id}`, {
        code: 'INSTANCE_RUNNING',
        status: 409,
        details: { stage: 'delete', id, pid: running.get(id).pid ?? null },
      });
    }
    const { dir, metaFile } = paths(id);
    if (!(await pathExists(metaFile))) throw notFound(id);
    await removePath(dir);
    consoles.delete(id);
    consoleGenerations.delete(id);
    logger?.info('instance deleted', { id });
    return { id, deleted: true };
  }

  async function launch(id, opts = {}) {
    const meta = await readMeta(id);
    const existing = running.get(id);
    if (existing) {
      throw new InstanceError(`Instance is already running: ${id}`, {
        code: 'INSTANCE_ALREADY_RUNNING',
        status: 409,
        details: { stage: 'launch', id, pid: existing.pid ?? null },
      });
    }
    if (!launcher || typeof launcher.launch !== 'function') {
      throw new ValidationError('createInstanceManager() requires a launcher to launch', {
        code: 'NO_LAUNCHER',
        details: { id },
      });
    }

    const progress = { instanceId: id, stage: 'idle', percent: 0, loaded: 0, total: 0 };
    const report = (info) => {
      if (!info || typeof info !== 'object') return;
      if (typeof info.stage === 'string' && info.stage !== '') progress.stage = info.stage;
      if (Number.isFinite(info.loaded)) progress.loaded = info.loaded;
      if (Number.isFinite(info.total)) progress.total = info.total;
      if (Number.isFinite(info.percent)) progress.percent = info.percent;
    };
    launchProgress.set(id, progress);
    resetConsole(id);

    try {
      const resolved = await resolveLaunchVersion(meta, { fabric, logger });
      const { gameDir } = paths(id);

      if (installer && typeof installer.status === 'function') {
        const state = await installer.status(resolved.version);
        if (state?.ready !== true) {
          if (typeof installer.install !== 'function') {
            throw new ValidationError('Installer cannot install missing files', {
              code: 'NO_INSTALLER',
              details: { id, version: resolved.id },
            });
          }
          logger?.info('installing instance version', { id, version: resolved.id });
          await installer.install(resolved.version, { force: false, onProgress: report });
        }
      }

      const handle = await launcher.launch(resolved.version, {
        gameDir,
        auth: opts.auth,
        features: opts.features,
        resolution: opts.resolution,
        memory: meta.memory,
        signal: opts.signal,
        onOutput: (line, stream) => {
          pushConsoleLine(id, line, stream);
          opts.onOutput?.(line, stream);
        },
        onProgress: report,
        // Mojang defaults are loaded into the editable settings field by the
        // UI. Launch only what the player saved there, so removing a default
        // flag never gets silently undone here.
        extraJvmArgs: meta.extraJvmArgs ?? [],
        extraGameArgs: meta.extraGameArgs ?? [],
      });
      report({ stage: 'spawn', percent: 100 });

      running.set(id, handle);
      const startedAt = Date.now();
      runningSince.set(id, startedAt);
      const release = () => {
        if (running.get(id) === handle) running.delete(id);
        if (runningSince.get(id) === startedAt) runningSince.delete(id);
      };
      const recordSession = () => {
        const job = () => recordPlaytime(id, startedAt);
        playtimeQueue = playtimeQueue.then(job, job);
      };
      handle.exited.then(
        () => {
          release();
          recordSession();
        },
        () => {
          release();
          recordSession();
        }
      );

      logger?.info('instance launched', {
        id,
        pid: handle.pid,
        version: resolved.id,
        source: resolved.source,
        gameDir,
      });

      return {
        id,
        pid: handle.pid,
        version: resolved.id,
        source: resolved.source,
        gameDir,
        handle,
      };
    } finally {
      launchProgress.delete(id);
    }
  }

  function getLaunchProgress(id) {
    validateInstanceId(id);
    const entry = launchProgress.get(id);
    if (!entry) {
      return { instanceId: id, launching: false, stage: 'idle', percent: 0, loaded: 0, total: 0 };
    }
    return { launching: true, ...entry };
  }

  function readConsole(id, since = 0, generation = null) {
    validateInstanceId(id);
    const entry = consoleFor(id);
    const from = Number.isInteger(since) && since > 0 ? since : 0;
    const sessionChanged = Number.isInteger(generation) && generation !== entry.generation;
    return {
      id,
      running: running.has(id),
      launching: launchProgress.has(id),
      generation: entry.generation,
      lines: sessionChanged ? [...entry.lines] : entry.lines.filter((line) => line.seq > from),
      nextSince: entry.seq,
    };
  }

  async function getDefaultJvmArgs(id) {
    const meta = await readMeta(id);
    const cacheKey = `${meta.minecraftVersion}:${meta.fabricLoaderVersion ?? ''}`;
    if (defaultJvmArgsCache.has(cacheKey)) return [...defaultJvmArgsCache.get(cacheKey)];
    if (!installer || typeof installer.plan !== 'function') return [];

    const installedVersion = meta.fabricLoaderVersion && fabric && typeof fabric.versionFor === 'function'
      ? await fabric.versionFor(id)
      : null;
    const version = installedVersion ?? meta.minecraftVersion;
    const plan = await installer.plan(version);
    const args = resolveDefaultUserJvmArgs(plan.arguments?.['default-user-jvm'] ?? []);
    defaultJvmArgsCache.set(cacheKey, args);
    return [...args];
  }

  async function stop(id, signal = 'SIGTERM') {
    validateInstanceId(id);
    const handle = running.get(id);
    if (!handle) {
      throw new NotFoundError(`Instance is not running: ${id}`, {
        code: 'INSTANCE_NOT_RUNNING',
        details: { id },
      });
    }
    handle.kill(signal);
    let result = await raceWithTimeout(handle.exited, stopTermMs);
    let forced = false;
    if (!result) {
      // Graceful shutdown never finished — the game is stuck in its own hooks.
      // Without this escalation the request waited on `handle.exited` forever
      // and the STOP button stayed disabled while the process kept running.
      forced = true;
      handle.kill('SIGKILL');
      result = await raceWithTimeout(handle.exited, stopKillMs);
    }
    // Playtime bookkeeping must not hold the response either.
    await Promise.race([playtimeQueue, sleep(PLAYTIME_DRAIN_MS)]);
    logger?.info('instance stopped', {
      id,
      code: result?.code ?? null,
      signal: result?.signal ?? null,
      forced,
    });
    if (!result) return { id, stopped: false, forced, code: null, signal: null };
    return { id, stopped: true, forced, ...result };
  }

  async function recordPlaytime(id, startedAt) {
    try {
      const meta = await readMeta(id);
      const elapsed = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      const updated = validateInstanceMeta({
        ...meta,
        playSeconds: (meta.playSeconds ?? 0) + elapsed,
        lastPlayedAt: new Date().toISOString(),
      });
      await writeJson(paths(id).metaFile, updated);
      logger?.debug('playtime recorded', { id, seconds: elapsed });
    } catch (err) {
      logger?.warn('failed to record playtime', { id, code: err?.code ?? null });
    }
  }

  function status(id) {
    validateInstanceId(id);
    const handle = running.get(id) ?? null;
    const startedAt = runningSince.get(id) ?? null;
    const sessionSeconds =
      handle !== null && startedAt !== null ? Math.max(0, Math.round((Date.now() - startedAt) / 1000)) : 0;
    return {
      id,
      running: handle !== null,
      pid: handle?.pid ?? null,
      sessionSeconds,
    };
  }

  return {
    create,
    get,
    list,
    rename,
    update,
    duplicate,
    delete: remove,
    launch,
    getLaunchProgress,
    readConsole,
    getDefaultJvmArgs,
    stop,
    status,
    paths,
  };
}
