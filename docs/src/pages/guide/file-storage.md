---
description: Save, stream and list files in memory, on local disk, or in an S3-compatible bucket (AWS S3, Cloudflare R2, MinIO) behind one interface — with signed URLs, uploads straight from the browser, resumable multipart uploads, and a tus endpoint for resumable uploads through your server. No AWS SDK.
---

# File Storage

`@forinda/kickjs-storage` puts every place an app keeps files behind one `Storage` interface. The code that saves an avatar stays the same when it moves from a local folder in development to a bucket in production, or to memory in tests.

::: tip Example
[`file-storage-api`](https://github.com/forinda/kickjs-examples-archive/tree/main/file-storage-api): uploads, signed URLs, local disk in development and S3/MinIO in production. More in [Examples](../examples/index.md).
:::

::: code-group pm
```sh [pnpm]
pnpm add @forinda/kickjs-storage
```

```sh [npm]
npm install @forinda/kickjs-storage
```

```sh [yarn]
yarn add @forinda/kickjs-storage
```

```sh [bun]
bun add @forinda/kickjs-storage
```
:::

Or `kick add storage`. It has no SDK dependency: the S3 driver signs requests itself (AWS Signature V4) and sends them with `fetch`.

The main entry, with `memoryStorage` and `s3Storage`, uses only `fetch` and WebCrypto, so it runs on Node, Bun, Deno and Cloudflare Workers. `diskStorage` is Node only and comes from `@forinda/kickjs-storage/disk`.

## The interface

```ts
interface Storage {
  put(key: string, body: Body, options?: { contentType?: string }): Promise<void>
  putIfAbsent(key: string, body: Body, options?: { contentType?: string }): Promise<boolean>
  get(key: string): Promise<Uint8Array | null> // null when there is no such file
  getStream(
    key: string,
    range?: { start?: number; end?: number },
  ): Promise<ReadableStream<Uint8Array> | null>
  stat(key: string): Promise<FileInfo | null> // { key, size, lastModified, contentType? }
  exists(key: string): Promise<boolean>
  delete(key: string): Promise<void> // a missing key is not an error
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<ListPage>
  url(key: string, options?: UrlOptions): Promise<string> // expiresIn, plus response headers on buckets
}

// Bytes, text, or a stream: a web ReadableStream or a Node Readable
type Body = Uint8Array | string | AsyncIterable<Uint8Array>
```

Three drivers implement it:

| Driver                                | For                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `memoryStorage({ baseUrl? })`         | Tests. Files live in a `Map` and are gone when the process exits.                                                   |
| `diskStorage({ root, baseUrl? })`     | A directory on the server. Writes go to a temp file and are renamed into place.                                     |
| `s3Storage({ bucket, region?, ... })` | AWS S3, Cloudflare R2, MinIO, and other S3-compatible APIs. Adds [direct uploads](#uploads-straight-to-the-bucket). |

## Setting it up

`kick add storage`, or `kick new --packages storage`, installs the package and writes `src/adapters/storage.ts`:

```ts
// src/adapters/storage.ts
import { StorageAdapter } from '@forinda/kickjs-storage/adapter'
import { diskStorage } from '@forinda/kickjs-storage/disk'
import { S3Settings, s3Configured, s3FromSettings } from '@forinda/kickjs-storage/settings'

export { STORAGE } from '@forinda/kickjs-storage/adapter'
export type { Storage } from '@forinda/kickjs-storage'

export const storageAdapter = () =>
  StorageAdapter({
    storage: s3Configured() ? s3FromSettings() : diskStorage({ root: 'uploads' }),
    settings: [S3Settings.optional()],
  })
```

It also adds `storageAdapter()` to `bootstrap({ adapters })`, the `S3_*` variables to `.env.example`, and `uploads/` and `.tus/` to `.gitignore`. Files go to the `uploads/` folder until `S3_BUCKET` is set, then to that bucket. Change the file to pick drivers differently.

`settings: [S3Settings.optional()]` keeps the `S3_*` variables in `.env.example` while files are on disk: `kick env example` rewrites the file from the declared sections, and without it the bucket's section isn't declared until `S3_BUCKET` is set. With `S3_BUCKET` set, `s3FromSettings()` declares the section as required, so a missing or invalid variable still stops startup. `StorageAdapter`'s `settings` option takes any extra sections to declare.

`StorageAdapter({ storage })` binds the storage to the `STORAGE` token, so it can be injected anywhere. A storage from `s3FromSettings()` also brings its settings section, so a missing `S3_BUCKET` stops startup. A second storage binds its own token:

```ts
const BACKUPS = createToken<Storage>('app/storage/backups')

adapters: [
  storageAdapter(),
  StorageAdapter.scoped('backups', {
    storage: s3FromSettings(S3Settings.scoped('BACKUPS')),
    token: BACKUPS,
  }),
]
```

Each `StorageAdapter` also reports to [`/health/ready`](./adapters.md#health-check-adapter): it lists one key (`list({ limit: 1 })`), so an unreachable bucket or rejected credentials mark it `down`. With S3 the credentials need list permission on the bucket for the check to pass; `healthCheck: false` reports it `up` without checking.

## Saving an upload

```ts
@Controller()
class AvatarController {
  @Autowired(STORAGE) private files!: Storage

  @Post('/')
  @FileUpload({ mode: 'single', fieldName: 'avatar', allowedTypes: ['png', 'jpg'] })
  async upload(ctx: RequestContext) {
    const key = `avatars/${randomUUID()}`
    await this.files.put(key, ctx.file!.buffer, { contentType: ctx.file!.mimetype })
    ctx.json({ key, url: await this.files.url(key, { expiresIn: 600 }) })
  }
}
```

[File Uploads](./file-uploads.md) covers `@FileUpload`, which buffers the file to memory on every runtime, so `ctx.file.buffer` is what you pass to `put()`.

## Streaming

`put()` takes a stream as well as bytes. Disk writes it to the file as it arrives. A bucket gets one request if the stream fits in one part, and a multipart upload if not, with four parts in flight at once. A failed part aborts the upload, so no half-written parts are left behind. Memory use stays at about `partSize` × `partConcurrency` (20 MiB by default) however large the file is. Tune both on `s3Storage`: `partSize` is at least 5 MiB, S3's minimum, and since S3 allows 10,000 parts, raise it for streams over about 48 GiB.

```ts
import { createReadStream } from 'node:fs'

await files.put('exports/2026-10.csv', createReadStream('/tmp/export.csv'), {
  contentType: 'text/csv',
})
```

`getStream()` reads without holding the file in memory. Hand it to `ctx.sendResponse()` to send it on, on any runtime:

```ts
@Get('/:id/download')
async download(ctx: RequestContext) {
  const key = `reports/${ctx.params.id}.pdf`
  const [info, body] = await Promise.all([this.files.stat(key), this.files.getStream(key)])
  if (!info || !body) return ctx.problem.notFound()
  await ctx.sendResponse(
    new Response(body, {
      headers: { 'content-type': info.contentType ?? 'application/pdf', 'content-length': String(info.size) },
    }),
  )
}
```

For a bucket, redirecting to `await files.url(key)` is usually better: the browser downloads straight from the bucket and your server sends nothing.

### Range requests

Pass `{ start, end }` to `getStream()` for part of a file: both are byte offsets counted from 0, and `end` is included, as in an HTTP `Range: bytes=start-end` header. On disk that reads only those bytes; on a bucket it sends a `Range` header. An `end` past the file stops at its end, and a `start` past it reads nothing. Answer a `Range` request so PDFs open fast and video can seek:

```ts
@Get('/:id/video')
async video(ctx: RequestContext) {
  const key = `videos/${ctx.params.id}.mp4`
  const info = await this.files.stat(key)
  if (!info) return ctx.problem.notFound()
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' }
  // Single ranges only; `bytes=-500` (the last 500) is left out here.
  const match = /^bytes=(\d+)-(\d*)$/.exec(String(ctx.headers.range ?? ''))
  if (!match) {
    const body = await this.files.getStream(key)
    return ctx.sendResponse(new Response(body, { headers: { ...headers, 'content-length': String(info.size) } }))
  }
  const start = Number(match[1])
  const end = Math.min(match[2] ? Number(match[2]) : info.size - 1, info.size - 1)
  if (start > end) {
    return ctx.sendResponse(new Response(null, { status: 416, headers: { 'content-range': `bytes */${info.size}` } }))
  }
  const body = await this.files.getStream(key, { start, end })
  await ctx.sendResponse(
    new Response(body, {
      status: 206,
      headers: { ...headers, 'content-range': `bytes ${start}-${end}/${info.size}`, 'content-length': String(end - start + 1) },
    }),
  )
}
```

## Listing

`list()` returns files whose key starts with `prefix`, in key order, up to `limit` (default and maximum 1000) at a time. Pass the returned `cursor` back for the next page. No `cursor` means it was the last page.

```ts
let cursor: string | undefined
do {
  const page = await files.list({ prefix: `users/${userId}/`, cursor })
  for (const file of page.files) await files.delete(file.key)
  cursor = page.cursor
} while (cursor)
```

Without a delimiter, listing isn't split into folders: `prefix: 'a/'` includes `a/b/c.txt`. On disk, a page reads only the folders it needs: the ones that can hold keys after the cursor and under the prefix. Each folder's sorted listing is kept until the folder changes (a file added or removed), so paging through a folder of a million files reads it once.

### Folders: `delimiter`

Pass `delimiter: '/'` to list one level at a time, as a file browser does. Keys that continue past the next `/` collapse into a single entry in `prefixes`:

```ts
const page = await files.list({ prefix: 'users/42/', delimiter: '/' })
page.files // users/42/avatar.png, users/42/cv.pdf
page.prefixes // ['users/42/invoices/', 'users/42/photos/']
```

Files and prefixes are counted together against `limit` and paged together, the same as S3's `CommonPrefixes`. Open a folder by listing it as the next `prefix`. On disk, a folder with no files in it isn't a prefix, which matches buckets, where folders exist only through the keys in them.

## Create-only writes: `putIfAbsent`

`putIfAbsent(key, body)` stores the body only if nothing is stored under `key` yet. It returns `true` when it stored it and `false` when the key was taken. It is atomic: of several callers racing for the same key, on one server or many, exactly one gets `true`. Use it for idempotency markers, claims and "first writer wins" records:

```ts
// Process a webhook once, however many times it is delivered.
if (!(await files.putIfAbsent(`webhooks/${event.id}`, JSON.stringify(event)))) return
await handle(event)
```

Buckets use S3 conditional writes (`If-None-Match: *`), which AWS S3, Cloudflare R2 and MinIO support. Disk uses an atomic hard link. A stream is written as it arrives: on a bucket, a body larger than one part goes up in parts, and completing the upload is the conditional step, so two large writers racing for one key still leave exactly one.

## Joining objects in the bucket: `compose`

`s3Storage` has `compose(key, sources)`, which joins objects already in the bucket into `key`, in order. The bucket does the copying (CopyObject, or UploadPartCopy in ranges of up to 5 GiB), so the bytes never pass through your server:

```ts
await files.compose('reports/2026.csv', ['reports/q1.csv', 'reports/q2.csv', 'reports/q3.csv'])
```

S3 requires every part except the last to be at least 5 MiB. If an earlier source is smaller, `compose` streams the sources through instead, so it always works and copies inside the bucket whenever it can. `files.location` is the bucket's address: two storages with the same `location` are the same bucket.

## Keys

A key is a `/`-separated path, like `avatars/42.png`. Every driver refuses a key that is empty, starts with `/`, has an empty, `.` or `..` segment, or contains `\` or NUL. So a key built from user input can't reach outside the disk root or into another object. `checkKey(key)` runs the same check if you want it earlier.

Build keys from ids you control, such as `avatars/${user.id}.png` or a `randomUUID()`, not from the uploaded file's name. Two users uploading `photo.jpg` would otherwise overwrite each other.

## Where disk files go

A relative `root` resolves from `process.cwd()` when `diskStorage()` is called. That is the same base KickJS uses for `.env` files, assets and the SPA adapter, so `./uploads` sits next to them in the project root. Run `kick dev` and `kick start` from the project root, and in production set the working directory (Docker `WORKDIR`, systemd `WorkingDirectory`, pm2 `cwd`). To put files elsewhere, pass an absolute path, such as `/var/lib/myapp/uploads` on a mounted volume.

## URLs

- **Buckets:** `url(key, { expiresIn })` returns a presigned GET URL that works for `expiresIn` seconds. The default is 3600 and the maximum is 604800 (7 days), which is S3's limit. The bucket can stay private. `contentType`, `contentDisposition` and `cacheControl` are signed into the URL, and the bucket sends them as `Content-Type`, `Content-Disposition` and `Cache-Control` with the file:

  ```ts
  const link = await files.url(key, {
    contentType: 'application/pdf',
    contentDisposition: 'inline; filename="invoice.pdf"',
    cacheControl: 'private, max-age=600',
  })
  ```

  S3 has no such parameter for other headers, such as `X-Content-Type-Options`. A cache lifetime longer than the URL's `expiresIn` doesn't help: the cached URL stops working first.

- **Disk and memory:** `url(key)` is `baseUrl` followed by the key, each segment URL-encoded. Without `baseUrl` it throws. Serving that directory is up to the app, for example with `express.static('./uploads')` mounted at `/uploads`, or behind a CDN. These URLs don't expire, so don't put private files under a public `baseUrl`.

## Uploads straight to the bucket

Large files shouldn't pass through your server. With `s3Storage`, the server signs a URL and the browser sends the file directly to the bucket. Your server checks who may upload what, picks the key, and never handles the bytes.

### One request: `uploadUrl()`

```ts
const MAX = 20 * 1024 * 1024

@Post('/uploads')
async start(ctx: RequestContext) {
  const { size, type } = ctx.body as { size: number; type: string }
  if (size > MAX) throw HttpException.badRequest('File too large')
  if (!['image/png', 'image/jpeg'].includes(type)) throw HttpException.badRequest('Unsupported type')

  const key = `uploads/${ctx.get('user')!.id}/${randomUUID()}`
  ctx.json({ key, url: await this.files.uploadUrl(key, { size, contentType: type, expiresIn: 300 }) })
}
```

```ts
// browser
const { key, url } = await api.post('/uploads', { size: file.size, type: file.type })
await fetch(url, { method: 'PUT', body: file, headers: { 'content-type': file.type } })
```

`size` and `contentType` are signed into the URL, so the bucket refuses a body of any other size or a different `Content-Type`. Check them against your limits before you sign. Without `size`, the URL accepts any size up to S3's 5 GiB limit for a single upload. When the browser reports success, `files.stat(key)` confirms the file arrived and how big it is.

### Size unknown up front: `uploadForm()`

`uploadUrl()` fixes the exact size, so the browser must say it first. `uploadForm()` signs a form (an S3 POST policy) that accepts any size within a range instead. The bucket enforces the range, the key and the content type:

```ts
const TYPES = ['image/png', 'image/jpeg', 'application/pdf']

@Post('/uploads/form')
async form(ctx: RequestContext) {
  const { type } = ctx.body as { type: string }
  if (!TYPES.includes(type)) throw HttpException.badRequest('Unsupported type')
  const key = `uploads/${ctx.get('user')!.id}/${randomUUID()}`
  ctx.json(await this.files.uploadForm(key, { maxSize: 20 * 1024 * 1024, contentType: type }))
}
```

```ts
// browser: the fields first, the file last
const { url, fields } = await api.post('/uploads/form', { type: file.type })
const form = new FormData()
for (const [name, value] of Object.entries(fields)) form.append(name, value)
form.append('file', file)
await fetch(url, { method: 'POST', body: form })
```

The bucket rejects a file over `maxSize` with `EntityTooLarge`, and a different key or `Content-Type` with 403. `contentType` takes one exact type: a family such as `image/*` would also admit `image/svg+xml`, which can carry script, so check the client's declared type against your own list and sign that one. AWS S3 and MinIO support form uploads; Cloudflare R2 doesn't, so use `uploadUrl()` with `size` there. The bucket's CORS rule must allow `POST`.

### Large and resumable: `multipart`

A multipart upload sends the file in parts, each through its own signed URL. A dropped connection costs one part, not the whole file. If the page reloads, `listParts()` says which parts the bucket already has, so only the rest are sent. The server needs five endpoints:

```ts
@Controller()
class MultipartController {
  @Autowired(STORAGE) private files!: S3Storage

  // Every key is under the user's own prefix, so no one can touch another user's upload.
  private own(ctx: RequestContext, key: string) {
    if (!key.startsWith(`uploads/${ctx.get('user')!.id}/`)) throw HttpException.forbidden()
    return key
  }

  @Post('/')
  async create(ctx: RequestContext) {
    const { type } = ctx.body as { type: string }
    const key = `uploads/${ctx.get('user')!.id}/${randomUUID()}`
    ctx.json({ key, uploadId: await this.files.multipart.create(key, { contentType: type }) })
  }

  @Post('/part')
  async part(ctx: RequestContext) {
    const { key, uploadId, partNumber } = ctx.body as {
      key: string
      uploadId: string
      partNumber: number
    }
    ctx.json({ url: await this.files.multipart.partUrl(this.own(ctx, key), uploadId, partNumber) })
  }

  @Post('/parts')
  async parts(ctx: RequestContext) {
    const { key, uploadId } = ctx.body as { key: string; uploadId: string }
    ctx.json(await this.files.multipart.listParts(this.own(ctx, key), uploadId))
  }

  @Post('/complete')
  async complete(ctx: RequestContext) {
    const { key, uploadId, parts } = ctx.body as {
      key: string
      uploadId: string
      parts: CompletedPart[]
    }
    this.own(ctx, key)
    // The parts the bucket really has, not what the browser claims.
    const size = (await this.files.multipart.listParts(key, uploadId)).reduce(
      (sum, p) => sum + p.size,
      0,
    )
    if (size > MAX) {
      await this.files.multipart.abort(key, uploadId)
      throw HttpException.badRequest('File too large')
    }
    await this.files.multipart.complete(key, uploadId, parts)
    ctx.json({ key })
  }

  @Post('/abort')
  async abort(ctx: RequestContext) {
    const { key, uploadId } = ctx.body as { key: string; uploadId: string }
    await this.files.multipart.abort(this.own(ctx, key), uploadId)
    ctx.noContent()
  }
}
```

The browser splits the file and sends each part to its URL. It keeps the `ETag` header from each response, because `complete` needs it. Parts are numbered from 1 to 10000, and every part except the last must be at least 5 MiB.

[Uppy](https://uppy.io/docs/aws-s3/) does this client side, with retries, progress and resume after a reload. Its `@uppy/aws-s3` plugin in multipart mode takes five functions (`createMultipartUpload`, `signPart`, `listParts`, `completeMultipartUpload` and `abortMultipartUpload`), and each one maps to one of the endpoints above.

### Bucket setup

- **CORS.** The browser calls the bucket directly, so the bucket needs a CORS rule that allows your origin to `PUT`. For multipart, the rule must also expose the `ETag` header, or the browser can't read it:

  ```json
  [
    {
      "AllowedOrigins": ["https://app.example.com"],
      "AllowedMethods": ["PUT"],
      "AllowedHeaders": ["*"],
      "ExposeHeaders": ["ETag"]
    }
  ]
  ```

- **Abandoned uploads.** Parts of an upload that is never completed or aborted stay in the bucket and are billed. Add a lifecycle rule that aborts incomplete multipart uploads after a day or so (`AbortIncompleteMultipartUpload` on S3, and the same option on R2). It also catches the rare upload the storage can't abort itself: if S3 starts an upload but the answer is lost, the retry starts another, and the first one's ID never reaches the storage. That can happen for browser multipart, a streamed `put` and `compose`.

## Resumable uploads through your server: tus

When files should pass through your own server, use `TusAdapter`. This suits disk storage, a bucket you don't want browsers writing to, or a server that checks each file. It speaks [tus](https://tus.io), the open protocol for resumable uploads, so [tus-js-client](https://github.com/tus/tus-js-client), [Uppy](https://uppy.io/docs/tus/) (`@uppy/tus`) and tus clients for iOS, Android and other platforms work with it unchanged.

```ts
import { TusAdapter } from '@forinda/kickjs-storage/tus'

bootstrap({
  modules,
  adapters: [
    TusAdapter({
      path: '/api/uploads',
      storage: STORAGE, // a Storage, or a token bound to one
      maxSize: 2 * 1024 ** 3,
      onCreate: ({ headers, metadata, size }, id) => {
        const user = verifyToken(headers.authorization) // throw HttpException.unauthorized() to refuse
        if (!['video/mp4', 'application/pdf'].includes(metadata.filetype)) {
          throw HttpException.badRequest('Unsupported file type')
        }
        // The type the file is served as: only after checking it, as above.
        return {
          key: `uploads/${user.id}/${id}`,
          data: { owner: user.id },
          contentType: metadata.filetype,
        }
      },
      authorize: (headers, upload) => {
        if (verifyToken(headers.authorization).id !== (upload.data as { owner: string }).owner) {
          throw HttpException.forbidden()
        }
      },
      onComplete: (upload) => uploads.upsert(upload.id, { key: upload.key, size: upload.size }),
    }),
  ],
})
```

```ts
// browser
import { Upload } from 'tus-js-client'

new Upload(file, {
  endpoint: '/api/uploads',
  headers: { authorization: `Bearer ${token}` },
  metadata: { filename: file.name, filetype: file.type },
  chunkSize: 8 * 1024 * 1024,
  onProgress: (sent, total) => render(sent / total),
}).start()
```

How it works:

- **Arrival.** Each request's bytes are kept as a chunk in `partials`, a `Storage` of its own: by default a `diskStorage` under `dir` (`.tus`). If the connection drops, the bytes already received are kept, and the client asks (`HEAD`) where to continue and sends only the rest. tus-js-client remembers upload URLs across page reloads.
- **Completion.** When the last byte arrives, the file is streamed into `storage` under the key `onCreate` chose (default `uploads/<id>`), with the `contentType` `onCreate` returned, or `application/octet-stream` without one. The client's `metadata.filetype` is never used as-is: a client could declare `text/html` and turn the file into a page that runs script. Check it against your own list and return it, as in the example. Then `onComplete` runs. The response to that last request waits for both, so a client that sees success knows the file is stored. If storing or `onComplete` fails, the client gets a 500 and its retry runs both again. So `onComplete` runs at least once, and can run twice if it succeeded but the step after it failed. Make it idempotent, for example an upsert keyed by `upload.id`.
- **Checks.** `onCreate` sees every new upload's headers, size and metadata before anything is written. `authorize` sees every later request to that upload. Without `authorize`, anyone holding an upload's URL, which contains an unguessable id, can continue or cancel it. Throw an `HttpException` from either hook to refuse with its status.
- **Limits.** `maxSize` (default 1 GiB) is checked against the declared length, and the body can never run past it. An upload takes at most 10,000 PATCH requests: each one is a chunk object and a marker, so a client sending tiny chunks can't multiply them. That is plenty for a 1 GiB file in 1 MiB chunks, and tus-js-client and Uppy send one chunk by default. Unfinished uploads expire `expiresIn` seconds (default one day) after their last write and are swept hourly.
- **Middleware.** The adapter runs after the global middleware, so `cors()`, rate limits and `csrf()` apply. Pass the CSRF header through tus-js-client's `headers`. For a browser on another origin, `cors()` must expose the tus headers: `exposedHeaders: ['Location', 'Upload-Offset', 'Upload-Length', 'Upload-Expires', 'Tus-Resumable']`.
- **Finishing in the bucket.** When `storage` and `partials` are the same bucket (same `location`), the finished file is joined from its chunks with `compose`, inside the bucket. Chunks of at least 5 MiB are copied, so set tus-js-client's `chunkSize` to 5 MiB or more for large files. Smaller ones stream through.
- **Several instances.** Pass a `partials` that every instance shares, such as a bucket (`partials: s3Storage({...})`, or a DI token), and any instance can take any request of any upload. No sticky sessions or locks are needed: a chunk counts once its commit marker is written with `putIfAbsent`, so of two requests racing to write the same offset, one wins and the other gets 409 and asks `HEAD` again. With the default local `partials`, have the load balancer send an upload's requests to one instance. Unfinished uploads live under `tus/` in `partials`, so final keys under `tus/` are refused: with one bucket for both, such a key could overwrite another upload's records.

The protocol is tus 1.0.0 with the creation, creation-with-upload, termination, expiration, checksum and concatenation extensions:

- **Checksums.** A client that sends `Upload-Checksum` (`sha1`, `sha256` or `md5`) has each chunk checked. A mismatch answers 460 and drops the chunk, and the client sends it again.
- **Parallel uploads.** With concatenation, a client splits a file into parts uploaded at once and then creates a final upload that joins them. Pass `parallelUploads: 3` to tus-js-client. `onCreate` sees `concat: 'partial'` for each part and `concat: 'final'` for the join, and `authorize` checks every part the final upload names. Only the final upload reaches the storage and runs `onComplete`.

For a server that isn't KickJS, `createTusHandler(options)` from the same entry is the same endpoint as a Node `(req, res, next)` handler.

## Cloudflare R2, MinIO and other S3-compatible services

Pass `endpoint`. Objects are then addressed path-style, as `<endpoint>/<bucket>/<key>`:

```ts
// Cloudflare R2
s3Storage({
  bucket: 'avatars',
  region: 'auto',
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  accessKeyId,
  secretAccessKey,
})

// MinIO in development
s3Storage({
  bucket: 'avatars',
  endpoint: 'http://localhost:9000',
  accessKeyId: 'minioadmin',
  secretAccessKey: 'minioadmin',
})
```

Without `endpoint`, the driver uses AWS's virtual-hosted address, `https://<bucket>.s3.<region>.amazonaws.com`.

`forcePathStyle` overrides that choice in either direction:

- `forcePathStyle: false` with an `endpoint` addresses `https://<bucket>.<endpoint host>/<key>`. Use it for a provider that only serves virtual-hosted URLs.
- `forcePathStyle: true` without one addresses `https://s3.<region>.amazonaws.com/<bucket>/<key>`. Use it for an AWS bucket name containing dots, which breaks TLS on the virtual-hosted address.

Temporary credentials take a `sessionToken`. `fetch` replaces the global one, for a proxy or a test.

### Creating the bucket: `ensureBucket()`

A fresh MinIO starts without your buckets. `ensureBucket()` creates the bucket when it's missing and returns `true` when it did, `false` when it was already there:

```ts
const files = s3Storage({
  bucket: 'avatars',
  endpoint: 'http://localhost:9000',
  accessKeyId,
  secretAccessKey,
})

if (process.env.NODE_ENV !== 'production') await files.ensureBucket()
```

Outside `us-east-1` (and R2's `auto`) it creates the bucket in `region`. Two processes calling it at once both succeed. It throws when the name belongs to another account or the keys can't read the bucket. A production bucket usually comes with policies, CORS and lifecycle rules, so provision it with those rather than at boot.

### Encryption at rest: `serverSideEncryption`

Ask the bucket to encrypt what this storage writes:

```ts
// Keys S3 manages (SSE-S3)
s3Storage({ bucket: 'files', region, serverSideEncryption: { type: 'AES256' } })

// A KMS key (SSE-KMS): reading the file then needs kms:Decrypt on that key too
s3Storage({
  bucket: 'backups',
  region,
  serverSideEncryption: { type: 'aws:kms', keyId: 'arn:aws:kms:eu-west-1:123456789012:key/…' },
})
```

Without `keyId`, `aws:kms` uses the account's default S3 key. The headers go, signed, on `put`, `putIfAbsent`, `compose`, `multipart.create` (so every part of that upload) and the fields of `uploadForm`. Reads need nothing extra.

`uploadUrl()` doesn't carry them: the browser's own `PUT` would have to send the headers. For browser uploads that must be encrypted, use `uploadForm()` or `multipart`, or set default encryption on the bucket.

AWS S3 supports both types. MinIO supports them only with a KMS configured. Some S3-compatible services support neither and reject the write, so check the provider before turning this on.

### Public files: `acl`

A bucket keeps new files private unless told otherwise, on AWS, DigitalOcean Spaces and MinIO. For files served straight from the bucket or its CDN (avatars, public images), set a canned ACL on the storage:

```ts
const files = s3Storage({ bucket: 'avatars', region, acl: 'public-read' })
```

Every write then carries a signed `x-amz-acl`: `put`, `putIfAbsent`, `compose`, `multipart.create`, the `acl` field of `uploadForm`, and `uploadUrl`, where it's signed into the URL so the browser sends nothing extra. One write can pick its own, over the storage's or without one set:

```ts
await files.put(`avatars/${id}.png`, bytes, { contentType: 'image/png', acl: 'public-read' })
await files.put(`invoices/${id}.pdf`, pdf, { acl: 'private' })
const url = await files.uploadUrl(`avatars/${id}.png`, {
  contentType: 'image/png',
  acl: 'public-read',
})
```

The canned ACLs are `private`, `public-read`, `public-read-write`, `authenticated-read`, `aws-exec-read`, `bucket-owner-read` and `bucket-owner-full-control`; anything else throws.

New AWS buckets have Object Ownership set to "bucket owner enforced", which turns ACLs off and refuses any write that sets one other than `bucket-owner-full-control` (which those buckets accept). There, make a prefix public with a bucket policy instead, or switch Object Ownership to "bucket owner preferred".

New AWS buckets also have Block Public Access on, at the bucket and usually the account level (and an AWS Organization can enforce it). `BlockPublicAcls` refuses a write with a public ACL such as `public-read`, even after Object Ownership allows ACLs; `BlockPublicPolicy` refuses a bucket policy that grants public reads. To serve files publicly, turn off the setting your approach needs (`BlockPublicAcls` and `IgnorePublicAcls` for ACLs, `BlockPublicPolicy` and `RestrictPublicBuckets` for a policy) on the bucket, and on the account if it's set there. Many setups keep the bucket private and serve through CloudFront with origin access control instead.

A public file's address is `files.publicUrl(key)`: unsigned, the key encoded. Pass `publicUrl` (or set `S3_PUBLIC_URL`) to serve them from a CDN or your own domain instead of the bucket:

```ts
const files = s3Storage({
  bucket: 'avatars',
  region,
  acl: 'public-read',
  publicUrl: 'https://cdn.example.com',
})
files.publicUrl('u1/me.png') // https://cdn.example.com/u1/me.png
```

Nothing is checked: a private file's public address answers 403. Use `url()` for those.

### Storage classes

`storageClass` on the storage, or on one write, picks how S3 keeps the file: `STANDARD_IA` or `ONEZONE_IA` for files read rarely, `GLACIER_IR` for archives that still need reading in milliseconds, `GLACIER` and `DEEP_ARCHIVE` for ones that can wait. `stat()` returns it, except for `STANDARD`, which S3 doesn't report:

```ts
const archive = s3Storage({ bucket: 'backups', region, storageClass: 'GLACIER_IR' })
await files.put(`exports/${id}.zip`, zip, { storageClass: 'STANDARD_IA' })
```

A file in `GLACIER` or `DEEP_ARCHIVE` has to be restored before `get()` can read it, which this storage doesn't do. Other S3 APIs have their own classes (R2 has `STANDARD` and `STANDARD_IA`), so any upper-case name is sent as given and the bucket rejects one it doesn't know. `S3_STORAGE_CLASS` sets it from the environment.

### Per-file headers and metadata

`put`, `putIfAbsent`, `compose`, `multipart.create`, `uploadUrl` and `uploadForm` also take `storageClass` and how the bucket serves the file, and your own name/value pairs kept with it:

```ts
await files.put(`avatars/${id}.png`, bytes, {
  contentType: 'image/png',
  cacheControl: 'public, max-age=31536000, immutable',
  metadata: { owner: userId },
})
await files.put(`exports/${id}.csv.gz`, gzipped, {
  contentType: 'text/csv',
  contentEncoding: 'gzip',
  contentDisposition: 'attachment; filename="export.csv"',
})

const info = await files.stat(`avatars/${id}.png`)
info?.metadata.owner // 'u1'; names come back lowercase
info?.cacheControl
```

`cacheControl`, `contentDisposition`, `contentEncoding` and `contentLanguage` are the headers the bucket serves the file with. `metadata` is sent as `x-amz-meta-*`: names are letters, digits, `-`, `_` and `.`, values printable ASCII, at most 2 KB in all. Anything else throws before the request is sent. `compose` replaces what the sources had with what you pass. `get` and `getStream` return a file's bytes as stored: a `gzip`-encoded file comes back gzipped, for you to decompress. Browsers fetching it through `url()` or `publicUrl()` decompress it themselves.

Through `uploadUrl`, `metadata` and `acl` are signed into the URL. The four headers are signed as headers, so the browser's `PUT` must send them as given, like `contentType`. Through `uploadForm` they're form fields, and part of the policy.

### Deleting many files: `deleteMany`

`deleteMany(keys)` deletes up to 1000 files per request (S3's DeleteObjects) instead of one request each, for clearing a user's uploads or a prefix you listed:

```ts
let cursor: string | undefined
do {
  const page = await files.list({ prefix: `users/${id}/`, cursor })
  await files.deleteMany(page.files.map((f) => f.key))
  cursor = page.cursor
} while (cursor)
```

Keys that don't exist count as deleted, as with `delete()`. If the bucket refuses some keys, the rest are still deleted and the call throws naming the refused ones. The request carries the `Content-MD5` of its body, which S3 requires here and every S3-compatible API accepts. If a later batch fails, the error still names the keys earlier batches refused. Keys with control characters other than tab, newline and carriage return, or U+FFFE / U+FFFF, can't be sent in DeleteObjects' XML: delete those one by one with `delete()`.

### IAM roles instead of keys

On ECS, EC2 or EKS with a role, pass `credentials` instead of `accessKeyId` / `secretAccessKey`: a function that returns the current keys. It is called before every request and signed URL, so it must cache and refresh them itself. The AWS provider chain does both:

```ts
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

s3Storage({ bucket: 'avatars', region: 'eu-west-1', credentials: fromNodeProviderChain() })
```

### Timeouts

`timeoutMs` limits how long each request waits for the bucket to answer. Past it, the request is aborted and the call rejects, so a slow bucket fails the route instead of hanging it. It covers the wait for the response, not reading a body that is already arriving: a download that has started runs at the speed it gets.

```ts
s3Storage({ bucket: 'avatars', region: 'eu-west-1', credentials, timeoutMs: 5000 })
```

### Retries

A request is sent again, up to `maxAttempts` tries (default 3), after a random wait that doubles each time, when the AWS SDK would send it again:

- it can't connect, or times out
- 500, 502, 503 or 504 (S3's `SlowDown` is a 503), or 429
- S3's 400 `RequestTimeout`: the connection went idle before the body arrived
- a copy or multipart completion answers 200 with an error, or with no body, which S3 does when it fails partway

Each try is signed afresh. Set `maxAttempts: 1` to turn retries off.

`putIfAbsent` is sent again only when S3 refused it before writing: 503, 429, `RequestTimeout`, or clock skew. After any other failure the write may have happened, and a retry would find the key taken and return `false` for a file this call wrote. A large `putIfAbsent` whose completion fails that way throws, and its upload is aborted. `PreconditionFailed`, another writer winning, is an answer, not a failure: `putIfAbsent` returns `false`.

#### Clock skew

S3 refuses a request signed more than 15 minutes from its own time. On that error (`RequestTimeTooSkewed`), the storage takes the bucket's time from the response's `Date` header, signs the retry with it, and keeps the offset for every later request and signed URL, as the SDK does. A `HEAD` (`stat`, `exists`) has no body to name the error, so a 403 whose `Date` is more than 15 minutes from the storage's time counts as skew there. A host whose clock drifted keeps working. Fix the clock anyway: other services check time too.

## Config from the environment

`@forinda/kickjs-storage/settings` has a [settings section](./configuration.md) for a bucket. It is validated when the app starts and listed by `kick env example`:

```bash
# .env
S3_BUCKET=avatars
S3_REGION=eu-west-1
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
# S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com
# S3_SESSION_TOKEN=...
# S3_FORCE_PATH_STYLE=true
# S3_ACL=public-read
# S3_STORAGE_CLASS=STANDARD_IA
# S3_PUBLIC_URL=https://cdn.example.com
```

```ts
import { StorageAdapter } from '@forinda/kickjs-storage/adapter'
import { s3FromSettings } from '@forinda/kickjs-storage/settings'

bootstrap({ modules, adapters: [StorageAdapter({ storage: s3FromSettings() })] })
```

`s3FromSettings()` reads the section on first use, after the app has bound it, and `StorageAdapter` declares the section, so the app validates it at startup. Without the adapter, list it yourself: `bootstrap({ settings: [S3Settings] })`. Declared either way, a missing `S3_BUCKET`, only one of `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`, an `S3_ENDPOINT` that isn't a URL, an `S3_FORCE_PATH_STYLE` other than `true` / `false`, or an `S3_ACL` that isn't a canned ACL, stops startup with every problem listed.

When the app only uses the bucket sometimes — `s3Configured() ? s3FromSettings() : diskStorage(…)` — declare it `S3Settings.optional()` — `StorageAdapter({ storage, settings: [S3Settings.optional()] })`, as the generated file does — so `kick env example` still lists the variables ([optional sections](./configuration.md#read-only-on-some-paths-optional)). An optional section doesn't stop startup: the same problems are reported when the bucket is first used.

`s3Configured(section?)` is true when the section's bucket is set, as `S3_BUCKET` or the secret file `S3_BUCKET_FILE`, so the choice doesn't read `process.env` by hand or miss a bucket kept in a secret. Only the bucket is checked: with it set, an invalid variable (one key without the other, an endpoint that isn't a URL) still stops startup instead of falling back to disk. With neither key set, startup passes, since that's how a host with an IAM role runs, and the first call fails unless `credentials` is passed (below).

The values are read from the environment when the app starts, and again on every `kick dev` rebuild: after a `.env` edit, `s3FromSettings()` sends the next request with the new values.

On a host with an IAM role, leave both keys unset and pass the provider as an option: `s3FromSettings(S3Settings, { credentials: fromNodeProviderChain(), timeoutMs: 5000 })`. Keys set in the environment win over `credentials`. With neither, the first call fails.

A second bucket reads its own variables through `S3Settings.scoped('BACKUPS')`, which reads `BACKUPS_S3_BUCKET`, `BACKUPS_S3_ACCESS_KEY_ID`, and so on. Pass it as `s3FromSettings(Backups)`; the adapter that takes that storage declares it.

## One storage per tenant

When each tenant's bucket, keys or KMS key live in your database, build a storage per tenant from its row and keep it. `s3Storage()` opens no connection and holds no client, so building one is cheap, and a tenant's storage carries its own encryption setting:

```ts
@Service()
export class TenantFiles {
  @Autowired(TENANT_CONFIG) private config!: TenantConfigRepo
  private storages = new Map<string, Promise<S3Storage>>()

  for(tenantId: string): Promise<S3Storage> {
    let storage = this.storages.get(tenantId)
    if (!storage) {
      storage = this.config.storageFor(tenantId).then((row) =>
        s3Storage({
          bucket: row.bucket,
          region: row.region,
          endpoint: row.endpoint ?? undefined,
          // Fetched per request, so rotated keys apply without a restart.
          credentials: () => this.config.credentialsFor(tenantId),
          ...(row.kmsKeyId
            ? { serverSideEncryption: { type: 'aws:kms' as const, keyId: row.kmsKeyId } }
            : {}),
        }),
      )
      storage.catch(() => this.storages.delete(tenantId))
      this.storages.set(tenantId, storage)
    }
    return storage
  }

  /** Call when a tenant's storage settings change. */
  forget(tenantId: string) {
    this.storages.delete(tenantId)
  }
}
```

Inject `TenantFiles` where you'd inject `STORAGE`: `StorageAdapter` binds one storage to one token, so it isn't the tool here. `credentials` is called before every request, so cache inside `credentialsFor` rather than reading the database each time.

## Your own driver

Storage on another service (Cloudinary, Azure Blob, Google Cloud Storage, an internal file API) doesn't need a driver from KickJS. A driver is any object with the methods of `Storage`, and `StorageAdapter({ storage })` binds it like the built-in ones: `@Autowired(STORAGE)`, the upload helpers and the `/health/ready` check work unchanged.

Every driver keeps the same promises, which code that uses `Storage` relies on:

| Method        | Must                                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| every method  | Refuse a key that could escape or alias with `checkKey(key)` — it throws `invalid key`.                                                                                 |
| `put`         | Replace what's there. Take bytes, a string, or a stream (a web `ReadableStream` or a Node `Readable`); `collect(body)` turns any of them into bytes.                    |
| `putIfAbsent` | Be atomic: of several callers racing for one key, exactly one gets `true`.                                                                                              |
| `get`         | Return `null` for a missing key, never throw for it. So do `getStream` and `stat`.                                                                                      |
| `getStream`   | Honour `range` (both ends included, as in HTTP); `checkRange(range)` validates it and throws `invalid range`.                                                           |
| `delete`      | Treat a missing key as done.                                                                                                                                            |
| `list`        | Return keys under `prefix` in plain string order, `limit` at a time (`checkLimit`), with `cursor` resuming after the last one; group by `delimiter` (`checkDelimiter`). |
| `url`         | Return an absolute URL a browser can load. `encodeKey(key)` encodes it segment by segment.                                                                              |

When the service can't keep one of them (no conditional write, a listing that isn't in key order), throw a clear error from that method rather than doing something weaker: a `putIfAbsent` that isn't atomic hands two callers the same key.

```ts
// src/storage/http-storage.ts — a driver for a file service with a plain HTTP API
import { checkKey, checkRange, collect, encodeKey, type Storage } from '@forinda/kickjs-storage'

export function httpStorage({ base, token }: { base: string; token: string }): Storage {
  const at = (key: string) => `${base}/${encodeKey(checkKey(key))}`
  const send = (key: string, init: RequestInit = {}) =>
    fetch(at(key), { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers } })
  const unsupported = (method: string) => async (): Promise<never> => {
    throw new Error(`httpStorage: ${method}() isn't supported by this service`)
  }

  return {
    async put(key, body, options) {
      const res = await send(key, {
        method: 'PUT',
        body: await collect(body),
        headers: options?.contentType ? { 'content-type': options.contentType } : {},
      })
      if (!res.ok) throw new Error(`httpStorage: put ${key} failed with ${res.status}`)
    },
    async get(key) {
      const res = await send(key)
      if (res.status === 404) return null
      return new Uint8Array(await res.arrayBuffer())
    },
    async getStream(key, range) {
      const r = checkRange(range)
      const res = await send(
        key,
        r ? { headers: { range: `bytes=${r.start}-${r.end ?? ''}` } } : {},
      )
      return res.status === 404 ? null : res.body
    },
    async stat(key) {
      const res = await send(key, { method: 'HEAD' })
      if (res.status === 404) return null
      return {
        key,
        size: Number(res.headers.get('content-length')),
        lastModified: new Date(res.headers.get('last-modified') ?? Date.now()),
        contentType: res.headers.get('content-type') ?? undefined,
      }
    },
    async exists(key) {
      return (await this.stat(key)) !== null
    },
    async delete(key) {
      const res = await send(key, { method: 'DELETE' })
      if (!res.ok && res.status !== 404) throw new Error(`httpStorage: delete ${key} failed`)
    },
    async url(key) {
      return at(key)
    },
    putIfAbsent: unsupported('putIfAbsent'),
    list: unsupported('list'),
  }
}
```

```ts
// src/adapters/storage.ts
StorageAdapter({
  storage: httpStorage({ base: getEnv('FILES_URL'), token: getEnv('FILES_TOKEN') }),
  // The readiness check calls list(), which this driver doesn't support.
  healthCheck: false,
})
```

The example is a sketch: a real one handles an empty range (`start` past the end) and checks the response status on every call.

### Checking a driver: `storageContract`

The built-in drivers are tested by one shared suite. `@forinda/kickjs-storage/testing` exports it, so a driver of your own can run the same checks under Vitest:

```ts
// src/storage/http-storage.test.ts
import { storageContract } from '@forinda/kickjs-storage/testing'
import { httpStorage } from './http-storage'

storageContract(
  'httpStorage',
  // Called once per test: hand back an empty storage — a fresh folder on a real service.
  () =>
    httpStorage({ base: `${process.env.FILES_URL}/test-${crypto.randomUUID()}`, token: 'test' }),
  { skip: ['putIfAbsent', 'list', 'delimiter'] },
)
```

`skip` leaves out what the driver deliberately doesn't do: `'putIfAbsent'`, `'range'`, `'list'`, `'delimiter'`, `'url'` or `'keys'`. Pass `baseUrl` when the driver builds URLs from one, and `url()` is checked against it exactly; otherwise it only has to return an absolute URL. The suite needs `vitest` installed.

## In tests

Override `STORAGE` with `memoryStorage()` and read back what the handler stored:

```ts
const files = memoryStorage()
const { client } = await createTestApp({
  modules,
  overrides: [[STORAGE, files]],
})

const res = await client().post('/api/v1/avatars').attach('avatar', png, 'a.png').expect(200)
expect(await files.exists(res.body.key)).toBe(true)
```

To test direct uploads, or the S3 driver itself, start a real MinIO with `startService('minio')` from `@forinda/kickjs-testing`. It comes up with an empty `test` bucket and the credentials `minioadmin` / `minioadmin`:

```ts
const minio = await startService('minio')
afterAll(() => minio.stop())

await createTestApp({
  modules,
  settings: [
    S3Settings.provide({
      bucket: 'test',
      endpoint: minio.url,
      accessKeyId: 'minioadmin',
      secretAccessKey: 'minioadmin',
    }),
  ],
})
```

## Limits

- **Direct and multipart uploads are bucket only.** `uploadUrl()`, `uploadForm()` and `multipart` exist on `s3Storage` (typed `S3Storage`), not on disk or memory. In development, run MinIO, as shown in [In tests](#in-tests).
- **Disk can't hold both `a` and `a/b`.** On disk, a key is a file and a key prefix is a folder, so `put('a/b')` after `put('a')`, or the reverse, throws a clear error. Buckets and memory allow both.
- **Disk doesn't follow symbolic links out of the root.** A key that names a link, or leads outside the root through a folder link, reads as missing (`get()` returns `null`, so a route answers 404), and writing or deleting through such a link throws. A folder link that stays inside the root is followed. A link can't expose files outside the root.
- **`contentType`** is kept by buckets and memory, and ignored by disk. For disk, the server serving the files picks the type from the extension.
- **Edge runtimes.** `memoryStorage` and `s3Storage` run on Workers, Bun and Deno, so a Worker can reach R2 through its S3 API with an access key. `diskStorage`, `TusAdapter` and the settings entry are Node only.
