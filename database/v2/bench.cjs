'use strict';

const { randomUUID } = require('node:crypto');
const { availableParallelism } = require('node:os');
const { setTimeout: sleep } = require('node:timers/promises');
const { parseArgs } = require('node:util');

const database = 'mercasport_v2_load';
const user = 'mercasport_v2';
const fixtureName = 'MERCASPORT_V2_SYNTHETIC';
const timeoutMs = 2500;
const histogramMaxMs = 10000;
const operations = {
  ads: {
    sql: 'SELECT id, title, club_id, position_code, created_at FROM mercasport_v2.ads ' +
      "WHERE sport_code = $1 AND area_code = $2 AND status = 'PUBLISHED' " +
      'ORDER BY created_at DESC, id DESC LIMIT 20',
    inputs: ['ads', 'sport_code', 'area_code'],
  },
  ads_position: {
    sql: 'SELECT id, title, club_id, position_code, created_at FROM mercasport_v2.ads ' +
      "WHERE sport_code = $1 AND area_code = $2 AND position_code = $3 AND status = 'PUBLISHED' " +
      'ORDER BY created_at DESC, id DESC LIMIT 20',
    inputs: ['positions', 'sport_code', 'area_code', 'position_code'],
  },
  messages: {
    sql: 'SELECT id, sender_account_id, body, created_at FROM mercasport_v2.messages ' +
      'WHERE conversation_id = $1 ORDER BY created_at DESC, id DESC LIMIT 25',
    inputs: ['participants', 'conversation_id'],
  },
  schedule: {
    sql: 'SELECT id, kind, title, starts_at, ends_at FROM mercasport_v2.team_events ' +
      'WHERE team_id = $1 AND starts_at >= $2 ORDER BY starts_at, id LIMIT 20',
    inputs: ['teams', 'team_id'],
    cutoff: true,
  },
  send_message: {
    sql: 'INSERT INTO mercasport_v2.messages (conversation_id, sender_account_id, body) ' +
      'VALUES ($1, $2, $3) RETURNING id',
    inputs: ['participants', 'conversation_id', 'account_id'],
    write: true,
  },
};

const help = [
  'node database/v2/bench.cjs [--users 20,100,300] [--seconds 12] [--think-ms 500]',
  '  [--pool 24] [--warmup-seconds 2] [--port 55432] [--json]',
  'Database: mercasport_v2_load on 127.0.0.1. Requires the synthetic fixture marker.',
  'Password: MERCASPORT_V2_PASSWORD or the local-only fixture default.',
  'Each simulated user issues one request at a time, then waits for the think time with jitter.',
  'The benchmark issues SQL directly and measures connection checkout plus query round trips.',
].join('\n');

function integer(value, option, min, max) {
  const clean = value.trim();
  const number = Number(clean);
  if (!/^\d+$/.test(clean) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(option + ' must be an integer from ' + min + ' to ' + max);
  }
  return number;
}

