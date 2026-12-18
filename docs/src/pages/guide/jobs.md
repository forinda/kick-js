# Background Jobs

`@Job` and `@Process` mark the methods that handle background jobs. What runs them depends on where the app is deployed — the same way [`@Cron`](./cron.md) works:

::: tip Example
[`queue-jobs-api`](https://github.com/forinda/kickjs-examples-archive/tree/main/queue-jobs-api): BullMQ jobs with retries, progress, a status endpoint and a separate worker process. More in [Examples](../examples/index.md).
:::

| Where                       | What runs the jobs                                                            |
| --------------------------- | ----------------------------------------------------------------------------- |
| Node server, Redis          | `QueueAdapter({ redis })` from `@forinda/kickjs-queue` (BullMQ)               |
| Node server, another broker | `QueueAdapter({ provider })` — RabbitMQ, Kafka, Redis pub/sub, or your own    |
| Cloudflare Workers          | the web entry's `queue()` handler (Cloudflare Queues)                         |
| Any other tool              | a few lines of your own — see [Bring your own runner](#bring-your-own-runner) |

## Declare handlers

```ts
import { Job, Process, type JobLike } from '@forinda/kickjs'

@Job('email')
export class EmailJobs {
  @Process('welcome')
  async welcome(job: JobLike<{ to: string }>) {
    await this.mailer.sendWelcome(job.data.to)
  }

  // No name: every other job on the `email` queue.
  @Process()
  async other(job: JobLike) {
    this.log.warn(`Unhandled email job ${job.name}`)
  }
}
```

The class is a DI singleton, so handlers get the same services requests do. A handler receives the runner's own job object — with BullMQ that's BullMQ's `Job`, so `job.attemptsMade` and `job.updateProgress()` are still there. `JobLike` (`name`, `data`, `id`) is what every runner provides.

A job that fails is reported to the [error observers](./observability.md) with `source: 'job'` and rethrown, so the runner's retries and dead-letter handling still apply. A job no `@Process` method handles fails with `NoJobHandlerError` instead of being acknowledged and lost.

## Enqueue

Inject the dispatcher — the code doesn't name the tool, so switching runners doesn't touch it:

```ts
import { Inject, JOB_DISPATCHER, Service, type JobDispatcher } from '@forinda/kickjs'

@Service()
export class SignupService {
  @Inject(JOB_DISPATCHER) private jobs!: JobDispatcher

  async signup(email: string) {
    await this.jobs.dispatch('email', 'welcome', { to: email })
  }
}
```

The fourth argument is passed to the runner as-is — BullMQ job options such as `{ delay: 5000, attempts: 3 }`.

## Node server

::: code-group pm
```sh [pnpm]
pnpm add @forinda/kickjs-queue bullmq ioredis
```

```sh [npm]
npm install @forinda/kickjs-queue bullmq ioredis
```

```sh [yarn]
yarn add @forinda/kickjs-queue bullmq ioredis
```

```sh [bun]
bun add @forinda/kickjs-queue bullmq ioredis
```
:::

```ts
import { QueueAdapter } from '@forinda/kickjs-queue'

export const app = await bootstrap({
  modules,
  adapters: [QueueAdapter({ redis: { host: '127.0.0.1', port: 6379 }, concurrency: 5 })],
})
```

Another broker — the adapter subscribes to every queue a `@Job` class handles and dispatches through the provider; BullMQ needn't be installed:

```ts
import { QueueAdapter, RabbitMQProvider } from '@forinda/kickjs-queue'

QueueAdapter({ provider: new RabbitMQProvider(process.env.AMQP_URL!) })
```

A provider implements `QueueProvider`: `addJob`, `createWorker(queue, processor, concurrency)` and `shutdown`, plus optional `addBulk` / `getQueue` / `ping`. The `processor` resolves with the handler's return value, so a provider can store it where a status endpoint reads it.

### API and worker processes

By default every process running `QueueAdapter` starts a worker for each queue a `@Job` class handles. To keep job execution out of the API process, give it `workers: false` — it creates the queues and dispatches, but runs no handlers, even though the `@Job` classes are imported through its modules. Run the same app with workers in a second process:

```ts
const workers = process.env.ROLE === 'worker'

QueueAdapter({ redis, workers })
```

### Readiness

`QueueAdapter` reports to [`/health/ready`](./adapters.md#health-check-adapter): with `redis` it PINGs the Redis connection behind each queue; with a `provider` it calls the provider's `ping()` (a provider without one reports `up`). A ping that fails or takes longer than the health timeout marks the adapter `down`.

## Cloudflare Workers

`createFetchHandler` returns `queue()` beside `fetch` and `scheduled`. Each message in a batch goes to the `@Job` class for the batch's queue, and is acked when its handler succeeds or retried when it throws:

```ts
export default createFetchHandler((env) => ({ h3, modules, env }))
```

```toml
[[queues.consumers]]
queue = "email"
```

Send messages as `{ name, data }` to reach `@Process(name)`; any other body goes to the queue's catch-all `@Process()` as `data`. Producing is the Workers binding itself — `env.EMAIL.send({ name: 'welcome', data: { to } })`.

## Bring your own runner

Any job tool needs two things: the queues to subscribe to, and a function to call per job.

```ts
import PgBoss from 'pg-boss'
import {
  JOB_DISPATCHER,
  defineAdapter,
  listJobQueues,
  runJob,
  stampJobContext,
  type JobDispatcher,
} from '@forinda/kickjs'

export const PgBossAdapter = defineAdapter<{ url: string }>({
  name: 'PgBossAdapter',
  build: ({ url }) => {
    const boss = new PgBoss(url)
    return {
      async beforeStart({ container }) {
        await boss.start()
        for (const queue of listJobQueues(container)) {
          await boss.createQueue(queue)
          await boss.work(queue, async ([job]) =>
            runJob(container, queue, { name: job.data.name, data: job.data.data, id: job.id }),
          )
        }
        const dispatcher: JobDispatcher = {
          // stampJobContext carries the dispatcher's job context (tenant, trace) to the handler.
          dispatch: (queue, name, data, options) =>
            boss.send(queue, { name, data: stampJobContext(data) }, options),
        }
        container.registerFactory(JOB_DISPATCHER, () => dispatcher)
      },
      async shutdown() {
        await boss.stop()
      },
    }
  },
})
```

`runJob(container, queue, job, extra?)` picks the handler, runs it, reports a failure (with `extra` added to the report's context — an attempt count, say) and rethrows. `listJobHandlers(container)` returns every handler with its queue, job name, class and method, for tools that subscribe per job name.

## Job context

Some things about where a job was dispatched should hold while it runs: the tenant, a trace id, the acting user. A **job context carrier** captures a value when the job is dispatched and puts it back around the handler:

```ts
import { registerJobContext } from '@forinda/kickjs'

registerJobContext<string>({
  key: 'app/trace',
  capture: () => traceStore.getStore(), // at dispatch; undefined carries nothing
  restore: (traceId, run) => traceStore.run(traceId, run), // around the handler
})
```

The value travels in the job's data under `__kickContext`, which `runJob` takes off before the handler sees `job.data`. Only plain-object data can carry it. `QueueAdapter`'s dispatcher stamps it; a dispatcher of your own calls `stampJobContext(data)`, as above. kick/db's [tenancy](./database/tenancy.md#background-jobs) registers itself as a carrier, so a job dispatched as a tenant runs as that tenant.

## Testing

`@forinda/kickjs-queue/testing` has `MemoryQueueProvider`, which runs `@Process` handlers in the test process — no Redis. It honours the job options `attempts`, `backoff` (milliseconds, fixed), `delay` and `jobId`; the handler gets `job.updateProgress()` and `job.attemptsMade`; and the job keeps its `state`, `progress`, `returnvalue` and `failedReason`:

```ts
import { JOB_DISPATCHER } from '@forinda/kickjs'
import { QueueAdapter } from '@forinda/kickjs-queue'
import { MemoryQueueProvider } from '@forinda/kickjs-queue/testing'

const queue = new MemoryQueueProvider()
const app = await createTestApp({ modules, adapters: [QueueAdapter({ provider: queue })] })

await app.container.resolve(JOB_DISPATCHER).dispatch('email', 'welcome', { to: 'a@b.c' })
await queue.drain() // until nothing is running or waiting on a delay
expect(queue.jobs('email')[0]).toMatchObject({ state: 'completed', returnvalue: 'sent' })
```

`jobs(queue?)` lists jobs in the order added and `getJob(id)` finds one. With `workers: false`, dispatched jobs stay `waiting`, which is how to assert what an API-only process enqueued. `drain()` waits on real timers — under fake timers, advance them instead. Jobs run as soon as they are ready, without a concurrency limit.

## In DevTools

The DevTools **Queues** tab lists each queue's jobs by state, shows a job's data, error and attempts, and retries, removes or cleans jobs — for BullMQ through `QueueAdapter`, and for your own runner once its adapter returns a `JobInspector` from `jobInspector()`. See [DevTools → Job management](./devtools.md#job-management).

## Related

- [Scheduled Tasks](./cron.md)
- [Observing Errors and Responses](./observability.md)
- [Serverless](./serverless.md)
