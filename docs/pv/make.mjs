// PV を書き出す。使い方: node docs/pv/make.mjs <コマの置き場> [t,t,...]
// そのあと:
//   swift docs/pv/encode.swift <コマの置き場> <映像.mp4>
//   node docs/pv/sound.mjs <音.wav> && afconvert -f m4af -d aac -b 256000 <音.wav> <音.m4a>
//   swift docs/pv/mux.swift <映像.mp4> <音.m4a> docs/pv/manga-mod-pv.mp4
// 動画は大きいので、リポジトリには入れない。
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
const [dir, times] = process.argv.slice(2)
const repo = new URL('../..', import.meta.url).pathname
mkdirSync(dir, { recursive: true })
const chromes = []
const PARTS = times ? [null] : [0, 1, 2, 3] // pv.js の PARTS と同じ数。並べて書き出す
let left = PARTS.length
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0])
  if (q.method === 'POST') {
    const parts = []; for await (const p of q) parts.push(p)
    const body = Buffer.concat(parts)
    if (path.startsWith('/frame/')) writeFileSync(join(dir, `${path.slice(7).padStart(5, '0')}.jpg`), body)
    if (path === '/log') console.log(body.toString())
    r.end()
    if (path === '/done' && --left === 0) { chromes.forEach(c => c.kill()); server.close(); setTimeout(() => process.exit(0), 300) }
    return
  }
  const file = join(repo, normalize(path))
  if (!existsSync(file)) { r.statusCode = 404; r.end(); return }
  r.setHeader('content-type', { '.js': 'text/javascript', '.html': 'text/html' }[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(r)
})
server.listen(0, '127.0.0.1', () => {
  for (const part of PARTS) chromes.push(spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${join(dir, '..', `pv-chrome${part ?? ''}`)}`, `http://127.0.0.1:${server.address().port}/docs/pv/index.html${times ? `?t=${times}` : `?part=${part}`}`], { stdio: 'ignore' }))
})