function readOptions(args) {
  const { values } = parseArgs({
    args,
    options: {
      users: { type: 'string', default: '20,100,300' },
      seconds: { type: 'string', default: '12' },
      'think-ms': { type: 'string', default: '500' },
      pool: { type: 'string', default: '24' },
      'warmup-seconds': { type: 'string', default: '2' },
      port: { type: 'string', default: '55432' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  const users = values.users.split(',').map(value => integer(value, '--users', 1, 20000));
  if (new Set(users).size !== users.length || users.length > 12) {
    throw new Error('--users accepts up to 12 distinct stage sizes');
  }
  return {
    users,
    seconds: integer(values.seconds, '--seconds', 1, 300),
    thinkMs: integer(values['think-ms'], '--think-ms', 1, 60000),
    pool: integer(values.pool, '--pool', 1, 128),
    warmupSeconds: integer(values['warmup-seconds'], '--warmup-seconds', 0, 60),
    port: integer(values.port, '--port', 1024, 65535),
    json: values.json,
    help: values.help,
  };
}

function histogram() {
  const bins = new Uint32Array(histogramMaxMs * 10 + 1);
  let count = 0;
  let max = 0;
  return {
    observe(ms) {
      bins[Math.min(Math.round(ms * 10), bins.length - 1)]++;
      count++;
      max = Math.max(max, ms);
    },
    summary() {
      if (!count) return { p50: null, p95: null, p99: null, max: null };
      const target = [0.50, 0.95, 0.99].map(value => Math.ceil(count * value));
      const values = [];
      let seen = 0;
      for (let bin = 0; bin < bins.length && values.length < target.length; bin++) {
        seen += bins[bin];
        while (values.length < target.length && seen >= target[values.length]) {
          values.push(bin / 10);
        }
      }
      return { p50: values[0], p95: values[1], p99: values[2], max: Math.round(max * 10) / 10 };
    },
  };
}

function newCounters() {
  return {
    ok: 0,
    errors: 0,
    timeouts: 0,
    maxPoolQueue: 0,
    total: histogram(),
    poolWait: histogram(),
    query: histogram(),
    operations: Object.fromEntries(
      Object.keys(operations).map(name => [name, { ok: 0, errors: 0, latency: histogram() }]),
    ),
    errorsByCode: new Map(),
  };
}

function randomGenerator(seed) {
  let state = seed | 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function pickOperation(value, positionsAvailable) {
  if (value < 0.40) return 'ads';
  if (value < 0.55) return positionsAvailable ? 'ads_position' : 'ads';
  if (value < 0.80) return 'messages';
  if (value < 0.95) return 'schedule';
  return 'send_message';
}

async function loadFixtures(pool) {
  const { rows: identities } = await pool.query(
    'SELECT current_database() AS database, current_user AS role, version() AS version, ' +
      "current_setting('max_connections')::integer AS max_connections, " +
      "current_setting('synchronous_commit') AS synchronous_commit",
  );
  const identity = identities[0];
  if (identity.database !== database || identity.role !== user) {
    throw new Error('Unexpected local PostgreSQL database or role');
  }
  const { rows: markers } = await pool.query(
    'SELECT scale, as_of FROM mercasport_v2.benchmark_fixture WHERE id IS TRUE AND name = $1',
    [fixtureName],
  );
  if (markers.length !== 1) throw new Error('Synthetic database fixture marker missing');
  const { rows: ads } = await pool.query(
    "SELECT DISTINCT sport_code, area_code FROM mercasport_v2.ads WHERE status = 'PUBLISHED'",
  );
  const { rows: positions } = await pool.query(
    'SELECT DISTINCT sport_code, area_code, position_code FROM mercasport_v2.ads ' +
      "WHERE status = 'PUBLISHED' AND position_code IS NOT NULL",
  );
  const { rows: participants } = await pool.query(
    'SELECT conversation_id, account_id FROM mercasport_v2.conversation_participants ' +
      'ORDER BY hashtextextended(conversation_id::text, 0), conversation_id, account_id LIMIT 4096',
  );
  const { rows: teams } = await pool.query(
    'SELECT DISTINCT team_id FROM mercasport_v2.team_events WHERE starts_at >= $1',
    [markers[0].as_of],
  );
  for (const [label, rows] of Object.entries({ ads, participants, teams })) {
    if (!rows.length) throw new Error('Synthetic data missing for workload: ' + label);
  }
  return { identity, scale: markers[0].scale, cutoff: markers[0].as_of, ads, positions, participants, teams };
}

function errorCode(error) {
  if (error.code === '57014' || /timed out|timeout|timeout exceeded/i.test(error.message)) return 'TIMEOUT';
  return error.code || error.name || 'UNKNOWN';
}

async function execute(pool, fixtures, random, run, metrics) {
  const name = pickOperation(random(), fixtures.positions.length > 0);
  const statement = operations[name];
  const [table, ...columns] = statement.inputs;
  const rows = fixtures[table];
  const sample = rows[Math.floor(rows.length * random())];
  const parameters = columns.map(column => sample[column]);
  if (statement.cutoff) parameters.push(fixtures.cutoff);
  if (statement.write) parameters.push(run.tag);

  const started = performance.now();
  let checkedOut;
  let client;
  try {
    const ready = pool.connect();
    metrics.maxPoolQueue = Math.max(metrics.maxPoolQueue, pool.waitingCount);
    client = await ready;
    checkedOut = performance.now();
    const response = await client.query(statement.sql, parameters);
    const finished = performance.now();
    if (statement.write) run.messageIds.push(response.rows[0].id);
    metrics.ok++;
    metrics.operations[name].ok++;
    const elapsed = finished - started;
    metrics.total.observe(elapsed);
    metrics.poolWait.observe(checkedOut - started);
    metrics.query.observe(finished - checkedOut);
    metrics.operations[name].latency.observe(elapsed);
  } catch (error) {
    const code = errorCode(error);
    metrics.errors++;
    metrics.operations[name].errors++;
    if (code === 'TIMEOUT') metrics.timeouts++;
    metrics.errorsByCode.set(code, (metrics.errorsByCode.get(code) || 0) + 1);
  } finally {
    if (client) client.release();
  }
}

async function stage(pool, fixtures, run, users, seconds, thinkMs) {
  const metrics = newCounters();
  const begin = performance.now();
  const deadline = begin + seconds * 1000;

  async function simulate(index) {
    const random = randomGenerator((index + 1) * 16777619);
    await sleep(Math.min(seconds * 1000, Math.floor(random() * thinkMs)));
    while (performance.now() < deadline) {
      await execute(pool, fixtures, random, run, metrics);
      const available = deadline - performance.now();
      if (available > 0) await sleep(Math.min(available, Math.floor(thinkMs * (0.8 + random() * 0.4))));
    }
  }

  await Promise.all(Array.from({ length: users }, (_, index) => simulate(index)));
  const elapsedSeconds = (performance.now() - begin) / 1000;
  return {
    users,
    seconds,
    elapsedSeconds: Math.round(elapsedSeconds * 100) / 100,
    attempted: metrics.ok + metrics.errors,
    successful: metrics.ok,
    errors: metrics.errors,
    errorPercent: metrics.ok + metrics.errors
      ? Math.round((100000 * metrics.errors) / (metrics.ok + metrics.errors)) / 1000 : null,
    timeouts: metrics.timeouts,
    opsPerSecond: Math.round((metrics.ok / elapsedSeconds) * 10) / 10,
    maxPoolQueue: metrics.maxPoolQueue,
    endToEndMs: metrics.total.summary(),
    connectionWaitMs: metrics.poolWait.summary(),
    sqlRoundTripMs: metrics.query.summary(),
    operations: Object.fromEntries(Object.entries(metrics.operations).map(([name, stats]) => [
      name, { successful: stats.ok, errors: stats.errors, endToEndMs: stats.latency.summary() },
    ])),
    errorsByCode: Object.fromEntries(metrics.errorsByCode),
  };
}

async function cleanup(pool, run) {
  for (let index = 0; index < run.messageIds.length; index += 1000) {
    await pool.query(
      'DELETE FROM mercasport_v2.messages WHERE id = ANY($1::bigint[]) AND body = $2',
      [run.messageIds.slice(index, index + 1000), run.tag],
    );
  }
}

async function benchmark(options) {
  const { Pool } = require('pg');
  const pool = new Pool({
    host: '127.0.0.1',
    port: options.port,
    user,
    database,
    password: process.env.MERCASPORT_V2_PASSWORD ?? 'mercasport-v2-local-only',
    application_name: 'mercasport-v2-synthetic-benchmark',
    options: '-c search_path=pg_catalog',
    ssl: false,
    max: options.pool,
    connectionTimeoutMillis: timeoutMs,
    statement_timeout: timeoutMs,
  });
  const run = { tag: 'synthetic-bench:' + randomUUID(), messageIds: [] };
  let idlePoolErrors = 0;
  pool.on('error', () => { idlePoolErrors++; });
  try {
    const fixtures = await loadFixtures(pool);
    const stages = [];
    for (const users of options.users) {
      if (options.warmupSeconds) {
        const warmup = await stage(pool, fixtures, run, users, options.warmupSeconds, options.thinkMs);
        if (!warmup.successful) {
          throw new Error('Warm-up produced no successful operations: ' + JSON.stringify(warmup.errorsByCode));
        }
      }
      const result = await stage(pool, fixtures, run, users, options.seconds, options.thinkMs);
      stages.push(result);
      if (!options.json) {
        console.log(users + ' users: ' + result.opsPerSecond + ' ops/s, p95 ' +
          result.endToEndMs.p95 + ' ms, ' + result.errors + ' errors');
      }
    }
    const writes = run.messageIds.length;
    return {
      benchmark: 'Mercasport 2.0 direct SQL benchmark on synthetic PostgreSQL data',
      constraints: {
        host: '127.0.0.1',
        port: options.port,
        pool: options.pool,
        thinkMs: options.thinkMs,
        warmupSeconds: options.warmupSeconds,
        timeoutMs,
        includes: 'one in-flight request per simulated user; connection queue plus SQL round trip',
        excludes: 'HTTP, authentication, browser, SSE fan-out, production network and hosting',
        histogram: 'successful requests, rounded to 0.1 ms; percentiles at or above 10000 ms are capped',
      },
      postgres: fixtures.identity,
      driver: { node: process.version, availableParallelism: availableParallelism() },
      fixtureSamples: {
        scale: fixtures.scale,
        scheduleCutoff: fixtures.cutoff,
        adFilters: fixtures.ads.length,
        positionFilters: fixtures.positions.length,
        authorPairs: fixtures.participants.length,
        teams: fixtures.teams.length,
      },
      mixPercent: { ads: 40, ads_position: 15, messages: 25, schedule: 15, send_message: 5 },
      idlePoolErrors,
      temporaryWrites: writes,
      stages,
    };
  } finally {
    try {
      await cleanup(pool, run);
    } finally {
      await pool.end();
    }
  }
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  if (options.help) {
    console.log(help);
    return;
  }
  const result = await benchmark(options);
  console.log(JSON.stringify(result, null, 2));
  if (result.idlePoolErrors || result.stages.some(item => item.successful === 0)) process.exitCode = 1;
}

main().catch(error => {
  console.error('Benchmark failed: ' + error.message);
  process.exitCode = 1;
});
